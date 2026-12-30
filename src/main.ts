import type { MapLibreMap, Marker, GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import { track } from './analytics';
import { findPlace, places, uk, type Place } from './places';
import { namesakes } from './namesakes';
import './tool.css';
import { clearAnswer, showAnswer } from '@face/client.ts';
import { answerFrom, estimate, plainAnswer, rangeLength, slugOf, type Answer } from '../site/answer.ts';
import { spotCalendar } from '../site/calendar.ts';
import { travelTo, travelWarning } from '../site/facts.ts';
import { eyeRule } from '../site/eyes.ts';
import { escapeText, shortName } from '../site/live.ts';
import { searchHit, tellApart, withoutDoubles, type Hit, type SearchResult } from './hits';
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
  MAX_SKYLINE_ERROR_M,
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

const refineLocation = 'Type an address or move the pin.';

function accuracyNote(metres: number): string {
  if (metres <= MAX_SKYLINE_ERROR_M) return '';
  const distance = metres < 1000 ? `${Math.ceil(metres)}\u00a0m` : `${Math.ceil(metres / 100) / 10}\u00a0km`;
  return `We only know this spot to within about ${distance}. ${refineLocation}`;
}

interface State {
  zone: string;
  /** Another clock within about a kilometre, when the pin is beside such a border. */
  otherZone: string | undefined;
  /** From the coordinates, for travel advice. Unknown away from the path. */
  country: string | undefined;
  lat: number;
  lng: number;
  label: string;
  accuracyM: number;
  area: boolean;
  profile: HorizonProfile | null;
  circ: Circumstances | null;
  frames: Frame[];
  forecast: ForecastResult | undefined;
  /** Number checked, or why we can't yet give a verdict. */
  buildings: 'pending' | 'failed' | 'outline' | 'inside' | number;
  /** Has the user actually told us what is in front of them? */
  nearAnswered: boolean;
  verticalSpan: number;
  frameIndex: number;
  playing: boolean;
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
  accuracyM: 0,
  area: false,
  profile: null,
  circ: null,
  frames: [],
  forecast: undefined,
  buildings: 'pending',
  nearAnswered: false,
  verticalSpan: 26,
  frameIndex: 60,
  playing: false,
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

let displayed: Answer | null = null;

/** The face's own answer. It gets the same figures the report is written from. */
function tellFace(c: Circumstances | null) {
  if (!faceEl || event !== current) return;
  const name = escapeText(state.label ? shortName(state.label) : spotName());
  const town = townAt(state.lat, state.lng);
  displayed = c && answerFrom(c, state.zone, name, state.frames);
  showAnswer(faceEl, displayed, town,
    town ? { before: travelWarning(town.name), after: '' } : travelTo(state.country));
}

// ---------------------------------------------------------------- permalink

/**
 * The location lives in the URL hash, so any spot can be linked and shared, and
 * refresh/back behave the way people expect.
 */
interface Near { height: number; distance: number }
interface SpotOptions { near?: Near; area?: boolean; accuracyM?: number; onAnswer?: () => void }

/** A number written out in full. `Number('')` is 0, which would be a spot in the Atlantic. */
const plainNumber = (s: string | null) => (s !== null && /^-?\d{1,3}(\.\d+)?$/.test(s) ? Number(s) : NaN);

/** Null when the address holds no spot at all, such as `#safety`. A spot that can't be read is `broken`. */
function readHash(): { lat: number; lng: number; near: Near; accuracyM: number; area: boolean } | 'broken' | null {
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  const lat = plainNumber(h.get('lat'));
  const lng = plainNumber(h.get('lng'));
  if (!h.has('lat') && !h.has('lng')) return null;
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return 'broken';

  // Older links also carry a name (`at`). It is left unread: anybody can write one, and the
  // name of a spot comes from its coordinates.
  const accuracy = h.get('accuracy') ?? '';
  const nh = plainNumber(h.get('nh'));
  const nd = plainNumber(h.get('nd'));
  return {
    lat,
    lng,
    // Town pages and older town links carry just the centre coordinates.
    area: h.get('area') === '1' || (!!townAt(lat, lng) && h.get('exact') !== '1' && !(nh > 0) && !accuracy),
    accuracyM: /^\d{1,9}$/.test(accuracy) ? Number(accuracy) : 0,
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
  // Reloading a rough fix must not turn it into an exact pin.
  if (state.area) h.set('area', '1');
  else if (townAt(lat, lng)) h.set('exact', '1');
  if (!canCheckView() && state.accuracyM > 0) h.set('accuracy', String(Math.ceil(state.accuracyM)));
  // Leave out the label so a link never names somebody’s home.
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
  // Keep section links and unfinished searches, including words typed before this script loaded.
  if (!h && (location.hash || answeredQuery === undefined)) return;
  clearSearchBox();
  if (!h) {
    startOver();
    return;
  }
  if (h === 'broken') {
    startOver();
    setHint('That link is broken: it holds no spot we can read. Type a town or a postcode instead.');
    return;
  }
  goTo(h.lat, h.lng, '', h);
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
    syncMapTerrain();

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

const canCheckView = () => !state.area && state.accuracyM <= MAX_SKYLINE_ERROR_M;

// The map has its own height tiles, separate from the skyline calculation.
function syncMapTerrain() {
  if (!map?.getSource(TERRAIN_SOURCE)) return;
  const enabled = canCheckView();
  if (enabled !== Boolean(map.getTerrain())) {
    map.setTerrain(enabled ? { source: TERRAIN_SOURCE, exaggeration: 1.3 } : null);
  }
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
const finderHints = {
  idle: 'Check a place first.',
  working: 'Still working out your view. Try again in a moment.',
  none: 'There’s no eclipse to look for here. Try another town or move the pin on the map.',
  failed: 'We couldn’t check the local time. Check your connection and try again.',
};
let finderWhenEmpty: keyof typeof finderHints = 'idle';
/** The number of the request for the visitor's location that is still wanted, or 0. */
let locating = 0;
// The words that led to this pin, including an empty box for a map click or a link.
let answeredQuery: string | undefined;
const shareLabel = () => typeof navigator.share === 'function' ? 'Share' : 'Copy link';

/** Nothing on the page may still speak about the last spot once somebody asks about another. */
function forgetAnswer() {
  lookup?.abort();
  locating = 0;
  generation++;
  answeredQuery = undefined;
  shareBtn.textContent = shareLabel();
  displayed = null;
  if (repaintPending) {
    cancelAnimationFrame(repaintPending);
    repaintPending = 0;
  }
  // The sky panel is about to disappear. Keep the cancellation beside the new search.
  if (recording) hintEl.after(videoNotice);
  stopPlayback();
  state.circ = null;
  finderWhenEmpty = 'idle';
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
async function update(lat: number, lng: number, label = '', { near, area = false, accuracyM = 0, onAnswer }: SpotOptions = {}) {
  forgetAnswer();
  answeredQuery = searchInput.value;
  setHint(accuracyNote(accuracyM));
  finderWhenEmpty = 'working';
  state.accuracyM = accuracyM;
  state.area = area;
  syncMapTerrain();
  const gen = generation;
  const town = townAt(lat, lng);
  if (town) {
    ({ lat, lng } = town);
    label ||= townName(town);
  }
  if (area || near || lat !== state.lat || lng !== state.lng) {
    state.nearHeight = area ? 0 : near?.height ?? 0;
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
  $('.sky-panel').hidden = true;
  (map?.getSource('sightline') as GeoJSONSource | undefined)?.setData(emptyFC());
  writeHash(lat, lng);

  const rough = circumstances(observerAt(lat, lng, 0), event, accuracyM, area);
  if (!rough) {
    finderWhenEmpty = 'none';
    reportEl.innerHTML = whereamiHtml() + `<p>No solar eclipse is visible here on ${event.name}.</p>`;
    tellFace(null);
    onAnswer?.();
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
      finderWhenEmpty = 'failed';
      if (hintEl.textContent === finderHints.working) setHint(finderHints.failed);
      reportEl.innerHTML = whereamiHtml() + '<p>The local time could not be loaded. Check your connection and try again.</p>';
      onAnswer?.();
      return;
    }
  }
  const waiting = () => {
    reportEl.innerHTML = summary(rough) + '<p class="spinner">Checking the hills…</p>' + forecastHtml();
  };
  const precise = canCheckView();
  if (precise) {
    waiting();
    tellFace(rough);
    onAnswer?.();
  }

  // The forecast needs nothing but the spot, so it doesn't wait for the hills or fail with them.
  void fetchCloudForecast(lat, lng, event.date, rough).then((f) => {
    if (gen !== generation) return;
    state.forecast = f;
    if (state.circ) renderReport();
    else waiting();
  });

  let terrain: HorizonProfile | null = null;
  if (precise) {
    const azimuths = [rough.partialBegin, rough.peak, rough.partialEnd]
      .filter(Boolean)
      .map((f) => (f as Frame).sun.azimuth);
    forgetMissingTiles();
    terrain = await computeHorizon(lat, lng, {
      fromAzimuth: Math.floor(Math.min(...azimuths)) - 20,
      toAzimuth: Math.ceil(Math.max(...azimuths)) + 20,
      azimuthStep: 0.5,
    });
    if (gen !== generation) return;
  }

  // Redo the astronomy now that we know how high the ground actually is.
  const observer = observerAt(lat, lng, terrain?.groundElevation ?? 0);
  const circ = terrain ? circumstances(observer, event, accuracyM) ?? rough : rough;
  if (hintEl.textContent === finderHints.working) setHint(accuracyNote(accuracyM));
  $('.sky-panel').hidden = false;
  $('.nearfield').hidden = !terrain;

  state.baseProfile = terrain;
  state.profile = terrain && applyNearField(terrain);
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
  if (!precise) onAnswer?.();

  // Buildings refine the answer and don't block the first paint. Without the ground's own
  // height there is nothing to stand them on.
  if (!terrain || terrain.coverage < 0.95) return;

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

    // A geocoded house number or an indoor GPS fix can land inside a
    // footprint. Modelling the observer's own walls would wrap a 30-40° obstruction
    // right around them and report a confident, wrong "hidden".
    if (containingBuilding(lng, lat, buildings)) {
      state.buildings = 'inside';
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
    if (!bins) {
      state.buildings = 'outline';
      renderReport();
      return;
    }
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

function contactRow(label: string, frame: Frame | null, profile: HorizonProfile | null): string {
  if (!frame) return '';
  const cl = profile ? clearance(profile, frame.sun.azimuth, frame.sun.altitude) : 0;
  const unknown = !profile || state.buildings === 'inside' ||
    (cl + frame.sun.angularRadius > 0 && typeof state.buildings !== 'number');
  const time = state.circ?.minuteTimes && frame === state.circ.peak
    ? peakTime(state.circ, state.zone)
    : clock(frame.time, state.zone, !state.circ?.minuteTimes);
  return `
    <tr>
      <td>${label}</td>
      <td>${time}</td>
      <td>${frame.sun.altitude.toFixed(1)}°</td>
      <td>${frame.sun.azimuth.toFixed(0)}° ${compassPoint(frame.sun.azimuth)}</td>
      ${unknown ? '<td>Unknown</td>' :
        `<td class="${clearanceClass(cl)}">${cl > 0 ? '+' : ''}${cl.toFixed(1)}° ${clearanceWord(cl)}</td>`}
    </tr>`;
}

/**
 * Always say whose spot this is. Without it, someone in a Sheffield valley reads a
 * confident green verdict that is silently about a park in London.
 */
function whereamiHtml(): string {
  const where = state.label || `The spot at ${state.lat.toFixed(4)}, ${state.lng.toFixed(4)}`;
  const note = accuracyNote(state.accuracyM);
  return `<p class="whereami">${escapeText(where)}${note ? `<br>${note}` : ''}</p>`;
}

/** Say what we actually checked — never imply buildings were included when they weren't. */
function buildingsNote(): string {
  if (state.buildings === 'inside') return 'Pin is inside a building, so buildings were not applied.';
  if (state.buildings === 'outline') {
    return 'The pin is too close to a building to tell which side of the wall you’re on. Move the pin a little further outside.';
  }
  if (state.buildings === 'pending') {
    return `Still checking OpenStreetMap for buildings within ${BUILDING_RADIUS_M} m. The picture shows the hills so far.`;
  }
  if (state.buildings === 'failed') {
    return `Couldn't load building data. The picture leaves out mapped buildings.
      <button type="button" data-retry>Try again</button>`;
  }
  if (state.buildings === 0) return `No buildings mapped within ${BUILDING_RADIUS_M} m.`;
  const noun = state.buildings === 1 ? 'building' : 'buildings';
  return `Skyline includes ${state.buildings.toLocaleString()} OpenStreetMap ${noun} within
    ${BUILDING_RADIUS_M} m.`;
}

function zoneName(zone: string, at: Date) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: clockZone(zone, at), timeZoneName: 'short',
  }).formatToParts(at).find(part => part.type === 'timeZoneName')?.value;
}

function summary(c: Circumstances) {
  const main = c.edge || c.minuteTimes || !c.totalBegin ? c.peak.time : c.totalBegin.time;
  const roughLocation = state.accuracyM > MAX_SKYLINE_ERROR_M || (state.area && state.accuracyM > 0);
  const edge = roughLocation
    ? 'This spot is too close to the edge of the path to tell whether you’ll see totality.'
    : 'On the edge of the path: you may miss totality.';
  const view = c.edge
    ? `${edge} Most covered at about ${peakTime(c, state.zone)}`
    : c.totalRange
    ? `Total for ${rangeLength(c.totalRange)}. Mid-eclipse at about ${peakTime(c, state.zone)}`
    : c.totalBegin && c.minuteTimes
    ? `Total at the centre. Mid-eclipse at about ${peakTime(c, state.zone)}`
    : c.totalBegin
    ? `Total for about ${duration(c.totalSeconds)} from about ${clock(c.totalBegin.time, state.zone, true)}`
    : `Partial: ${coverage(c.peakObscuration)} covered at about ${c.peakAt ? `${c.peakAt}, ` : ''}${peakTime(c, state.zone)}`;
  return `${whereamiHtml()}<strong>${view} ${zoneName(state.zone, main)}</strong>
    ${c.edge && !roughLocation ? '<p>This spot is outside NASA’s limits for totality or within 3 km of them. Further into the path is surer.</p>' : ''}
    ${state.otherZone ? `<p>Clocks change at a border about a kilometre from here. On the other side this is
      ${clock(main, state.otherZone)} ${zoneName(state.otherZone, main)}. Check which side you’ll be on.</p>` : ''}
    ${eyeRule(Boolean(c.totalBegin) && !c.edge)}
    <p class="estimate">${estimate({ ...c, cut: c.peakAt, dark: Boolean(c.totalBegin) && !c.edge })} <a href="#safety">More on watching safely</a></p>`;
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

function timings(circ: Circumstances, profile: HorizonProfile | null) {
  return `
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
    </table>`;
}

function renderReport() {
  const { circ, profile, buildings } = state;
  if (!circ) return;

  if (state.area && !state.accuracyM) {
    reportEl.innerHTML = summary(circ) +
      '<p class="unchecked">Times are for the centre. Move the pin to check your view.</p>' +
      '<p><button type="button" data-exact>Check your exact spot</button></p>' +
      timings(circ, null) + forecastHtml();
    return;
  }

  if (!profile) {
    reportEl.innerHTML = summary(circ) +
      '<p class="unchecked"><strong>We couldn’t check the hills or buildings.</strong> We need a more precise spot. The picture assumes an open view.</p>' + forecastHtml();
    return;
  }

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
  const buildingsKnown = typeof buildings === 'number';
  // At sunrise or sunset the centre can be below a flat horizon while the upper rim is up.
  // Without buildings we can rule out a view only if the whole disc is hidden.
  const visible = state.frames.map(
    (f) => clearance(profile, f.sun.azimuth, f.sun.altitude) + (buildingsKnown ? 0 : f.sun.angularRadius) > 0,
  );
  const firstVis = visible.indexOf(true);
  const lastVis = visible.lastIndexOf(true);
  const bestVis = firstVis < 0
    ? 0
    : Math.max(...state.frames.filter((_, i) => visible[i]).map((f) => f.obscuration));
  const minutesBetween = (a: Date, b: Date) => Math.round(Math.abs(+b - +a) / 60000);

  if (state.buildings === 'inside') {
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
  } else if (!buildingsKnown) {
    const hidden = peakClear + circ.peak.sun.angularRadius <= 0;
    tone = 'warn';
    headline = hidden ? 'Hidden at maximum' : 'View not confirmed';
    detail = hidden
      ? `The Sun is behind ${blockerWord} at maximum. We can’t tell how much you’ll see at other times.`
      : 'A building could still hide the Sun.';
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
    headline = 'Line of sight: Clear at maximum';
    detail = `Nothing in the way: no hill or building hides the Sun at maximum. Clouds are another matter. The Sun sits ${peakClear.toFixed(0)}° above the skyline.
      We checked ${buildings > 0 ? 'the hills and mapped buildings' : 'the hills'}.`;

    // The Sun can still disappear before the end.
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
  if (buildingsKnown && (tone === 'good' || tone === 'warn') && !state.nearAnswered) {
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

    ${timings(circ, profile)}
    <p class="note">${state.nearHeight > 0
      ? `We included your ${state.nearHeight} m screen at ${state.nearDistance} m. `
      : ''}${buildingsNote()}</p>

    ${forecastHtml()}
  `;
}

// Delegate so the buttons survive re-renders.
reportEl.addEventListener('click', (e) => {
  const button = (e.target as HTMLElement).dataset;
  if (button.exact !== undefined) {
    setHint(refineLocation);
    const target = map?.getCanvas() ?? searchInput;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  } else if (button.retry !== undefined) {
    void update(state.lat, state.lng, state.label, { accuracyM: state.accuracyM });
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
    (cl + frame.sun.angularRadius <= 0 ? ', hidden' : '');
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

let recording: { cancel(): void; finish(): void } | undefined;

function stopPlayback(complete = false) {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
  state.playing = false;
  playBtn.textContent = '▶ Play';
  if (complete) recording?.finish();
  else recording?.cancel();
}

function startPlayback() {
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
      stopPlayback(true);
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
  const wasPlaying = state.playing;
  stopPlayback();
  if (!wasPlaying) startPlayback();
});

// ---------------------------------------------------------------- video export

const videoNotice = document.createElement('p');
videoNotice.className = 'hint';
videoNotice.setAttribute('role', 'status');

function pickMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? null;
}

recordBtn.addEventListener('click', () => {
  if (recording || !state.frames.length) return;

  const mimeType = pickMimeType();
  if (!mimeType || typeof skyCanvas.captureStream !== 'function') {
    setHint('Video export is not supported in this browser — try Chrome or Firefox.');
    return;
  }

  stopPlayback();
  videoNotice.hidden = true;
  skyCanvas.before(videoNotice);
  const chunks: Blob[] = [];
  let stream: MediaStream | undefined;
  let rec: MediaRecorder;
  let closing: ReturnType<typeof setTimeout> | undefined;
  let complete = false;

  function release() {
    recording = undefined;
    clearTimeout(closing);
    videoNotice.hidden = false;
    recordBtn.textContent = 'Save video';
    recordBtn.disabled = false;
    stream?.getTracks().forEach(track => track.stop());
  }

  function cancel() {
    release();
    if (rec?.state === 'recording') rec.stop();
    videoNotice.textContent = 'Recording stopped. The video was not saved.';
  }

  function finish() {
    // Let the last frame land before closing. A new playback mustn't get into the file.
    closing = setTimeout(() => {
      if (rec.state === 'inactive') return stopPlayback();
      complete = true;
      rec.stop();
    }, 250);
  }

  const session = { cancel, finish };
  recording = session;
  try {
    stream = skyCanvas.captureStream(30);
    rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onerror = () => {
      if (recording === session) stopPlayback();
    };
    rec.onstop = () => {
      // A cancelled recorder can still deliver data and a stop event after the next run starts.
      if (recording !== session) return;
      if (!complete || !chunks.length) return stopPlayback();
      release();
      const type = chunks[0].type || rec.mimeType || mimeType;
      const extension = type.startsWith('video/mp4') ? 'mp4' : 'webm';
      download(new Blob(chunks, { type }), extension);
      videoNotice.textContent = 'Video saved.';
    };
    rec.start();
  } catch {
    cancel();
    return;
  }
  recordBtn.textContent = 'Recording…';
  recordBtn.disabled = true;
  startPlayback();
});

// ---------------------------------------------------------------- share

function download(blob: Blob, extension: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `eclipse-${event.date}.${extension}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Only use the town page if it shows the same precision. Keep any radius and obstacles. */
function spotLink(town: Place | undefined) {
  if (town && displayed && state.area && !displayed.minuteTimes) {
    return new URL(`places/${slugOf(town.name)}.html`, location.href).href;
  }
  // A section link may have replaced the pin.
  writeHash(state.lat, state.lng);
  const url = new URL(location.href);
  url.search = '';
  return url.href;
}

/** Keep the search terms out of both the message and the calendar file. */
function shareDetails() {
  const town = townAt(state.lat, state.lng);
  const name = town ? townName(town) : spotName();
  return { name, town, url: spotLink(town), answer: displayed && { ...displayed, name } };
}

function saveDay() {
  const { answer, town, url } = shareDetails();
  if (!answer) return;
  const pin = town ? slugOf(town.name) : `${state.lat.toFixed(5)}-${state.lng.toFixed(5)}`;
  const file = spotCalendar(answer, pin, url, town?.country ?? state.country);
  download(new Blob([file], { type: 'text/calendar;charset=utf-8' }), 'ics');
}

shareBtn.addEventListener('click', async () => {
  const { name, answer, url } = shareDetails();
  try {
    if (navigator.share) {
      const eclipse = `Solar eclipse on ${event.name}`;
      const title = `${eclipse} — ${name}`;
      const text = answer ? `${eclipse}. ${plainAnswer(answer)}`
        : finderWhenEmpty === 'none' ? `No eclipse at ${name} on ${event.name}.` : title;
      await navigator.share({ title, text, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    shareBtn.textContent = 'Copied';
    setTimeout(() => { shareBtn.textContent = shareLabel(); }, 1800);
  } catch {
    setHint('Copy the address bar to share this spot.');
  }
});

faceEl?.addEventListener('click', e => {
  if ((e.target as HTMLElement).dataset.calendar !== undefined) saveDay();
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
    return search();
  });
});

function showSearchResult(target: HTMLElement) {
  // Dismiss the keyboard on a phone, but keep the box ready to correct a miss.
  target.focus({ preventScroll: true });
  const finder = $('#spot');
  const answer = target === $('#report-title') && document.querySelector('#face-answer [data-answer], #report strong');
  // Keep the search options in view unless that would push the answer off the screen.
  const bottom = finder.getBoundingClientRect().top + window.innerHeight;
  if (choicesEl.contains(target) && choicesEl.getBoundingClientRect().bottom > bottom) {
    hintEl.scrollIntoView();
  } else if (answer && answer.getBoundingClientRect().bottom > bottom) {
    answer.scrollIntoView({ block: 'center' });
  } else {
    finder.scrollIntoView();
  }
}

// Opening the report above the timetable can change scrollY during a click.
// Count scrolls between turns instead, so a slow reply leaves the reader where they are.
let searchRevision = 0;
window.addEventListener('scroll', () => { searchRevision++; });

function focusWhenReady() {
  const revision = searchRevision;
  return (target = $('#report-title')) => {
    const requested = generation;
    // Let any “I meant another…” button take its place above the answer first.
    queueMicrotask(() => {
      if (requested !== generation || revision !== searchRevision) return;
      showSearchResult(target);
    });
  };
}

function choosePlace(hit: Hit, onAnswer = focusWhenReady()) {
  const { lat, lng, label, accuracyM, area } = hit;
  goTo(lat, lng, label, { area, accuracyM, onAnswer });
}

searchInput.addEventListener('input', () => {
  searchRevision++;
  if (!recording) videoNotice.remove();
  if (answeredQuery !== undefined) {
    if (searchInput.value !== answeredQuery) startOver();
    return;
  }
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

function askWhich(q: string, hits: Hit[], focus = showSearchResult) {
  const names = tellApart(hits);
  offer(`There is more than one “${q}”. Which one do you mean?`, hits.map((h, i) => ({
    text: names[i],
    go: () => choosePlace(h),
  })));
  focus($('#search-choices button'));
}

/**
 * Ask OpenStreetMap. One clear place is answered, several are offered, and none is said to be none.
 * `another` is for somebody who has just said that the obvious place isn't theirs.
 */
async function lookUp(q: string, another = false) {
  startOver();
  const focus = focusWhenReady();
  lookup = new AbortController();
  const { signal } = lookup;
  setHint('Looking that up…');
  let hits: Hit[];
  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({ format: 'json', q, limit: '8', addressdetails: '1' }).toString();
    const found: SearchResult[] = await within(LIMITS_MS.address, async (cut) => {
      const res = await fetch(url, { signal: cut });
      if (!res.ok) throw new Error('Lookup failed');
      return res.json();
    }, signal);
    hits = found.map(searchHit)
      .filter(h => Math.abs(h.lat) <= 90 && Math.abs(h.lng) <= 180 && h.label);
  } catch {
    if (signal.aborted) return;
    setHint('The address service didn’t answer, so we have no answer for that. Try again, or pick a town from our list.');
    focus(searchInput);
    return;
  }
  if (signal.aborted) return;
  if (!hits.length) {
    setHint('No match found, so there is no answer to show. Try a postcode or a nearby town.');
    focus(searchInput);
    return;
  }
  const { zoneAt } = await within(LIMITS_MS.clocks, () => import('./zones')).catch(() => ({ zoneAt: (lat: number, lng: number) => `${lat},${lng}` }));
  if (signal.aborted) return;
  const apart = withoutDoubles(hits, zoneAt);
  // A namesake far down the ranking is rarely what was meant, but it stays one tap away.
  const likely = another ? apart : apart.filter(h => h.weight >= hits[0].weight - 0.25);
  if (likely.length > 1) {
    askWhich(q, likely, focus);
    return;
  }
  choosePlace(hits[0], focus);
  if (apart.length > 1) offer(`This is ${shortName(hits[0].label)}.`, [{ text: `I meant another “${q}”`, go: () => { startOver(); askWhich(q, apart); } }]);
}

searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  return search();
});

async function search() {
  startOver();
  const q = searchInput.value.trim();
  if (!q) {
    setHint('Type a town or a postcode first.');
    searchInput.focus();
    return;
  }
  const town = findPlace(q);
  if (!town) {
    await lookUp(q);
    return;
  }
  const chooseTown = () => goTo(town.lat, town.lng, townName(town), { area: true, onAnswer: focusWhenReady() });
  const others = namesakes[town.name];
  if (others) {
    offer(`There is more than one ${town.name}. Which one do you mean?`, [
      { text: townName(town), go: chooseTown },
      ...others.map(o => ({ text: o.label, go: () => goTo(o.lat, o.lng, o.label, { area: true, onAnswer: focusWhenReady() }) })),
      { text: `Another ${town.name}`, go: () => void lookUp(q, true) },
    ]);
    showSearchResult($('#search-choices button'));
    return;
  }
  chooseTown();
  // Most people who type London mean this one. The rest get a way out.
  if (uk.includes(town)) offer(`This is ${townName(town)}.`, [{ text: `I meant another ${town.name}`, go: () => void lookUp(q, true) }]);
}

function goTo(lat: number, lng: number, label: string, options?: SpotOptions) {
  map?.flyTo({ center: [lng, lat], zoom: 14 });
  void update(lat, lng, label, options);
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
      goTo(pos.coords.latitude, pos.coords.longitude, 'your location', { accuracyM: pos.coords.accuracy });
    },
    () => {
      if (locating !== asked) return;
      locating = 0;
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
    setHint(finderHints[locating ? 'working' : finderWhenEmpty]);
    return;
  }
  if (!canCheckView()) {
    setHint(`We need a more precise spot to check the hills. ${refineLocation}`);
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
