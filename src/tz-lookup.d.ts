/**
 * `tz-lookup` ships no types. It is a single CommonJS function over a packed
 * copy of the timezone boundary polygons.
 */
declare module 'tz-lookup' {
  /** IANA zone name for a coordinate. Throws on out-of-range input. */
  export default function tzlookup(lat: number, lon: number): string;
}
