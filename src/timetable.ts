import { circumstances, coverage, duration, formatTime, observerAt, onEdge, peakTime } from './eclipse.ts';
import { pathMap } from './pathmap.ts';
import { route, uk, type Place } from './places.ts';
import cloud from './cloud.json' with { type: 'json' };

type Samples = Record<string, { clear: number; years: number }>;

function row(p: Place, samples: Samples) {
  const c = circumstances(observerAt(p.lat, p.lng, 0));
  if (!c) throw new Error('No eclipse at ' + p.name);
  const name = `<button data-town="${p.name}">${p.name}</button>`;
  const peak = peakTime(c, p.zone);
  const sample = samples[p.name];
  const fraction = sample ? sample.clear / sample.years : -1;
  const clear = sample ? `${Math.round(100 * fraction)}%<small>${sample.clear} of ${sample.years}</small>` : '—';
  if (p.country === 'UK') {
    return `<tr><th scope="row">${name}</th>
      <td>${formatTime(c.partialBegin!.time, p.zone)}</td>
      <td>${peak}</td><td>${formatTime(c.partialEnd!.time, p.zone)}</td>
      <td>${Math.round(c.peakObscuration * 100)}%</td><td>${clear}</td></tr>`;
  }
  const view = onEdge(c) ? 'Edge <small>under a minute, if any</small>'
    : c.totalBegin ? `Total <small>${duration(c.totalSeconds)}</small>`
    : `Partial <small>${coverage(c.peakObscuration)}</small>`;
  const clock = c.totalBegin ? formatTime(c.totalBegin.time, p.zone, true) : peak;
  const advice = p.advice ? `<a class="advice" href="#travel">${p.advice}</a>` : '';
  return `<tr data-seconds="${c.totalSeconds}" data-clear="${fraction}">
    <th scope="row">${name}<small>${p.country}</small>${advice}</th>
    <td>${view}</td><td>${clock}</td><td>${Math.round(c.peak.sun.altitude)}°</td>
    <td>${clear}</td></tr>`;
}

export function timetable(html: string, samples: Samples = cloud) {
  const available = [...route, ...uk].every(p => samples[p.name]?.years === 30);
  return html.replace('<!-- map -->', () => pathMap())
    .replace('<!-- route -->', route.map(p => row(p, samples)).join('\n'))
    .replace('<!-- uk -->', uk.map(p => row(p, samples)).join('\n'))
    .replace('<!-- weather -->', available ? '' : 'Historical cloud figures are unavailable. ')
    .replace('value="clear" disabled', available ? 'value="clear"' : 'value="clear" disabled');
}
