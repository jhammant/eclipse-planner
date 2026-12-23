# Will I see the eclipse?

[Plan for Monday 2 August 2027](https://eclipse.hammantlabs.com/).
Compare totality at 25 town centres in and around the path, or look up the
partial eclipse in 16 UK towns. London sees about 42% of the Sun covered
at 10:00 BST. Tarifa gets about 4 minutes 41 seconds of totality starting
at 10:44:59 local time.

[Replay 12 August 2026](https://eclipse.hammantlabs.com/2026/) in the archive.
An old link to the homepage with a fragment such as
`#lat=51.5074&lng=-0.1278` checks that spot for **2027**.

## Reading the timetable

- Morocco is on GMT all year since 20 September 2026. The code sets this itself,
  because older browsers and Node versions still add an hour.
- The clocks belong to each place. The first table gives the start of totality
  or the maximum of a partial eclipse. The UK table uses BST throughout.
- The figures are sea-level estimates. Tests compare the middle and length of
  totality with eight points on [NASA’s centre line](https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html).
  Allow a few seconds for differences. Check your exact position near the edge.
- “Edge” means a spot where our sums give totality but NASA's limits put it outside,
  or less than 3 km inside. Every pin is checked against
  [NASA's table](https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html),
  which stops about 3 km short of our southern limit. Tripoli is one. No text there says
  100%, and the picture and the saved video keep a thin rim of Sun. `src/eclipse.ts` caps
  every figure before it leaves the file.
- If the Sun rises or sets during the eclipse, times and shares cover only what can be
  seen. In Singapore the figure is for sunset, not for the maximum 21 minutes later.
- The map is drawn at build time from NASA's table and Natural Earth's coastline.
- Clear sky is the number of years from 1996 to 2025 with less than 30% cloud on
  2 August, at the full UTC hour nearest to maximum. ERA5 is a coarse grid
  and can miss low cloud near the Strait of Gibraltar. Check the forecast
  close to the day.
- Check [Foreign Office advice](https://www.gov.uk/foreign-travel-advice)
  before booking. Some of the path is in areas with travel warnings.

**Watch safely.** Wear undamaged ISO 12312-2 eclipse glasses for every partial
phase, including the entire UK eclipse. Only inside the path while the bright
Sun is completely hidden may you remove them. Replace them immediately when
sunlight returns. Never rely on calculated times or the simulation for eye
safety. Read [NASA’s safety guidance](https://science.nasa.gov/eclipses/safety/).

## Checking a spot

Vite renders the tables into HTML at build time. The skyline calculation runs
in the browser after a search, a tap on a town, a location request or a shared
pin. Town names in the timetable work offline once the page has loaded.
Other searches send the submitted query to Nominatim. Map, terrain, building
and short-range forecast providers receive the spot being checked. Shared links
include the exact pin and, for a town from the timetable, its name. They never
include the address a search returned. The page says all this beside the search
box and the link button, because
[Nominatim asks](https://operations.osmfoundation.org/policies/nominatim/) people
not to submit personal data.

The page counter in `src/analytics.ts` is off unless `VITE_POSTHOG_KEY` is set at
build time. It sends the host and page, never the address or pin. Don't add a
general-purpose counter script: most send the full page address, and here the
part after `#` is somebody's spot.

```mermaid
flowchart TD
    A["Town, address, GPS or map tap"] --> B["astronomy-engine<br/>contact times, Sun position, share covered"]
    B --> C["Skyline from terrain<br/>Earth curvature and refraction"]
    C --> D["OpenStreetMap buildings within 1.5 km"]
    D --> E["Your own trees and fences<br/>height and distance you supply"]
    E --> F{"Is the Sun above<br/>that skyline?"}
    F --> G["Clear, close or hidden, with a picture of the view"]
    C --> H["Map of nearby spots with a clear view, hills only"]
```

[astronomy-engine](https://github.com/cosinekitty/astronomy) supplies contact
times and Sun positions. The planner traces rays through
[AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) with curvature
and refraction corrections. It adds nearby [OpenStreetMap](https://www.openstreetmap.org/copyright)
buildings via Overpass, using 8 m if both height and floor count are missing.
[OpenFreeMap](https://openfreemap.org/) supplies the basemap. The nearby
visibility scan checks hills only. Add any trees or fences yourself.

The Sun is about 82° up at maximum in Luxor and 38° in Tarifa. Hills usually
matter less there than in the 2026 UK evening eclipse. A tall building close
by can still hide the Sun.

## Development

Use Node 22.14 or newer. Build before testing so the homepage check reads
the current bundle.

```bash
npm ci
npm run dev
npm run typecheck
npm run build
npm test
```

The event records live in `src/eclipse.ts` and town coordinates in
`src/places.ts`. Refresh `src/cloud.json` with `npm run weather` before a
release if the locations change. The script requests
[Open-Meteo’s ERA5 archive](https://open-meteo.com/en/docs/historical-weather-api)
once per year, 1996–2025, and paces itself to their limit of 600 places a
minute, so it takes about two and a half minutes.
It replaces the file only after all samples pass validation. Rebuild to embed
the results. Without observations the table shows dashes and disables sorting
by clear sky.

`node scripts/path.mjs` rebuilds `src/limits.json` from NASA's table and
`src/path.json` from Natural Earth's coastline.

`src/zones.json` holds time zone outlines for the countries on and beside the path,
made by `scripts/zones.mjs`. `tz-lookup` covers the rest of the world. It is a coarse
grid, and near borders it can be tens of kilometres out.

With Python Playwright and its Chromium and WebKit browsers installed,
run each check separately. The script serves local files through interception
and blocks external requests. Screenshots go to the output directory.

```bash
python3 scripts/browser.py --engine chromium --output dist/checks
python3 scripts/browser.py --engine webkit --output dist/checks
```

Add `--live` to check a real address against the real map, terrain, building and
address services. Counters stay blocked.

To regenerate the share image from `og.html`, add `--share` to the Chromium
command, then rebuild. Droid Sans is bundled under the
[Apache 2.0 licence](public/fonts/LICENSE.txt).

## Deploying

The site is a private S3 bucket behind CloudFront.

```bash
VITE_POSTHOG_KEY=<project-key> DIST_ID=<cloudfront-id> npm run deploy
```

`scripts/deploy.sh` publishes the site and `scripts/deploy-archive.sh` then
publishes `/2026/`. The bucket has no index pages, so the archive is stored under
the exact name `2026/`. Leave the key out to publish without a counter. For a
subpath, set `BASE_PATH` with its trailing slash at build time.

## Limits

- **No map data contains trees.** A “clear” answer means that hills and mapped
  buildings are not in the way. Describe your trees and fences yourself.
- The terrain is bare ground at about 30 m resolution.
- Totality lengths differ from NASA's by up to 5 seconds, because NASA uses a
  slightly smaller Moon and a different clock correction.
- Foreign Office advice in `index.html` and `src/places.ts` was read on
  23 December 2026. Read it again before each release.

## Licence

Code: [MIT](LICENSE). The data carries its own terms:

- Map and building data © [OpenStreetMap](https://www.openstreetmap.org/copyright)
  contributors, [ODbL](https://opendatacommons.org/licenses/odbl/).
- Elevation: [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/).
- Weather: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), with
  [ERA5](https://doi.org/10.24381/cds.adbb2d47) from Copernicus / ECMWF.
- Address search: [Nominatim](https://operations.osmfoundation.org/policies/nominatim/).
- Time zone outlines: [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder)
  2026f, from OpenStreetMap, ODbL.
- Coastline: [Natural Earth](https://www.naturalearthdata.com/), public domain.
- Path table: [NASA](https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html), Fred Espenak.

## Contributing

Issues and pull requests welcome. One rule matters: **this tool must never give a
confident answer it hasn't earned.** If data is missing or something wasn't
checked, say so. Run the type check, build and tests before pushing.
