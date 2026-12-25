/**
 * A second opinion on every time: the eclipse worked out from NASA's Besselian elements,
 * without astronomy-engine and without our own code.
 * https://eclipse.gsfc.nasa.gov/SEbeselm/SEbeselm2001/SE2027Aug02Tbeselm.html, read 24 December 2026
 */
const DELTA_T = 71.7;
const T0 = Date.UTC(2027, 7, 2, 10) - DELTA_T * 1000;
const X = [-0.019645, 0.5447105, -0.0000444, -0.0000091];
const Y = [0.160063, -0.2111569, -0.0001217, 0.0000037];
const D = [17.76247, -0.010181, -0.000004];
const L1 = [0.530596, 0.0000138, -0.0000128];
const L2 = [-0.015464, 0.0000137, -0.0000128];
const MU = [328.42249, 15.002093];
const [TAN_F1, TAN_F2] = [0.0046064, 0.0045834];
const rad = Math.PI / 180;
const poly = (c, t) => c.reduceRight((sum, k) => sum * t + k, 0);

/** Where the viewer stands in the Moon's shadow, `t` hours after 10:00 Terrestrial Time. */
function shadowAt(lat, lng, t) {
  // The Earth is flattened, and the elements count longitude in ephemeris hours.
  const u = Math.atan(0.99664719 * Math.tan(lat * rad));
  const [rhoSin, rhoCos] = [0.99664719 * Math.sin(u), Math.cos(u)];
  const h = (poly(MU, t) + lng - 0.00417807 * DELTA_T) * rad;
  const d = poly(D, t) * rad;
  const xi = rhoCos * Math.sin(h);
  const eta = rhoSin * Math.cos(d) - rhoCos * Math.cos(h) * Math.sin(d);
  const zeta = rhoSin * Math.sin(d) + rhoCos * Math.cos(h) * Math.cos(d);
  return {
    m: Math.hypot(poly(X, t) - xi, poly(Y, t) - eta),
    l1: poly(L1, t) - zeta * TAN_F1,
    l2: poly(L2, t) - zeta * TAN_F2,
  };
}

/** The moment `f` changes sign between two times. */
function cross(f, from, to) {
  const sign = f(from) > 0;
  for (let i = 0; i < 50; i++) {
    const middle = (from + to) / 2;
    if (f(middle) > 0 === sign) from = middle; else to = middle;
  }
  return from;
}

/** Contacts as Dates, length in seconds, and the share of the Sun's area covered at most. Sea level. */
export function nasa(lat, lng) {
  const m = t => shadowAt(lat, lng, t).m;
  let [from, to] = [-2.5, 2.5];
  for (let i = 0; i < 100; i++) {
    const [a, b] = [from + (to - from) / 3, to - (to - from) / 3];
    if (m(a) < m(b)) to = b; else from = a;
  }
  const deepest = (from + to) / 2;
  const when = t => new Date(T0 + t * 3_600_000);
  const outer = t => m(t) - shadowAt(lat, lng, t).l1;
  const inner = t => m(t) + shadowAt(lat, lng, t).l2;
  const at = shadowAt(lat, lng, deepest);
  const total = inner(deepest) < 0;
  const [second, third] = total ? [cross(inner, deepest - 0.2, deepest), cross(inner, deepest, deepest + 0.2)] : [];
  // Radii of the discs in units of the Sun's, and the overlap of two circles.
  const sun = (at.l1 + at.l2) / 2;
  const [r, s] = [(at.l1 - at.l2) / 2 / sun, at.m / sun];
  const covered = s >= 1 + r ? 0 : s <= r - 1 ? 1
    : (Math.acos((s * s + 1 - r * r) / (2 * s)) + r * r * Math.acos((s * s + r * r - 1) / (2 * s * r))
      - 0.5 * Math.sqrt((1 + r - s) * (s + 1 - r) * (s - 1 + r) * (s + 1 + r))) / Math.PI;
  return {
    first: when(cross(outer, -3, deepest)), second: total ? when(second) : null,
    peak: when(deepest),
    third: total ? when(third) : null, last: when(cross(outer, deepest, 3)),
    seconds: total ? (third - second) * 3600 : 0,
    covered,
  };
}
