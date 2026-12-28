# The Slowest One Percent

How often does a page stall if it waits for 100 independent calls, each with a 1% chance of taking over 100 ms? The calculated answer is **63.397%**. Pick a page, find its slowest call and see what changes when the page can finish early.

![A 100-call trace shows call 28 reaching 250 ms while its neighbors finish at 20 ms. The calculated slow-page risk is 63.4%.](docs/desktop.png)

[Phone view](docs/mobile.png) · [Wide trace](docs/share.png) · [Model and sources](docs/model.md)

## Run locally

Use Go 1.24 or newer, Node.js 22.15 or newer and a modern browser. The app has no package dependencies. Use a local HTTP server so the browser can load its module worker.

```sh
npm run build
python3 -m http.server 0 --bind 127.0.0.1 --directory dist
```

Open the loopback URL printed by Python. The six files in `dist/` also work under a project subdirectory. Make a guess and pin the baseline. Choose **Shared** to see how the same 1% risk per call can produce fewer affected pages. Select the 250 ms histogram bar to inspect a page where all 100 calls slow down together.

## What do 230 ms buy you?

Imagine a store finder checking stock at 100 locations. Start with the 100-way example, reveal the answer and pin it. Choose **Quorum** and leave **99** required. On page 1, the first 99 replies let the page open at 20 ms, while store 28 takes 250 ms. If only that store has stock, showing “sold out” at 20 ms would be wrong. Show “one store still checking” and update the list when it replies.

With seed 42, the sampled number of stalls drops from 6,355 to 2,537. The other 3,818 formerly stalled pages now finish with one result pending. Switch to **Shared** at 100% and every store responds together, so a smaller quorum buys no time.

## Reproduce page 1

```sh
go run ./cmd/tail -config example.json -page 1
```

The CLI writes one JSON object. With seed 42 and 10,000 pages it reports 6,355 breaches, a 95% Wilson interval of 62.60%–64.49%, and 250 ms at p50, p95 and p99. Call 28 is the only slow response on the first page. Change the one-based page index to 2 for a 20 ms page. To replicate a custom run, edit a copy of [the versioned config](example.json). The browser uses fractions internally for probabilities, so enter 0.01 in JSON for 1%.

## Model

All calls start at zero. Each takes 20 ms or a chosen slow duration, initially 250 ms. Waiting for all gives the maximum. A quorum of k returns at the kth response and can leave results missing. If p is the individual slow probability, the independent wait-all risk is 1 − (1 − p)ⁿ. On a fraction ρ of pages one common outcome replaces every independent outcome, giving ρp + (1 − ρ)[1 − (1 − p)ⁿ].

These times are invented. The two-point model isolates the effect of parallel calls described in [The Tail at Scale](https://research.google/pubs/the-tail-at-scale/). It leaves out queues, dependencies between pages and the retry behavior discussed in [Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/). The app makes no service requests and records no telemetry.

## Verify

```sh
npm ci --offline --ignore-scripts --no-audit
npm test
go vet ./...
go test -bench . -benchtime=100ms ./engine
npm run build
npm run browser
```

The benchmark measures only the local simulator. Browser checks use a temporary Chrome profile and random loopback ports. Set `CHROME` to your local Chrome or Chromium executable if it is outside the default location. Run `npm run capture` after building to refresh the three browser screenshots. See [the exact draw order and test tolerances](docs/model.md).

An independent experiment by Christopher Chen. [MIT license](LICENSE).
