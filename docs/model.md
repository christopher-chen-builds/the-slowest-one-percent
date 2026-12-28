# Reproducing the experiment

## Inputs and scope

Every page is a fresh trial. The worker draws 10,000 pages per run and keeps just one slow-call count per page. The CLI accepts one JSON object up to 4,096 bytes, with all fields required exactly once. The Go and browser engines enforce the same model bounds.

| Field | Values and units |
| --- | --- |
| version | 1 |
| calls | 1–200 simultaneous calls per page |
| p | Individual slow probability, 0–1 |
| rho | Probability of one shared outcome, 0–1 |
| slowMs | Integer milliseconds, 101–1,000. The UI uses 110–1,000 in 10 ms steps. |
| quorum | 1 through calls. Set equal to calls for wait-all. |
| seed | Unsigned integer, 0–4,294,967,295 |
| pages | 1–100,000, subject to calls × pages ≤ 10,000,000 |

The fast time is 20 ms. A breach means strictly more than 100 ms. A response at the finish time is available, including ties. A quorum never cancels late work. It only makes sense when the product can use partial results. The grid orders calls by index, and the waterfall shows at most eleven around the selection. The initial selection is the first call in index order tied at completion. The histogram bins are the two possible completion times. Clicking a bin selects the first page in that bin.

The summary field `partialPages` counts pages with at least one response strictly later than completion. If enough fast responses arrive and at least one call is slow, the page finishes at 20 ms with those slow calls outstanding. Otherwise every result is available at completion. With two possible durations, stalled and partial pages are disjoint. Their sum equals the number of pages containing at least one slow call.

## Calculation and sampling

Independent calls all finish fast with probability (1 − p)ⁿ. The engines compute its complement as `-expm1(n * log1p(-p))`, with explicit boundary cases. For k below n, a page stalls if fewer than k calls are fast. Sum the positive binomial terms for i = 0 through k − 1, using log probabilities for each term.

Each page uses the common draw with probability ρ and the independent draws otherwise. Both branches give each call marginal slow probability p. Mix the two breach probabilities with weights ρ and 1 − ρ. For wait-all with n = 100 and p = 0.01, this changes the exact risk from 63.39676587% at ρ = 0 to 1% at ρ = 1. In that latter case every affected page has 100 slow calls. Real incidents can have many other structures.

For N simulated pages the qth percentile uses sorted rank ceil(qN/100), counting from 1. Counts suffice for these two durations. The [Wilson score interval](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm) uses z = 1.959963984540054 and N independent pages. It describes binomial sampling variation under this model. It cannot quantify whether the model fits a real service. Runs with the same seed can be paired, so the two displayed intervals do not test a difference between configurations.

Tests compare empirical rates with their exact probabilities using a tolerance of five binomial standard errors, 5√(r(1−r)/N), for fixed fixtures with true page risk r. Degenerate fixtures require equality. A separate check enumerates all subsets for n ≤ 8. Cross-language fixtures require identical traces, counts and ranks, and absolute probability and interval agreement within 10⁻¹².

## Version 1 random stream

Start at the seed. Each draw adds 0x9e3779b9 to the state modulo 2³². Copy the new state to x. XOR x with x shifted right 16, multiply by 0x21f0aaad, XOR with a right shift of 15, multiply by 0x735a2d97, then XOR with a right shift of 15. All shifts are logical. Reduce products modulo 2³². An event with probability p occurs if the unsigned result is less than p × 2³².

Draw the shared-mode indicator, the common slow indicator, then one slow indicator per call. Consume all n + 2 draws even for unused branches. Page j skips (j − 1)(n + 2) draws. This makes exact inspection possible without replaying earlier pages. JavaScript uses 32-bit integer multiplication for the skip and the mixer. Probability resolution is limited by the 32-bit stream. Extremely small tails can round to zero or one in the floating-point JSON summary. The interface uses inequality labels for calculated risks near those limits when 0 < p < 1. The generator is for repeatable simulation only. A new edit terminates the previous worker and Cancel restores the last completed settings. The CLI accepts an interrupt between pages.

## Source ledger

References were checked on 28 December 2026. The only data in this experiment are local synthetic trials. No production observations, historical time series, article text, diagrams or third-party code are distributed.

| Source and period | Use, units and limits | Rights |
| --- | --- | --- |
| Original example and visitor settings, generated per run, no calendar range | Dimensionless probabilities, call and page counts, and milliseconds. Two invented times become traces, ranks, frequencies and intervals. | Original code, diagrams and screenshots under the repository license. Inputs stay in memory. |
| Jeffrey Dean and Luiz André Barroso, [The Tail at Scale](https://research.google/pubs/the-tail-at-scale/), 2013 | Background on latency when many services contribute to a response. No data or measurements imported. | Citation only. The publisher and authors retain their rights. |
| Marc Brooker, [Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/), 2019 | Context for operational behavior beyond the model. No retry simulation or service recommendations. | Citation only. Rights remain with the original holder. |
| [NIST statistical handbook, §7.2.4.1](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm), reference page without a sample period | Wilson method applied to page counts. Fractions are converted to percentages for display. | Mathematical method implemented independently. No source content bundled. |
| [32-bit mixer discussion](https://github.com/skeeto/hash-prospector/issues/19), 2022 | Shift counts and multipliers for the reproducible stream. No empirical claims about randomness. | Numerical constants only. No source listing imported. |

The interface uses system fonts and original SVG. There are no third-party npm packages, Go modules or redistributed font files. Build tools, browsers and CI actions are external tools under their respective licenses.
