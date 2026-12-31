# Will I see the eclipse?

[Plan for Monday 2 August 2027](https://eclipse.hammantlabs.com/).
Compare totality at 25 town centres in and around the path, or look up the
partial eclipse in 16 UK towns. London sees about 42% of the Sun covered
at about 10:00 BST. Tarifa gets about 4 minutes 41 seconds of totality starting
at about 10:44:59 local time. All times are estimates.

**Eclipse glasses stay on through every partial phase.** Only inside the path of
totality, and only while the Moon covers the Sun's bright face completely, may they
come off. If cloud hides the Sun or you aren't sure, keep them on. Put them back on the moment any bright
sunlight returns. Never decide by a colander, a clock or this site. Outside
the path, and so everywhere in the UK, they stay on the whole time. Read
[NASA on watching safely](https://science.nasa.gov/eclipses/safety/).

[Replay 12 August 2026](https://eclipse.hammantlabs.com/2026/) in the archive.
An old link to the homepage with a fragment such as
`#lat=51.5074&lng=-0.1278` checks that spot for **2027**.

## Reading the timetable

- Morocco is on GMT all year since 20 September 2026. The code sets this itself,
  because older browsers and Node versions still add an hour.
- The clocks belong to each place. The first table gives the start of totality
  or the maximum of a partial eclipse. The UK table uses BST throughout.
- Times are estimates for sea level. For times shown with seconds, allow 15 seconds
  either way, or 30 within 50 km of the edge of the path. A peak shown without seconds
  is rounded to the nearest minute, so allow 45 seconds either way, or 60 near the
  edge. Other times without seconds are rounded down to the minute, so allow
  75 seconds either way, or 90 near the edge.
- A length of totality can be 10 seconds out, and about 35 seconds too long within
  50 km of the southern edge. `tests/accuracy.test.mjs` holds the code to that. It works
  out the contacts a second way, from NASA's own Besselian elements (`tests/nasa.mjs`), for
  every town and for spots along both edges. Well inside the path the two differ by up to
  10 seconds, and close to the edge by up to 22. Our totality is usually the longer one: by up to
  5 seconds in the middle, 16 in Sana'a and 33 right beside the southern edge.
- “Edge” means a spot within 3 km of NASA's limits on either side, or further out where our
  sums still give totality. Every pin is checked against
  [NASA's table](https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html),
  which stops about 3 km short of our southern limit. Tripoli is one. No text there says
  100%, and the picture and the saved video keep a thin rim of Sun. `src/eclipse.ts` caps
  every figure before it leaves the file.
- If the Sun rises or sets during the eclipse, times and shares cover only what can be
  seen. If the best view is at sunrise or sunset, the pictures start or end there
  and the clock shows that minute, rounded down. In Singapore the figure is for
  sunset, 21 minutes before maximum.
- The map is drawn at build time from NASA's table and Natural Earth's coastline.
- Clear sky is the number of years from 1996 to 2025 with less than 30% cloud on
  2 August, at the full UTC hour nearest to maximum. ERA5 is a coarse grid
  and can miss low cloud near the Strait of Gibraltar. Check the forecast
  close to the day.
- Some of the path is in areas the Foreign Office warns against. Where its page advised
  against travel to a town on the day we read it, the town's page says that first, with the
  day. A pin or an address in a country with a warning everywhere gets it from its
  coordinates. Any other spot abroad gets a link to the page for its country. Read [its advice](https://www.gov.uk/foreign-travel-advice) yourself before you decide
  where to watch.

The eye rule is in `site/eyes.ts`. It stands beside every answer and on the front page, needs
no script and never expires. Nothing on the site may tell anybody to look up because of what
a colander, a clock, a countdown or a drawing shows. The tests check both.

## Checking a spot

Vite renders the tables into HTML at build time. The browser checks the skyline
once you choose a spot on the map, search for a building, open a link to an exact pin or
get a precise location from your device.

- **Names.** A shared link keeps the coordinates and any uncertainty. It leaves out
  your search and ignores names in old links. A name that fits several places prompts
  a question. Granada is in Spain and in Nicaragua (`src/namesakes.ts`). The planner
  groups results with the same identity or street address in a shared country and
  time zone. It also drops identical results without an ID (`src/hits.ts`).
- **Town centres.** The towns on our list use the same sea-level times as their
  own pages. A trailing comma or a recognised province, region or country still selects
  the town, as in “Tarifa, Cádiz, Andalucía, Spain”. Seville, Mecca, Andalusia and Spain
  also go by their local names (`src/places.ts`). Other details go to address search.
  Sharing a listed town opens its page. For towns with totality, we compare the
  centre with the shortest duration we calculate 10 km away. If a pin there could
  miss totality, we say so. Otherwise we give the shorter length if the loss is
  at least 10%. The timing margins are separate.
  An unlisted area without known bounds near the limit shows centre times
  to the minute and leaves the duration for a pin.
  Choose **Check your exact spot** and move the pin to check hills
  and buildings. The distance to the furthest corner of a search result's bounding
  box gives its radius. The planner treats a result as an area if its radius exceeds
  100 m, except for houses, hotels and other buildings. Towns and postcodes count
  as areas even when their radius is smaller.
- **A new search** clears the old answer, picture and address first. An empty, failed or
  unanswered search says so and shows no answer. So does a link whose spot can't be read. A
  late answer from the browser about your location never replaces a newer question.
- **Location accuracy.** With more than 100 m of uncertainty the planner skips the
  skyline check and widens the margin around the path. Where totality is still
  certain, a location accurate to 200 m or better keeps times to the second
  if the longest and shortest durations differ by less than five seconds.
  Otherwise the centre estimate appears beside a range, with clock times and
  the countdown to the minute. The planner checks the centre and 16 points
  around the circle, then samples more closely near the shortest and longest estimates.
  It subtracts the largest local allowance (10 or 35 seconds) from the
  shortest estimate and adds 10 seconds to the longest, then rounds both ends
  outwards to half minutes.
- **Silence is not a no.** Every outside service has a time limit (`src/within.ts`). If the
  height tiles don't come, the page says it couldn't check the hills. "All" and "nowhere"
  are said only when every square was checked. A building service that reports an error with
  status 200 has failed. An outline that cannot be closed also leaves the view
  unconfirmed. The hills map and the report count the Sun as hidden only
  when the skyline covers the upper rim too. A visible rim counts towards the
  greatest coverage a viewer may see.
  Each spot waits only for its own height tiles. The times and the forecast don't wait for these checks.

Who gets what:

| Service | Gets |
| --- | --- |
| Nominatim (address search) | the text of a search, unless it is a town on our list. Its name too, if you ask for another place called the same |
| AWS Terrain Tiles | which height tiles are needed around the spot |
| Overpass (buildings) | the spot, to 4 decimals, about 10 m |
| Open-Meteo (forecast, last week only) | the spot, to 2 decimals, about 1 km |
| OpenFreeMap | which map tiles are on screen |

The Privacy page says the same, and so does a line beside the search box, because
[Nominatim asks](https://operations.osmfoundation.org/policies/nominatim/) people
not to submit personal data.

One setting, `VITE_POSTHOG_KEY` in the environment of the build, decides both whether the
page counter in `src/analytics.ts` is in the bundle and what the Privacy page says about it
(`site/counter.ts`). `.env` files are not read, so the two can't disagree. The counter runs
on the front page and in the 2026 archive, and sends the host and page, never the address
or pin. Don't add a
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
    C --> H["Map of nearby spots with at least part of the Sun in view, hills only"]
```

[astronomy-engine](https://github.com/cosinekitty/astronomy) supplies contact
times and Sun positions. The planner traces rays through
[AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) with curvature
and refraction corrections. It adds nearby [OpenStreetMap](https://www.openstreetmap.org/copyright)
buildings via Overpass. It joins the sections of each outline and includes
courtyard walls in the skyline. A pin in a courtyard is outside. A pin inside
a building gets “Unknown” for every sky clearance. Heights default to metres.
The planner converts feet and inches and takes the tallest valid height in a list.
Where a height is missing it estimates from the number of storeys. It uses the
greatest height on the building or its outer walls, falling back to 8 m only
when none of them has a usable height or storey count.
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

`npm test` runs against whichever face is in `dist/`. `tests/page.mjs` runs the built
planner in Node on a stand-in for the browser. A test can make any outside service fail,
answer oddly or never answer.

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
`calendar/<place>-before.ics` for what to do first), `calendar/decide-by.ics`, the sitemap and the labels
search engines read. `npm run build` runs it after Vite.

The planner and the town page use the same eclipse day title and alarms.
For a pin or an area the title gives the date and the local start of totality,
how much is covered at the partial maximum and when, or a warning at the edge. The full answer
goes in the event notes. The February reminder names the eclipse date and
says when the town gets only a partial eclipse. When the wording changes, update
the affected files’ `DTSTAMP` dates in `site/calendar.ts` or `site/blocks.ts`.

Every fact on a page carries its source and the day we read it (`site/facts.ts`).
A fact that has not been read again within its time (31 days for travel, 400 for
astronomy) takes itself off the page in the reader's browser and leaves one plain line.
With scripts off it stays, with its day beside it. `npm run deploy` refuses to publish
one that is already too old. To read the sources again, open each address in
`site/facts.ts`, check the page still says what we say, set its day, and rebuild.

Travel warnings are dated facts too (`WARNINGS` and `ADVICE_READ` in `site/facts.ts`).
`npm run advice` asks GOV.UK whether the status of any of the 12 countries has changed or
its page has been edited. It changes nothing. A person reads the pages and sets the day.

### Faces

The same site can wear different faces. A face is a folder in `site/faces/` with
its own layout, drawings, words, stylesheet, fonts and icons. The facts are shared.

| `FACE` | Name | Idea |
| --- | --- | --- |
| `plain` | Will I see the eclipse? | The working draft. Never published. |
| `a` | Bring a Colander | What the holes of a colander throw on the ground where you are staying. |
| `b` | Second Contact | An almanac page: the four contacts and where on the Sun's rim each one happens. |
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

Try it first. A dry run builds, reads what is there, prints every upload and delete, and
changes nothing:

```bash
FACE=a npm run deploy -- --dryrun
```

`scripts/deploy.sh` refuses the plain face and any fact that is too old. It puts new files
up first and pages last, the front page last of all. It never syncs with `--delete`. Old
hashed files in `assets/` stay, for visitors who still hold the page before. Each release
leaves a list of its pages and calendar files in `site-files.json`. The next one deletes,
one by one, only what is on that list and no longer in the build (`scripts/retired.mjs`).

The bucket has no index pages, so `scripts/deploy-archive.sh`, a step of the same release,
stores the archive under the exact name `2026/`, and place pages are flat files
(`places/tarifa.html`). Leave the key out to publish without a counter. For `404.html` to be
shown, CloudFront must answer 403 and 404 from the bucket with `/404.html`.

## Limits

- **No map data contains trees.** A “clear” answer means that hills and mapped
  buildings are not in the way. Describe your trees and fences yourself.
- The terrain is bare ground at about 30 m resolution.
- Times differ from NASA's because NASA uses a slightly smaller Moon for totality and a
  different clock correction. The real edge of the Moon has mountains and valleys, which
  neither sum includes.
- Travel advice leaves the page by itself 31 days after `ADVICE_READ` in
  `site/facts.ts`, so read it again each month.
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
