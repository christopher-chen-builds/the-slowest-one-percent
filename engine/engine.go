// Package engine simulates parallel calls with two possible response times.
package engine

import (
	"context"
	"errors"
	"math"
)

const Fast = 20
const Threshold = 100

type Config struct {
	Version int     `json:"version"`
	Calls   int     `json:"calls"`
	P       float64 `json:"p"`
	Rho     float64 `json:"rho"`
	Slow    int     `json:"slowMs"`
	Quorum  int     `json:"quorum"`
	Seed    uint32  `json:"seed"`
	Pages   int     `json:"pages"`
}

func (c Config) Validate() error {
	if c.Version != 1 || c.Calls < 1 || c.Calls > 200 || !(c.P >= 0 && c.P <= 1) || !(c.Rho >= 0 && c.Rho <= 1) || c.Slow <= Threshold || c.Slow > 1000 || c.Quorum < 1 || c.Quorum > c.Calls || c.Pages < 1 || c.Pages > 100000 || c.Pages*c.Calls > 10000000 {
		return errors.New("invalid config: require version 1, 1–200 calls, p and rho in [0,1], 101–1000 slowMs, 1 ≤ quorum ≤ calls, 1–100000 pages and ≤ 10M calls total")
	}
	return nil
}

// Probability returns P(page > 100 ms) for a validated configuration.
func Probability(c Config) float64 {
	if c.P == 0 || c.P == 1 || c.Rho == 1 || c.Calls == 1 {
		return c.P
	}
	independent := -math.Expm1(float64(c.Calls) * math.Log1p(-c.P))
	if c.Quorum < c.Calls {
		// Sum positive binomial terms in log space to avoid subtracting near-equals.
		independent = 0
		logChoose := 0.0
		for i := 0; i < c.Quorum; i++ {
			independent += math.Exp(logChoose + float64(i)*math.Log1p(-c.P) + float64(c.Calls-i)*math.Log(c.P))
			logChoose += math.Log(float64(c.Calls-i) / float64(i+1))
		}
	}
	return min(1, c.Rho*c.P+(1-c.Rho)*independent)
}

type Result struct {
	Config       Config     `json:"config"`
	Probability  float64    `json:"probability"`
	Breaches     int        `json:"breaches"`
	SlowCalls    int        `json:"slowCalls"`
	PartialPages int        `json:"partialPages"`
	P50          int        `json:"p50Ms"`
	P95          int        `json:"p95Ms"`
	P99          int        `json:"p99Ms"`
	Interval     [2]float64 `json:"wilson95"`
	Page         int        `json:"page"`
	Trace        []int      `json:"traceMs"`
}

type generator uint32

func (g *generator) draw(p float64) bool {
	*g += 0x9e3779b9
	x := uint32(*g)
	x = (x ^ (x >> 16)) * 0x21f0aaad
	x = (x ^ (x >> 15)) * 0x735a2d97
	return float64(x^(x>>15)) < p*4294967296
}

func interval(b, n int) [2]float64 {
	const z = 1.959963984540054
	m := float64(n)
	p := float64(b) / m
	center := (p + z*z/(2*m)) / (1 + z*z/m)
	radius := z * math.Sqrt(p*(1-p)/m+z*z/(4*m*m)) / (1 + z*z/m)
	lo, hi := max(0, center-radius), min(1, center+radius)
	if b == 0 {
		lo = 0
	}
	if b == n {
		hi = 1
	}
	return [2]float64{lo, hi}
}

// Run selects a one-based page and returns its calls in original order.
func Run(ctx context.Context, c Config, page int) (Result, error) {
	if err := c.Validate(); err != nil {
		return Result{}, err
	}
	if page < 1 || page > c.Pages {
		return Result{}, errors.New("page out of range")
	}
	r := Result{Config: c, Page: page, Trace: make([]int, c.Calls), Probability: Probability(c)}
	g := generator(c.Seed)
	for i := 1; i <= c.Pages; i++ {
		if err := ctx.Err(); err != nil {
			return Result{}, err
		}
		shared := g.draw(c.Rho)
		common := g.draw(c.P)
		slow := 0
		for j := 0; j < c.Calls; j++ {
			hit := g.draw(c.P)
			if shared {
				hit = common
			}
			d := Fast
			if hit {
				slow++
				d = c.Slow
			}
			if i == page {
				r.Trace[j] = d
			}
		}
		if c.Calls-slow < c.Quorum {
			r.Breaches++
		} else if slow > 0 {
			// Only calls strictly later than the kth response are missing.
			r.PartialPages++
		}
		r.SlowCalls += slow
	}
	percentile := func(k int) int {
		if (k*c.Pages+99)/100 > c.Pages-r.Breaches {
			return c.Slow
		}
		return Fast
	}
	r.P50, r.P95, r.P99 = percentile(50), percentile(95), percentile(99)
	r.Interval = interval(r.Breaches, c.Pages)
	return r, nil
}
