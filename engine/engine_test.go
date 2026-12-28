package engine

import (
	"context"
	"math"
	"slices"
	"testing"
)

var example = Config{1, 100, .01, 0, 250, 100, 42, 10000}

func TestFormula(t *testing.T) {
	for _, tc := range []struct {
		n, k       int
		p, r, want float64
	}{
		{100, 100, .01, 0, .6339676587267705}, {100, 100, .01, 1, .01}, {1, 1, .42, .7, .42}, {100, 1, .5, 0, math.Ldexp(1, -100)}, {3, 2, .25, 0, .15625}, {2, 2, .5, .5, .625}, {100, 100, 1e-20, 0, 1e-18}, {3, 2, 0, 0, 0}, {3, 2, 1, 0, 1},
	} {
		c := example
		c.Calls, c.Quorum, c.P, c.Rho = tc.n, tc.k, tc.p, tc.r
		if got := Probability(c); math.Abs(got-tc.want) > tc.want*1e-12 {
			t.Fatalf("%+v got %.15g", tc, got)
		}
	}
}
func TestRun(t *testing.T) {
	for _, c := range []Config{example, {1, 100, .01, 1, 250, 100, 42, 10000}, {1, 10, .6, .35, 310, 5, 0, 20000}, {1, 20, 0, 0, 110, 1, 123, 10}, {1, 20, 1, 0, 900, 20, 1, 10}} {
		r, err := Run(context.Background(), c, 1)
		if err != nil {
			t.Fatal(err)
		}
		p := Probability(c)
		if math.Abs(float64(r.Breaches)/float64(c.Pages)-p) > 5*math.Sqrt(p*(1-p)/float64(c.Pages)) {
			t.Fatalf("outside five standard errors: %+v", r)
		}
		if c == example && (r.Breaches != 6355 || r.Trace[27] != 250 || slices.Index(r.Trace, 250) != 27 || r.SlowCalls != 9841) {
			t.Fatal("unexpected fixture")
		}
	}
}
func TestRejection(t *testing.T) {
	c := example
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := Run(ctx, c, 1); err != context.Canceled {
		t.Fatal("did not cancel")
	}
	if _, err := Run(context.Background(), c, 0); err == nil {
		t.Fatal("accepted page zero")
	}
	c.Pages = 100000
	c.Calls = 200
	if c.Validate() == nil {
		t.Fatal("event budget ignored")
	}
}
func BenchmarkRun(b *testing.B) {
	for b.Loop() {
		if _, err := Run(context.Background(), example, 1); err != nil {
			b.Fatal(err)
		}
	}
}

func TestQuorumPartialPages(t *testing.T) {
	for _, tc := range []struct {
		quorum          int
		rho             float64
		stalls, partial int
	}{
		{100, 0, 6355, 0}, {99, 0, 2537, 3818}, {1, 0, 0, 6355}, {1, 1, 95, 0}, {100, 1, 95, 0},
	} {
		c := example
		c.Quorum, c.Rho = tc.quorum, tc.rho
		r, err := Run(context.Background(), c, 1)
		if err != nil {
			t.Fatal(err)
		}
		if r.Breaches != tc.stalls || r.PartialPages != tc.partial {
			t.Fatalf("k=%d rho=%g: got %d stalls and %d partial pages", tc.quorum, tc.rho, r.Breaches, r.PartialPages)
		}
	}
}

func TestSlowThreshold(t *testing.T) {
	c := example
	c.P = 1
	c.Pages = 5
	c.Quorum = 1
	for _, ms := range []int{99, 100, 101, 1000, 1001} {
		c.Slow = ms
		got, err := Run(context.Background(), c, 1)
		valid := ms > 100 && ms <= 1000
		if (err == nil) != valid {
			t.Fatalf("slow duration %d accepted=%v", ms, err == nil)
		}
		if valid && (got.P50 != ms || got.Breaches != c.Pages || got.PartialPages != 0) {
			t.Fatal("simultaneous slow replies mishandled")
		}
	}
}
