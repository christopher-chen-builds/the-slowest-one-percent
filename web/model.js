// SplitMix32. Keep draw order identical to the Go engine, including ignored draws.
export function generator(seed) {
  let state = seed >>> 0;
  return p => {
    state = (state + 0x9e3779b9) >>> 0;
    let x = Math.imul(state ^ (state >>> 16), 0x21f0aaad);
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
    return ((x ^ (x >>> 15)) >>> 0) < p * 4294967296;
  };
}
const integer = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
export function validate(c) {
  if (!c || c.version !== 1 || !integer(c.calls, 1, 200) ||
      !integer(c.pages, 1, 100000) || c.pages*c.calls > 1e7 ||
      !integer(c.seed, 0, 4294967295) || !integer(c.slowMs, 101, 1000) ||
      !integer(c.quorum, 1, c.calls) || ![c.p, c.rho].every(x => Number.isFinite(x) && x >= 0 && x <= 1)) {
    throw new RangeError('Invalid simulation settings');
  }
}
export function probability(c) {
  validate(c);
  const {calls:n, p, rho, quorum:k} = c;
  if (p === 0 || p === 1 || n === 1 || rho === 1) return p;
  let independent = -Math.expm1(n*Math.log1p(-p));
  if (k < n) {
    independent = 0;
    let logChoose = 0;
    for (let i=0; i<k; i++) {
      independent += Math.exp(logChoose + i*Math.log1p(-p) + (n-i)*Math.log(p));
      logChoose += Math.log((n-i)/(i+1));
    }
  }
  return Math.min(1, rho*p + (1-rho)*independent);
}
export function trace(c, page) {
  validate(c);
  if (!integer(page, 1, c.pages)) throw new RangeError('Page out of range');
  const draw = generator(c.seed + Math.imul((page-1)*(c.calls+2), 0x9e3779b9));
  const shared = draw(c.rho);
  const common = draw(c.p);
  return Array.from({length:c.calls}, () => {
    const own = draw(c.p);
    return (shared ? common : own) ? c.slowMs : 20;
  });
}
function wilson(b, n) {
  const z = 1.959963984540054;
  const p = b/n, d = 1+z*z/n, center = (p+z*z/(2*n))/d;
  const radius = z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
  return [b ? Math.max(0, center-radius) : 0, b === n ? 1 : Math.min(1, center+radius)];
}
export function simulate(c) {
  validate(c);
  const counts = new Uint8Array(c.pages);
  const draw = generator(c.seed);
  let breaches = 0, slowCalls = 0, partialPages = 0;
  for (let page=0; page<c.pages; page++) {
    const shared = draw(c.rho);
    const common = draw(c.p);
    let slow = 0;
    for (let j=0; j<c.calls; j++) {
      const own = draw(c.p);
      if (shared ? common : own) slow++;
    }
    counts[page] = slow;
    slowCalls += slow;
    if (c.calls-slow < c.quorum) breaches++;
    else if (slow > 0) partialPages++;
  }
  const rank = x => Math.ceil(x*c.pages/100) > c.pages-breaches ? c.slowMs : 20;
  return {config:c, probability:probability(c), breaches, slowCalls, partialPages,
    p50Ms:rank(50), p95Ms:rank(95), p99Ms:rank(99), wilson95:wilson(breaches,c.pages), counts};
}
