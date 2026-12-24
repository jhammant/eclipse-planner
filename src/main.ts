import type { MapLibreMap, Marker, GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import { track } from './analytics';
import { findPlace, places, uk, type Place } from './places';
import { namesakes } from './namesakes';
import './tool.css';
import { clearAnswer, showAnswer } from '@face/client.ts';
import { answerFrom, estimate } from '../site/answer.ts';
import { travelTo, travelWarning } from '../site/facts.ts';
import { eyeRule } from '../site/eyes.ts';
import { escapeText, shortName } from '../site/live.ts';
import { tellApart, withoutDoubles, type Hit } from './hits';
import { LIMITS_MS, within } from './within';
import { forgetMissingTiles } from './dem';

import { statusAt, startTicker } from './countdown';
import { installErrorHandlers } from './errors';

import {
  buildingSkyline,
  containingBuilding,
  fetchBuildings,
  preloadBuildingTiles,
  BUILDING_RADIUS_M,
} from './buildings';
import {
  circumstances,
  clockZone,
  compassPoint,
  formatTime as clock,
  archive,
  current,
  coverage,
  duration,
  observerAt,
  peakTime,
  timeline,
  type Circumstances,
  type Frame,
} from './eclipse';
import {
  clearance,
  computeHorizon,
  destination,
  nearFieldAltitude,
  obstructionAt,
  withBuildings,
  withNearField,
  type HorizonProfile,
} from './horizon';
import { scanVisibility } from './shadegrid';
import { renderSky } from './skyview';
import { fetchCloudForecast, type ForecastResult } from './weather';

const event = document.documentElement.hasAttribute('data-archive') ? archive : current;
const formatTime = (d: Date) => clock(d, state.zone);
track('$pageview');

const TERRAIN_SOURCE = 'terrarium';

interface State {
  zone: string;
  /** Another clock within about a kilometre, when the pin is beside such a border. */
  otherZone: string | undefined;
  /** From the coordinates, for travel advice. Unknown away from the path. */
  country: string | undefined;
  lat: number;
  lng: number;
  label: string;
  profile: HorizonProfile | null;
  circ: Circumstances | null;
  frames: Frame[];
  forecast: ForecastResult | undefined;
  /** 'pending' while querying, 'failed' if the query died, else how many were found. */
  buildings: 'pending' | 'failed' | number;
  /** The pin sits inside a footprint, so its own walls must not be modelled. */
  insideBuilding: boolean;
  /** Has the user actually told us what is in front of them? */
  nearAnswered: boolean;
  verticalSpan: number;
  frameIndex: number;
  playing: boolean;
  recording: boolean;
  /** Measured skyline, before the user's near-field screen is applied. */
  baseProfile: HorizonProfile | null;
  /** User-described trees / houses in front of them. */
  nearHeight: number;
  nearDistance: number;
}

const state: State = {
  lat: 0,
  lng: 0,
  zone: 'UTC',
  otherZone: undefined,
  country: undefined,
  label: '',
  profile: null,
  circ: null,
  frames: [],
  forecast: undefined,
  buildings: 'pending',
  insideBuilding: false,
  nearAnswered: false,
  verticalSpan: 26,
  frameIndex: 60,
  playing: false,
  recording: false,
  baseProfile: null,
  nearHeight: 0,
  nearDistance: 20,
};

installErrorHandlers();

const $ = <T extends HTMLElement>(sel: string): T => document.querySelector(sel) as T;

const reportEl = $('#report');
const skyCanvas = $<HTMLCanvasElement>('#sky');
const timeInput = $<HTMLInputElement>('#time');
const timeLabel = $<HTMLOutputElement>('#time-label');
const zoomInput = $<HTMLInputElement>('#zoom');
const playBtn = $<HTMLButtonElement>('#play');
const recordBtn = $<HTMLButtonElement>('#record');
const shareBtn = $<HTMLButtonElement>('#share');
const hintEl = $('#finder-hint');
const faceEl = document.querySelector<HTMLElement>('#face-answer');

/** One of our own towns, if these are its coordinates. The only way a spot gets a town's name. */
const townAt = (lat: number, lng: number): Place | undefined =>
  places.find(p => Math.abs(p.lat - lat) < 1e-5 && Math.abs(p.lng - lng) < 1e-5);

/** "Granada, Spain", "London, UK", "Gibraltar". */
const townName = (p: Place) => (p.name === p.country ? p.name : `${p.name}, ${p.country}`);

const spotName = () => `this spot (${state.lat.toFixed(4)}, ${state.lng.toFixed(4)})`;

/** The face's own answer. It gets the same figures the report is written from. */
function tellFace(c: Circumstances | null) {
  if (!faceEl || event !== current) return;
  const name = escapeText(state.label ? shortName(state.label) : spotName());
  const town = townAt(state.lat, state.lng);
  showAnswer(faceEl, c && answerFrom(c, state.zone, name, state.frames), town,
    town ? { before: travelWarning(town.name), after: '' } : travelTo(state.country));
}

// ---------------------------------------------------------------- permalink

/**
 * The location lives in the URL hash, so any spot can be linked and shared, and
 * refresh/back behave the way people expect.
 */
interface Near { height: number; distance: number }

/** A number written out in full. `Number('')` is 0, which would be a spot in the Atlantic. */
const plainNumber = (s: string | null) => (s !== null && /^-?\d{1,3}(\.\d+)?$/.test(s) ? Number(s) : NaN);

/** Null when the address holds no spot at all, such as `#safety`. A spot that can't be read is `broken`. */
function readHash(): { lat: number; lng: number; near: Near } | 'broken' | null {
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  const lat = plainNumber(h.get('lat'));
  const lng = plainNumber(h.get('lng'));
  if (!h.has('lat') && !h.has('lng')) return null;
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return 'broken';

  // Older links also carry a name (`at`). It is left unread: anybody can write one, and the
  // name of a spot comes from its coordinates.
  const nh = plainNumber(h.get('nh'));
  const nd = plainNumber(h.get('nd'));
  return {
    lat,
    lng,
    // Kept within what the sliders can show, or the page would describe something nobody can see or change.
    near: { height: nh > 0 ? Math.min(30, nh) : 0, distance: nd > 0 ? Math.min(200, Math.max(3, nd)) : 20 },
  };
}

/**
 * Update the shareable URL.
 *
 * `location.hash = ...` was wrong on two counts: it pushed a history entry for
 * every step of a slider drag (hundreds of them, trapping the back button), and
 * it fired `hashchange` asynchronously. The guard against our own event was a
 * `setTimeout(..., 0)` flag, which lost the race under rapid updates — a stray
 * hashchange then re-entered `update()` and kicked off a full terrain recompute
 * and network fetch mid-drag. `replaceState` fires no event at all, so the whole
 * race disappears along with the history spam.
 */
function writeHash(lat: number, lng: number) {
  const h = new URLSearchParams();
  h.set('lat', lat.toFixed(5));
  h.set('lng', lng.toFixed(5));
  // Coordinates only. A search returns a full address, which would put somebody's home by
  // name in a link they pass on.
  if (state.nearHeight > 0) {
    h.set('nh', String(state.nearHeight));
    h.set('nd', String(state.nearDistance));
  }
  history.replaceState(null, '', `#${h.toString()}`);
}

// Only fires for navigation we did not cause — a pasted link, or back/forward.
window.addEventListener('hashchange', followHash);

function followHash() {
  const h = readHash();
  if (!h) return;
  clearSearchBox();
  if (h === 'broken') {
    startOver();
    setHint('That link is broken: it holds no spot we can read. Type a town or a postcode instead.');
    return;
  }
  goTo(h.lat, h.lng, '', h.near);
}

// ---------------------------------------------------------------- map

let map: MapLibreMap | undefined;
let marker: Marker | undefined;
let mapRequested = false;

async function loadMap() {
  if (mapRequested) return;
  mapRequested = true;
  try {
    const lib = await import('maplibre-gl');
    await import('maplibre-gl/dist/maplibre-gl.css');
    createMap(lib);
  } catch {
    noteMap('The map didn’t load. You can still check a town or postcode.');
  }
}

const mapNote = $('#map-note');
function noteMap(message: string) {
  mapNote.textContent = message;
  mapNote.hidden = !message;
}

function createMap({ MapLibreMap, Marker, NavigationControl, ScaleControl }: typeof import('maplibre-gl')) {
  const instance = new MapLibreMap({
    container: 'map',
    style: 'https://tiles.openfreemap.org/styles/liberty',
    center: [state.lng, state.lat],
    zoom: 14,
    pitch: 55,
    maxPitch: 85,
    attributionControl: { compact: true },
    // Without this the map's touch-action: none swallows one-finger scrolling and
    // the page reads as frozen on a phone. Two fingers still pan; a tap still drops
    // the pin. On desktop it also stops the wheel hijacking page scroll.
    cooperativeGestures: true,
  });

  if (import.meta.env.DEV) {
    // Test hooks: the map needs a visible tab to render (Chrome throttles
    // requestAnimationFrame when hidden), so automated checks drive `update`
    // directly. See maptest.html for verifying the map itself.
    Object.assign(window, { __map: instance, __update: update, __state: state });
  }

  const late = setTimeout(
    () => noteMap('The map service hasn’t answered. The answer above doesn’t need the map.'),
    LIMITS_MS.map,
  );
  instance.on('load', () => {
    clearTimeout(late);
    noteMap('');
  });

  instance.on('error', (e) => {
    // Basemap problems must not take the whole tool down — the eclipse maths and
    // the sky view work without it.
    console.error('[map]', (e as { error?: Error }).error?.message ?? e);
  });

  instance.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
  instance.addControl(new ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-left');

  const pin = new Marker({ color: '#ffb84d', draggable: true })
    .setLngLat([state.lng, state.lat])
    .addTo(instance);
  map = instance;
  marker = pin;
  findBtn.hidden = false;

  instance.on('load', () => {
    instance.addSource(TERRAIN_SOURCE, {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      tileSize: 256,
      encoding: 'terrarium',
      maxzoom: 13,
      attribution: 'Terrain: <a href="https://registry.opendata.aws/terrain-tiles/">AWS Terrain Tiles</a>',
    });
    instance.setTerrain({ source: TERRAIN_SOURCE, exaggeration: 1.3 });

    instance.addSource('sightline', { type: 'geojson', data: emptyFC() });
    instance.addLayer({
      id: 'sightline',
      type: 'line',
      source: 'sightline',
      paint: {
        'line-color': '#ffb84d',
        'line-width': 3,
        'line-dasharray': [2, 1.5],
        'line-opacity': 0.9,
      },
    });

    instance.addSource('shade-grid', { type: 'geojson', data: emptyFC() });
    instance.addLayer(
      {
        id: 'shade-grid',
        type: 'fill',
        source: 'shade-grid',
        paint: {
          // Same thresholds as the written verdict, so the map and the text can
          // never disagree about what counts as a clear view.
          // `step` stops are inclusive (>=) but the written verdict is strict (> 0,
          // > 3), so the stops are nudged a hair past the boundary. Otherwise a
          // clearance of exactly 0.00 painted amber while the words said blocked.
          'fill-color': ['step', ['get', 'clearance'], '#f87171', 0.001, '#fbbf24', 3.001, '#4ade80'],
          // Low enough that roads and field boundaries still read underneath —
          // people need to recognise the place, not just the colour.
          'fill-opacity': 0.45,
        },
      },
      // Under the sightline, so the bearing to the Sun stays legible over the grid.
      'sightline',
    );

    if (state.circ) drawSightline(state.lat, state.lng, state.circ.peak.sun.azimuth);
  });

  instance.on('click', (e: MapMouseEvent) => {
    clearSearchBox();
    void update(e.lngLat.lat, e.lngLat.wrap().lng, '');
  });

  pin.on('dragend', () => {
    const { lat, lng } = pin.getLngLat().wrap();
    clearSearchBox();
    void update(lat, lng, '');
  });
}

function clearSearchBox() {
  const el = document.querySelector<HTMLInputElement>('#place-search');
  if (el) el.value = '';
}

function emptyFC() {
  return { type: 'FeatureCollection' as const, features: [] };
}

function drawSightline(lat: number, lng: number, azimuth: number) {
  const src = map?.getSource('sightline') as GeoJSONSource | undefined;
  if (!src) return;
  const far = destination(lat, lng, azimuth, 6000);
  src.setData({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: [[lng, lat], [far.lng, far.lat]] },
      },
    ],
  });
}

// ---------------------------------------------------------------- update cycle

let generation = 0;
/** The number of the request for the visitor's location that is still wanted, or 0. */
let locating = 0;

/** Nothing on the page may still speak about the last spot once somebody asks about another. */
function forgetAnswer() {
  lookup?.abort();
  locating = 0;
  generation++;
  stopPlayback();
  state.circ = null;
  state.frames = [];
  state.baseProfile = state.profile = null;
  state.forecast = undefined;
  statusEl.hidden = true;
  reportEl.innerHTML = '';
  if (faceEl) clearAnswer(faceEl);
  offer('', []);
}

/** A new search: the old answer, its picture, its link and its panels go before anything is looked up. */
function startOver() {
  forgetAnswer();
  setHint('');
  $('.layout').hidden = true;
  history.replaceState(null, '', location.pathname + location.search);
}

/**
 * `near` is what a link says stands in front of the visitor. Without it, whatever they entered
 * stays with the spot they entered it for and is gone at the next one.
 */
async function update(lat: number, lng: number, label = '', near?: Near) {
  forgetAnswer();
  const gen = generation;
  const town = townAt(lat, lng);
  if (town) {
    ({ lat, lng } = town);
    label = townName(town);
  }
  if (near || lat !== state.lat || lng !== state.lng) {
    state.nearHeight = near?.height ?? 0;
    state.nearDistance = near?.distance ?? 20;
    state.nearAnswered = state.nearHeight > 0;
    syncNearFieldUI();
  }
  dropShadeGridIfElsewhere(lat, lng);
  $('.layout').hidden = false;
  marker?.setLngLat([lng, lat]);
  void loadMap();
  state.lat = lat;
  state.lng = lng;
  state.label = label;
  state.otherZone = undefined;
  state.country = undefined;
  state.buildings = 'pending';
  state.insideBuilding = false;
  $('.sky-panel').hidden = true;
  (map?.getSource('sightline') as GeoJSONSource | undefined)?.setData(emptyFC());
  writeHash(lat, lng);

  const rough = circumstances(observerAt(lat, lng, 0), event);
  if (!rough) {
    reportEl.innerHTML = whereamiHtml() + `<p>No solar eclipse is visible here on ${event.name}.</p>`;
    tellFace(null);
    return;
  }

  // Our own towns carry their zone, so they still work without a connection.
  if (town) {
    state.zone = town.zone;
  } else {
    reportEl.innerHTML = whereamiHtml() + '<p class="spinner">Finding the local time…</p>';
    try {
      const { zoneAt, otherClock, countryAt } = await within(LIMITS_MS.clocks, () => import('./zones'));
      if (gen !== generation) return;
      state.zone = zoneAt(lat, lng);
      state.country = countryAt(lat, lng);
      state.otherZone = otherClock(lat, lng, rough.peak.time);
    } catch {
      if (gen !== generation) return;
      reportEl.innerHTML = whereamiHtml() + '<p>The local time could not be loaded. Check your connection and try again.</p>';
      return;
    }
  }
  const waiting = () => {
    reportEl.innerHTML = summary(rough) + '<p class="spinner">Checking the hills…</p>' + forecastHtml();
  };
  waiting();
  tellFace(rough);

  // The forecast needs nothing but the spot, so it doesn't wait for the hills or fail with them.
  void fetchCloudForecast(lat, lng, event.date, rough).then((f) => {
    if (gen !== generation) return;
    state.forecast = f;
    if (state.profile) renderReport();
    else waiting();
  });

  const azimuths = [rough.partialBegin, rough.peak, rough.partialEnd]
    .filter(Boolean)
    .map((f) => (f as Frame).sun.azimuth);

  forgetMissingTiles();
  const terrain = await computeHorizon(lat, lng, {
    fromAzimuth: Math.floor(Math.min(...azimuths)) - 20,
    toAzimuth: Math.ceil(Math.max(...azimuths)) + 20,
    azimuthStep: 0.5,
  });
  if (gen !== generation) return;

  // Redo the astronomy now that we know how high the ground actually is.
  const observer = observerAt(lat, lng, terrain.groundElevation);
  const circ = circumstances(observer, event) ?? rough;
  $('.sky-panel').hidden = false;

  state.baseProfile = terrain;
  state.profile = applyNearField(terrain);
  state.circ = circ;
  state.frames = timeline(circ, observer, 160);

  timeInput.max = String(state.frames.length - 1);
  state.frameIndex = state.frames.reduce(
    (best, f, i) => (Math.abs(+f.time - +circ.peak.time) < Math.abs(+state.frames[best].time - +circ.peak.time) ? i : best),
    0,
  );
  timeInput.value = String(state.frameIndex);

  drawSightline(lat, lng, circ.peak.sun.azimuth);
  tellFace(circ);
  renderReport();
  renderCurrentFrame();

  // Buildings refine the answer and don't block the first paint. Without the ground's own
  // height there is nothing to stand them on.
  if (terrain.coverage < 0.95) return;

  void (async () => {
    const buildings = await fetchBuildings(lat, lng, BUILDING_RADIUS_M);
    if (gen !== generation) return;

    // Each branch repaints: leaving the 'pending' text on screen would keep
    // claiming we were still checking long after we stopped.
    if (buildings === null) {
      state.buildings = 'failed';
      renderReport();
      return;
    }
    if (!buildings.length) {
      state.buildings = 0;
      renderReport();
      return;
    }

    // A geocoded house number, a postcode, or an indoor GPS fix all land inside a
    // footprint. Modelling the observer's own walls would wrap a 30-40° obstruction
    // right around them and report a confident, wrong "hidden".
    if (containingBuilding(lng, lat, buildings)) {
      state.insideBuilding = true;
      state.buildings = 0;
      renderReport();
      renderCurrentFrame();
      return;
    }

    await preloadBuildingTiles(buildings);
    if (gen !== generation) return;

    const bins = buildingSkyline(buildings, {
      lat,
      lng,
      eyeElevation: terrain.groundElevation + terrain.eyeHeight,
    });
    state.baseProfile = withBuildings(terrain, bins);
    state.profile = applyNearField(state.baseProfile);
    state.buildings = buildings.length;
    renderReport();
    renderCurrentFrame();
  })();
}

// ---------------------------------------------------------------- report

function clearanceClass(deg: number): string {
  if (deg > 3) return 'ok';
  if (deg > 0) return 'marginal';
  return 'blocked';
}

function clearanceWord(deg: number): string {
  if (deg > 3) return 'clear';
  if (deg > 0) return 'marginal';
  return 'blocked';
}

function contactRow(label: string, frame: Frame | null, profile: HorizonProfile): string {
  if (!frame) return '';
  const cl = clearance(profile, frame.sun.azimuth, frame.sun.altitude);
  return `
    <tr>
      <td>${label}</td>
      <td>${clock(frame.time, state.zone, true)}</td>
      <td>${frame.sun.altitude.toFixed(1)}°</td>
      <td>${frame.sun.azimuth.toFixed(0)}° ${compassPoint(frame.sun.azimuth)}</td>
      <td class="${clearanceClass(cl)}">${cl > 0 ? '+' : ''}${cl.toFixed(1)}° ${clearanceWord(cl)}</td>
    </tr>`;
}

/**
 * Always say whose spot this is. Without it, someone in a Sheffield valley reads a
 * confident green verdict that is silently about a park in London.
 */
function whereamiHtml(): string {
  const where = state.label || `The spot at ${state.lat.toFixed(4)}, ${state.lng.toFixed(4)}`;
  return `<p class="whereami">${escapeText(where)}</p>`;
}

/** Say what we actually checked — never imply buildings were included when they weren't. */
function buildingsNote(): string {
  if (state.insideBuilding) return 'Pin is inside a building, so buildings were not applied.';
  if (state.buildings === 'pending') {
    return `Still checking OpenStreetMap for buildings within ${BUILDING_RADIUS_M} m — this answer
      is terrain only so far.`;
  }
  if (state.buildings === 'failed') {
    return `Couldn't load building data (the map server is busy), so this is terrain only and may
      be too optimistic in a town. <button type="button" data-retry>Try again</button>`;
  }
  if (state.buildings === 0) return `No buildings mapped within ${BUILDING_RADIUS_M} m.`;
  return `Skyline includes ${state.buildings.toLocaleString()} OpenStreetMap buildings within
    ${BUILDING_RADIUS_M} m.`;
}

function zoneName(zone: string, at: Date) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: clockZone(zone, at), timeZoneName: 'short',
  }).formatToParts(at).find(part => part.type === 'timeZoneName')?.value;
}

function summary(c: Circumstances) {
  const main = c.edge || !c.totalBegin ? c.peak.time : c.totalBegin.time;
  const view = c.edge
    ? `On the edge of the path: you may miss totality. Most covered at about ${peakTime(c, state.zone)}`
    : c.totalBegin
    ? `Total for about ${duration(c.totalSeconds)} from about ${clock(c.totalBegin.time, state.zone, true)}`
    : `Partial: ${coverage(c.peakObscuration)} covered at about ${c.peakAt ? `${c.peakAt}, ` : ''}${peakTime(c, state.zone)}`;
  return `${whereamiHtml()}<strong>${view} ${zoneName(state.zone, main)}</strong>
    ${c.edge ? '<p>This spot is outside NASA’s limits for totality or within 3 km of them. Further into the path is surer.</p>' : ''}
    ${state.otherZone ? `<p>Clocks change at a border about a kilometre from here. On the other side this is
      ${clock(main, state.otherZone)} ${zoneName(state.otherZone, main)}. Check which side you’ll be on.</p>` : ''}
    ${eyeRule(Boolean(c.totalBegin) && !c.edge)}
    <p class="estimate">${estimate({ ...c, dark: Boolean(c.totalBegin) && !c.edge })} <a href="#safety">More on watching safely</a></p>`;
}

/** The rows, the reason there are none, or nothing when it isn't the week for it. */
function forecastHtml(): string {
  const { forecast } = state;
  if (forecast === 'failed') return '<p class="note">The cloud forecast service didn’t answer. Try again later.</p>';
  if (!Array.isArray(forecast)) return '';
  return `
      <h3 class="section">Cloud forecast from Open-Meteo</h3>
      <table class="contacts">
        <thead><tr><th>Local time</th><th>Cloud cover</th></tr></thead>
        <tbody>${forecast.map(f => `<tr><td>${formatTime(f.time)}</td><td>${f.totalCloud}%</td></tr>`).join('')}</tbody>
      </table>`;
}

function renderReport() {
  const { circ, profile } = state;
  if (!circ || !profile) return;

  if (profile.coverage < 0.95) {
    reportEl.innerHTML = summary(circ) +
      `<p class="unchecked"><strong>We couldn’t check the hills or buildings.</strong> The height service didn’t answer,
        so we don’t know whether anything there hides the Sun. That is not a no, and the times above don’t depend on it.
        The picture assumes an open view. <button type="button" data-retry>Try again</button></p>` + forecastHtml();
    return;
  }
  const peakClear = clearance(profile, circ.peak.sun.azimuth, circ.peak.sun.altitude);
  const blocker = obstructionAt(profile, circ.peak.sun.azimuth);
  const blockerWord =
    blocker?.source === 'assumed'
      ? 'the trees or buildings you described'
      : blocker?.source === 'building'
      ? 'a building'
      : 'high ground';

  let tone: string;
  let headline: string;
  let detail: string;

  // Scan the whole event, not just maximum: a spot can be wide open at first
  // contact and lost behind a roof well before the deepest point.
  const visible = state.frames.map(
    (f) => clearance(profile, f.sun.azimuth, f.sun.altitude) > 0,
  );
  const firstVis = visible.indexOf(true);
  const lastVis = visible.lastIndexOf(true);
  const bestVis = firstVis < 0
    ? 0
    : Math.max(...state.frames.filter((_, i) => visible[i]).map((f) => f.obscuration));
  const minutesBetween = (a: Date, b: Date) => Math.round(Math.abs(+b - +a) / 60000);

  const checkedBuildings = typeof state.buildings === 'number' && state.buildings > 0;

  if (state.insideBuilding) {
    tone = 'warn';
    headline = 'Move the pin outside';
    detail = `This pin is inside a building, so we can't tell what sky it sees. Drag it to the
      garden, balcony, street or field where you'll actually be standing.`;
  } else if (firstVis < 0) {
    tone = 'bad';
    headline = 'No — not from here';
    detail = `The Sun stays behind ${blockerWord}${
      blocker ? ` about ${Math.round(blocker.distance)} m away` : ''
    } for the whole eclipse. You need somewhere with a clear view towards ${compassPoint(circ.peak.sun.azimuth)}.`;
  } else if (circ.peakAt) {
    tone = 'warn';
    headline = `Most covered at ${circ.peakAt}`;
    detail = `${circ.peakAt === 'sunset'
      ? 'The Sun sets while the Moon is still moving across it.'
      : 'The deepest part is over before the Sun rises.'} You may see up to ${coverage(bestVis)} covered
      above your skyline. You need an open view towards ${compassPoint(circ.peak.sun.azimuth)}.`;
  } else if (peakClear <= 0) {
    tone = 'warn';
    headline = 'Hidden at maximum';
    detail = `You may still see up to ${coverage(bestVis)} covered when the Sun clears ${blockerWord}.`;
  } else if (peakClear < 3) {
    tone = 'warn';
    headline = 'Maybe — it will be close';
    detail = `The Sun clears your skyline by ${peakClear.toFixed(1)}° — ${
      peakClear < 1.5 ? "about a finger's width" : "about two fingers' width"
    } held at arm's length. Anything you haven't told us about will hide it.`;
  } else {
    tone = 'good';
    headline = 'Clear at maximum';
    detail = `The Sun sits ${peakClear.toFixed(0)}° above the skyline at maximum.
      We checked ${checkedBuildings ? 'the hills and mapped buildings' : 'the hills'}.`;

    // Clear at maximum but lost before the end is worth saying out loud.
    if (lastVis < state.frames.length - 1) {
      const lostAt = state.frames[lastVis];
      const lostMins = minutesBetween(lostAt.time, state.frames[state.frames.length - 1].time);
      if (lostMins >= 3) {
        detail += ` It drops behind your skyline at ${formatTime(lostAt.time)}, so you'll miss the
          last ${lostMins} minutes.`;
      }
    }
  }

  // Never let a green verdict imply we accounted for trees the user never mentioned.
  if ((tone === 'good' || tone === 'warn') && !state.nearAnswered && !state.insideBuilding) {
    detail += ` <strong>This assumes nothing is in front of you.</strong> Trees and fences aren't on
      any map — tell us what you can actually see, below.`;
  }

  reportEl.innerHTML = `
    ${summary(circ)}
    <div class="verdict ${tone}">
      <span class="big">${headline}</span>
      <p>${detail}</p>
    </div>

    <div class="stat-row">
      <div class="stat">
        <div class="label">${circ.peakAt ? 'Most covered' : 'Maximum at'}</div>
        <div class="value">${peakTime(circ, state.zone)}</div>
      </div>
      <div class="stat">
        <div class="label">Sun’s direction</div>
        <div class="value">${compassPoint(circ.peak.sun.azimuth)} ${circ.peak.sun.azimuth.toFixed(0)}°</div>
      </div>
      <div class="stat">
        <div class="label">Sun altitude</div>
        <div class="value">${Math.max(0, circ.peak.sun.altitude).toFixed(1)}°</div>
      </div>
      <div class="stat">
        <div class="label">Ground height</div>
        <div class="value">${profile.groundElevation.toFixed(0)} m</div>
      </div>
    </div>

    <h3 class="section">Timings (${state.zone})</h3>
    <table class="contacts">
      <thead>
        <tr><th>Stage</th><th>Time</th><th>Alt</th><th>Bearing</th><th>Sky clearance</th></tr>
      </thead>
      <tbody>
        ${contactRow(circ.sunrise ? 'Sunrise' : 'First contact', circ.partialBegin, profile)}
        ${contactRow(circ.edge ? 'Totality may start' : 'Totality starts', circ.totalBegin, profile)}
        ${circ.peakAt ? '' : contactRow('Maximum', circ.peak, profile)}
        ${contactRow(circ.edge ? 'Totality may end' : 'Totality ends', circ.totalEnd, profile)}
        ${contactRow(circ.sunset ? 'Sunset' : 'Last contact', circ.partialEnd, profile)}
      </tbody>
    </table>
    <p class="note">${buildingsNote()}${
      state.nearHeight > 0
        ? ` Plus your ${state.nearHeight} m screen at ${state.nearDistance} m.`
        : ''
    }</p>

    ${forecastHtml()}
  `;
}

// The report can hold a "Try again" button; delegate so it survives re-renders.
reportEl.addEventListener('click', (e) => {
  if ((e.target as HTMLElement)?.dataset?.retry !== undefined) {
    void update(state.lat, state.lng, state.label);
  }
});

// ---------------------------------------------------------------- sky view

function renderCurrentFrame() {
  const frame = state.frames[state.frameIndex];
  if (!frame) return;

  // Keep the horizon and the Sun both in shot if they fit; past that, lock on.
  const bottom = -2;
  const top = frame.sun.altitude + 3;
  const centerAltitude =
    top - bottom <= state.verticalSpan ? (top + bottom) / 2 : frame.sun.altitude;

  const profile = state.profile && state.profile.coverage >= 0.95 ? state.profile : null;
  renderSky(skyCanvas, profile, frame, {
    centerAzimuth: frame.sun.azimuth,
    centerAltitude,
    verticalSpanDeg: state.verticalSpan,
    assumedAltitude:
      state.nearHeight > 0 && profile
        ? nearFieldAltitude(profile, state.nearHeight, state.nearDistance)
        : undefined,
  });

  const cl = profile
    ? clearance(profile, frame.sun.azimuth, frame.sun.altitude)
    : frame.sun.altitude;

  timeLabel.value =
    `${formatTime(frame.time)}, ${coverage(frame.obscuration)} covered` +
    (cl <= 0 ? ', hidden' : '');
}

let framePending = 0;

/** Draw at most once per animation frame while a slider is being dragged. */
function scheduleFrame() {
  if (framePending) return;
  framePending = requestAnimationFrame(() => {
    framePending = 0;
    renderCurrentFrame();
  });
}

timeInput.addEventListener('input', () => {
  stopPlayback();
  state.frameIndex = Number(timeInput.value);
  scheduleFrame();
});

/** Slider runs left-to-right as "more zoomed in", so invert it. */
function spanFromSlider(v: number): number {
  return 62 - v;
}

zoomInput.addEventListener('input', () => {
  state.verticalSpan = spanFromSlider(Number(zoomInput.value));
  scheduleFrame();
});
state.verticalSpan = spanFromSlider(Number(zoomInput.value));

window.addEventListener('resize', renderCurrentFrame);

// ---------------------------------------------------------------- playback

let rafId = 0;
let playStart = 0;
/** Wall-clock seconds for one run through the whole eclipse. */
const PLAY_SECONDS = 20;

function stopPlayback() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
  state.playing = false;
  playBtn.textContent = '▶ Play';
}

function startPlayback(onEnd?: () => void) {
  if (!state.frames.length) return;
  state.playing = true;
  playBtn.textContent = '❚❚ Pause';
  playStart = performance.now();

  const step = (now: number) => {
    const t = (now - playStart) / (PLAY_SECONDS * 1000);
    if (t >= 1) {
      state.frameIndex = state.frames.length - 1;
      timeInput.value = String(state.frameIndex);
      renderCurrentFrame();
      stopPlayback();
      onEnd?.();
      return;
    }
    state.frameIndex = Math.round(t * (state.frames.length - 1));
    timeInput.value = String(state.frameIndex);
    renderCurrentFrame();
    rafId = requestAnimationFrame(step);
  };

  state.frameIndex = 0;
  rafId = requestAnimationFrame(step);
}

playBtn.addEventListener('click', () => {
  if (state.playing) stopPlayback();
  else startPlayback();
});

// ---------------------------------------------------------------- video export

function pickMimeType(): string | null {
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? null;
}

recordBtn.addEventListener('click', () => {
  if (state.recording || !state.frames.length) return;

  const mimeType = pickMimeType();
  if (!mimeType || typeof skyCanvas.captureStream !== 'function') {
    setHint('Video export is not supported in this browser — try Chrome or Firefox.');
    return;
  }

  state.recording = true;
  recordBtn.textContent = 'Recording…';
  recordBtn.disabled = true;

  const stream = skyCanvas.captureStream(30);
  const chunks: BlobPart[] = [];
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });

  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = () => {
    const blob = new Blob(chunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eclipse-${event.date}.webm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);

    state.recording = false;
    recordBtn.textContent = 'Save video';
    recordBtn.disabled = false;
    setHint('Video saved.');
  };

  rec.start();
  startPlayback(() => {
    // Let the last frame land in the stream before closing the file.
    setTimeout(() => rec.stop(), 250);
  });
});

// ---------------------------------------------------------------- share

shareBtn.addEventListener('click', async () => {
  // Section links use the fragment too. Rebuild the pin before sharing.
  writeHash(state.lat, state.lng);
  const url = location.href;
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Will I see the eclipse?', url });
      return;
    }
    await navigator.clipboard.writeText(url);
    shareBtn.textContent = 'Copied';
    setTimeout(() => { shareBtn.textContent = 'Copy link'; }, 1800);
  } catch {
    setHint('Copy the address bar to share this spot.');
  }
});

// ---------------------------------------------------------------- address search

const searchForm = $<HTMLFormElement>('#search-form');
const searchInput = $<HTMLInputElement>('#place-search');
let lookup: AbortController | undefined;

function setHint(msg: string) {
  hintEl.textContent = msg;
}

const sort = document.querySelector<HTMLSelectElement>('#sort');
if (sort) {
  const body = $('#route tbody');
  const rows = Array.from(body.children) as HTMLTableRowElement[];
  sort.addEventListener('change', () => {
    const key = sort.value;
    const ordered = key === 'route' ? rows : [...rows].sort((a, b) =>
      Number(b.dataset[key]) - Number(a.dataset[key]));
    body.replaceChildren(...ordered);
  });
}

document.querySelectorAll<HTMLButtonElement>('[data-town]').forEach(button => {
  button.addEventListener('click', () => {
    searchInput.value = button.dataset.town!;
    searchForm.requestSubmit();
    // Not the search box: focusing it opens the keyboard over the answer on a phone.
    $('#spot').scrollIntoView();
    $('#report-title').focus({ preventScroll: true });
  });
});

searchInput.addEventListener('input', () => {
  lookup?.abort();
  locating = 0;
  setHint('');
  offer('', []);
});

/** What each button on offer does, in the order they stand. */
let offered: (() => void)[] = [];
const choicesEl = $('#search-choices');

/** Ask which place was meant, or offer a wider search. An empty list takes the buttons away. */
function offer(question: string, buttons: { text: string; go: () => void }[]) {
  offered = buttons.map(b => b.go);
  choicesEl.innerHTML = buttons.map((b, i) => `<button type="button" data-choice="${i}">${escapeText(b.text)}</button>`).join('');
  choicesEl.hidden = !buttons.length;
  if (question) setHint(question);
}

choicesEl.addEventListener('click', (e) => {
  const choice = (e.target as HTMLElement).dataset?.choice;
  if (choice !== undefined) offered[Number(choice)]?.();
});

function askWhich(q: string, hits: Hit[]) {
  const names = tellApart(hits);
  offer(`There is more than one “${q}”. Which one do you mean?`, hits.map((h, i) => ({
    text: names[i],
    go: () => goTo(h.lat, h.lng, h.label),
  })));
}

/**
 * Ask OpenStreetMap. One clear place is answered, several are offered, and none is said to be none.
 * `another` is for somebody who has just said that the obvious place isn't theirs.
 */
async function lookUp(q: string, another = false) {
  startOver();
  lookup = new AbortController();
  const { signal } = lookup;
  setHint('Looking that up…');
  let hits: (Hit & { weight: number })[];
  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({ format: 'json', q, limit: '8', addressdetails: '1' }).toString();
    const found: { lat?: string; lon?: string; display_name?: string; importance?: number; address?: { country_code?: string } }[] = await within(LIMITS_MS.address, async (cut) => {
      const res = await fetch(url, { signal: cut });
      if (!res.ok) throw new Error('Lookup failed');
      return res.json();
    }, signal);
    hits = found.map(h => ({ lat: parseFloat(h.lat ?? ''), lng: parseFloat(h.lon ?? ''), label: String(h.display_name ?? ''), country: h.address?.country_code ?? String(h.display_name ?? '').split(',').pop()!.trim(), weight: h.importance ?? 0 }))
      .filter(h => Math.abs(h.lat) <= 90 && Math.abs(h.lng) <= 180 && h.label);
  } catch {
    if (!signal.aborted) setHint('The address service didn’t answer, so we have no answer for that. Try again, or pick a town from our list.');
    return;
  }
  if (signal.aborted) return;
  if (!hits.length) {
    setHint('No match found, so there is no answer to show. Try a postcode or a nearby town.');
    return;
  }
  const { zoneAt } = await within(LIMITS_MS.clocks, () => import('./zones')).catch(() => ({ zoneAt: (lat: number, lng: number) => `${lat},${lng}` }));
  if (signal.aborted) return;
  const apart = withoutDoubles(hits, zoneAt);
  // A namesake far down the ranking is rarely what was meant, but it stays one tap away.
  const likely = another ? apart : apart.filter(h => h.weight >= hits[0].weight - 0.25);
  if (likely.length > 1) {
    askWhich(q, likely);
    return;
  }
  goTo(hits[0].lat, hits[0].lng, hits[0].label);
  if (apart.length > 1) offer(`This is ${shortName(hits[0].label)}.`, [{ text: `I meant another “${q}”`, go: () => { startOver(); askWhich(q, apart); } }]);
}

searchForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  startOver();
  const q = searchInput.value.trim();
  if (!q) {
    setHint('Type a town or a postcode first.');
    return;
  }
  const town = findPlace(q);
  if (!town) {
    await lookUp(q);
    return;
  }
  const others = namesakes[town.name];
  if (others) {
    offer(`There is more than one ${town.name}. Which one do you mean?`, [
      { text: townName(town), go: () => goTo(town.lat, town.lng, townName(town)) },
      ...others.map(o => ({ text: o.label, go: () => goTo(o.lat, o.lng, o.label) })),
      { text: `Another ${town.name}`, go: () => void lookUp(q, true) },
    ]);
    return;
  }
  goTo(town.lat, town.lng, townName(town));
  // Most people who type London mean this one. The rest get a way out.
  if (uk.includes(town)) offer(`This is ${townName(town)}.`, [{ text: `I meant another ${town.name}`, go: () => void lookUp(q, true) }]);
});

function goTo(lat: number, lng: number, label: string, near?: Near) {
  setHint('');
  map?.flyTo({ center: [lng, lat], zoom: 14 });
  void update(lat, lng, label, near);
}

// ---------------------------------------------------------------- geolocation

$<HTMLButtonElement>('#use-location').addEventListener('click', () => {
  if (!navigator.geolocation) {
    setHint('This browser cannot share your location.');
    return;
  }
  startOver();
  setHint('Finding you…');
  // The browser may take its time. By then somebody may have asked about another place.
  const asked = locating = generation;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (locating !== asked) return;
      clearSearchBox();
      goTo(pos.coords.latitude, pos.coords.longitude, 'your location');
    },
    () => {
      if (locating !== asked) return;
      setHint('We couldn’t get your location, so there is no answer to show. Type a town or postcode instead.');
    },
    { enableHighAccuracy: true, timeout: 10_000 },
  );
});

// ---------------------------------------------------------------- sun & shade map

const findBtn = $<HTMLButtonElement>('#find-best');
const legendEl = $('#shade-legend');
/**
 * Restored after every scan. Kept short deliberately: on a 390 px phone the
 * finder buttons are two 146 px columns, and a label that wraps to two lines
 * while "Scanning… 60%" fits on one makes the whole block jump height mid-scan.
 */
const FIND_LABEL = findBtn.textContent || 'Where can I see it?';

/**
 * Where the painted grid covers. The grid is a property of the landscape, not of
 * the pin, so tapping a green square to check it properly must not wipe it — but
 * jumping to another town must, or it would sit there describing somewhere else.
 */
let shadeBounds: [[number, number], [number, number]] | null = null;

function dropShadeGridIfElsewhere(lat: number, lng: number) {
  if (!shadeBounds) return;
  const [[west, south], [east, north]] = shadeBounds;
  if (lng >= west && lng <= east && lat >= south && lat <= north) return;

  shadeBounds = null;
  (map?.getSource('shade-grid') as GeoJSONSource | undefined)?.setData(emptyFC());
  legendEl.hidden = true;
}

/**
 * Commit a scan result: data, bounds and legend together, as one unit.
 *
 * The scan needs no map at all — it is terrain data and arithmetic — so on a slow
 * connection it can finish before the style does, and the paint has to be deferred.
 * Committing the bounds inside this function means a deferred paint cannot
 * resurrect a grid the user has already moved away from: if the bounds were
 * superseded while we waited, we abandon the whole thing rather than painting a
 * grid with no matching bounds (which would then be un-droppable).
 */
function paintShadeGrid(
  grid: Parameters<GeoJSONSource['setData']>[0],
  bounds: [[number, number], [number, number]],
) {
  const commit = () => {
    const src = map?.getSource('shade-grid') as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(grid);
    shadeBounds = bounds;
    legendEl.hidden = false;
  };

  if (!map) return;
  if (map.getSource('shade-grid')) {
    commit();
    return;
  }

  const generationAtQueue = generation;
  map.once('load', () => {
    // Abandon if the user has moved on while the style was still loading.
    if (generationAtQueue !== generation) return;
    commit();
  });
}

findBtn.addEventListener('click', async () => {
  if (!state.circ) {
    setHint(reportEl.innerHTML ? 'Still working out your view. Try again in a moment.' : 'Check a place first.');
    return;
  }

  if (state.circ.peakAt) {
    setHint(`The Sun is on the horizon at ${state.circ.peakAt}, so this check can't help. Look for an open view ` +
      `towards ${compassPoint(state.circ.peak.sun.azimuth)}.`);
    return;
  }

  // Watch the same counter `update` moves: if the user picks a new location
  // mid-scan, the rows stop and nothing is painted for the spot they left.
  const gen = generation;

  findBtn.disabled = true;
  findBtn.textContent = 'Loading terrain…';
  setHint('Checking a thousand spots around you for a clear view of the Sun…');

  try {
    const result = await scanVisibility(
      { lat: state.lat, lng: state.lng },
      state.circ.peak.sun.azimuth,
      state.circ.peak.sun.altitude,
      { cancelled: () => gen !== generation },
      (fraction) => {
        findBtn.textContent =
          fraction > 0 ? `Scanning… ${Math.round(fraction * 100)}%` : 'Loading terrain…';
      },
    );
    if (!result) return;

    if (!result.best) {
      setHint('We couldn’t check the hills around here: the height service didn’t answer. That is not a no. Try again in a minute.');
      return;
    }
    paintShadeGrid(result.grid, result.bounds);
    map?.fitBounds(result.bounds, { padding: 24, duration: 900 });

    // "All" and "nowhere" are for ground that was checked to the last square. Percentages here
    // are shares of the ground, not of the Sun, so none of them may read "100%".
    const whole = result.checkedFraction === 1;
    const share = (part: number) => `${Math.max(1, Math.min(99, Math.floor(part * 100)))}%`;
    const checked = `We could check only ${share(result.checkedFraction)} of the 8 km around you. `;
    const rest = ' We know nothing about the rest, so this is not a no. Try again in a minute.';
    if (result.best.clearance <= 0) {
      setHint(whole
        ? 'By our height map, nowhere within 4 km has the Sun clear of the hills at maximum. An open view towards ' +
          'the Sun would have to be further away or higher up. Check the exact spot before you count on it.'
        : checked + 'In that part the hills hide the Sun at maximum.' + rest);
    } else {
      const open = result.openFraction === 1 ? (whole ? 'All of the 8 km around you' : 'That part')
        : `${share(result.openFraction)} of ${whole ? 'the 8 km around you' : 'that part'}`;
      setHint(
        `${whole ? '' : checked}${open} has the Sun above the skyline at maximum — the best ` +
          `spot clears it by ${result.best.clearance.toFixed(1)}° at ${result.best.elevation.toFixed(0)} m. ` +
          'Tap a green square to check that spot properly.',
      );
    }
  } finally {
    findBtn.disabled = false;
    findBtn.textContent = FIND_LABEL;
    // A cancelled or failed scan must not leave the progress hint on screen.
    if (hintEl.textContent?.startsWith('Checking a thousand')) {
      setHint('Or scroll down and tap the map.');
    }
  }
});

// ---------------------------------------------------------------- live status

const statusEl = $('#status');
const statusHeadline = $('#status-headline');
const statusDetail = $('#status-detail');

startTicker(() => {
  if (!state.circ || !state.frames.length) {
    statusEl.hidden = true;
    return 5_000;
  }
  const s = statusAt(new Date(), state.circ, state.frames, state.zone);
  statusHeadline.textContent = s.headline;
  statusDetail.textContent = s.detail;
  statusEl.hidden = false;
  statusEl.dataset.phase = s.phase;
  return s.refreshMs;
});

// ---------------------------------------------------------------- near field

const nfPresets = $('#nf-presets');
const nfHeight = $<HTMLInputElement>('#nf-height');
const nfDistance = $<HTMLInputElement>('#nf-distance');
const nfHeightOut = $<HTMLOutputElement>('#nf-h-out');
const nfDistanceOut = $<HTMLOutputElement>('#nf-d-out');

/** Overlay the user's described screen on top of the measured skyline. */
function applyNearField(profile: HorizonProfile): HorizonProfile {
  return state.nearHeight > 0
    ? withNearField(profile, state.nearHeight, state.nearDistance)
    : profile;
}

function syncNearFieldUI() {
  nfHeight.value = String(state.nearHeight);
  nfDistance.value = String(state.nearDistance);
  nfHeightOut.value = state.nearHeight > 0 ? `${state.nearHeight} m` : 'none';
  nfDistanceOut.value = state.nearHeight > 0 ? `${state.nearDistance} m` : '—';

  for (const b of nfPresets.querySelectorAll('button')) {
    const h = Number((b as HTMLElement).dataset.h);
    const d = Number((b as HTMLElement).dataset.d);
    const active =
      state.nearAnswered && h === state.nearHeight && (h === 0 || d === state.nearDistance);
    b.classList.toggle('on', active);
  }
}

let repaintPending = 0;

/**
 * Recompute the verdict and repaint without re-fetching any data.
 *
 * Sliders fire `input` far faster than we can rebuild the report and redraw the
 * canvas, so the work is coalesced into a single animation frame. Without this
 * the queue backs up behind the drag and the control feels like it is fighting
 * your thumb.
 */
function reapplyNearField() {
  if (!state.baseProfile) return;
  state.profile = applyNearField(state.baseProfile);
  syncNearFieldUI();

  if (repaintPending) return;
  repaintPending = requestAnimationFrame(() => {
    repaintPending = 0;
    writeHash(state.lat, state.lng);
    renderReport();
    renderCurrentFrame();
  });
}

nfPresets.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn) return;
  state.nearHeight = Number(btn.dataset.h);
  if (state.nearHeight > 0) state.nearDistance = Number(btn.dataset.d);
  state.nearAnswered = true;
  reapplyNearField();
});

nfHeight.addEventListener('input', () => {
  state.nearHeight = Number(nfHeight.value);
  state.nearAnswered = true;
  reapplyNearField();
});

nfDistance.addEventListener('input', () => {
  state.nearDistance = Number(nfDistance.value);
  state.nearAnswered = true;
  reapplyNearField();
});

// ---------------------------------------------------------------- start
// Last, so every binding above is initialised before `update` runs.
followHash();
syncNearFieldUI();
