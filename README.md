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

To regenerate the plain face's share image from `og.html`, add `--share` to the Chromium
command, then rebuild. Droid Sans is bundled under the
[Apache 2.0 licence](site/faces/plain/public/fonts/LICENSE.txt).

### The pages round the planner

`site/` writes everything that is not the planner itself: a page for each of the 41
places, About, Contact, Privacy, How we check, Report a mistake, a page for a wrong
address, two calendar files for each place (`calendar/<place>.ics` for the day and
`calendar/<place>-before.ics` for what to do first), the sitemap and the labels
search engines read. `npm run build` runs it after Vite.

Every fact on a page carries its source and the day we read it (`site/facts.ts`).
A fact that has not been read again within its time (31 days for travel links, 400
for astronomy) takes itself off the page in the reader's browser and leaves one
plain line. To read the sources again, open each address in `site/facts.ts`, check
the page still says what we say, set `READ` to the day, and rebuild.

Travel advice is never repeated, only linked: the Foreign Office changes it.

### Faces

The same site can wear different faces. A face is a folder in `site/faces/` with
its own layout, drawings, words, stylesheet, fonts and icons. The facts are shared.

| `FACE` | Name | Idea |
| --- | --- | --- |
| `plain` | Will I see the eclipse? | The working draft. Never published. |
| `a` | Bring a Colander | What the holes of a colander throw on the ground where you are staying. |
| `b` | Second Contact | An almanac page: the four contacts and where on the Sun's rim to watch. |
| `c` | Two Dawns | A notice pinned up in your street, and a lino print of it under the sky it will have. |

```bash
FACE=a npm run build          # one face into dist/
npm run build:faces           # a, b and c into dist-a/, dist-b/, dist-c/
```

Builds use relative addresses, so the same folder opens at the top of a domain or
under any sub-address. Only the page for a wrong address needs to know where the
site lives: set `SITE_BASE=/some/path/` when it is not `/`.

`scripts/pictures.sh <font-folder>` redraws each face's icons and share picture
from `site/share.ts`. It needs the fonts as TTF files, python3 with fontTools,
`rsvg-convert` and ImageMagick.

## Deploying

The site is a private S3 bucket behind CloudFront.

```bash
FACE=a VITE_POSTHOG_KEY=<project-key> DIST_ID=<cloudfront-id> npm run deploy
```

`scripts/deploy.sh` builds the face you name and publishes it; it refuses the
plain face. `scripts/deploy-archive.sh` then publishes `/2026/`. The bucket has
no index pages, so the archive is stored under the exact name `2026/`, and place
pages are flat files (`places/tarifa.html`). Leave the key out to publish without
a counter. For `404.html` to be shown, CloudFront must answer 403 and 404 from
the bucket with `/404.html`.

## Limits

- **No map data contains trees.** A “clear” answer means that hills and mapped
  buildings are not in the way. Describe your trees and fences yourself.
- The terrain is bare ground at about 30 m resolution.
- Totality lengths differ from NASA's by up to 5 seconds, because NASA uses a
  slightly smaller Moon and a different clock correction.
- The Foreign Office links were last opened on 23 December 2026 (`READ` in
  `site/facts.ts`). They leave the page by themselves 31 days after that, so
  read them again each month.
- Place pages are worked out for the town centre at sea level. Tripoli is given as
  "on the edge": NASA's table puts it just outside the path and our sums just inside.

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
- Fonts, each under the SIL Open Font Licence, with the licence beside the files in
  `site/faces/<face>/public/fonts/`: Grandstander and Andika (a), Old Standard (b),
  Londrina Solid and Zilla Slab (c).
- Every drawing is made by the code in `site/faces/<face>/draw.ts`. No photograph and
  no outside artwork is used.

## Contributing

Issues and pull requests welcome. One rule matters: **this tool must never give a
confident answer it hasn't earned.** If data is missing or something wasn't
checked, say so. Run the type check, build and tests before pushing.
