/** Calendar files: a reminder that needs no account, no email address and nothing from us afterwards. */

import { estimate, plainAnswer, type Answer } from './answer.ts';
import { eyeWords, NASA_SAFETY } from './eyes.ts';
import { advice } from './facts.ts';

export interface CalendarEvent {
  /** Stable for ever, so opening the file twice doesn't make two entries. */
  uid: string;
  summary: string;
  description: string;
  /** A moment, or a whole day as 2027-02-02. */
  start: Date | string;
  end?: Date;
  location?: string;
  url?: string;
  /** Minutes before the start at which the calendar speaks up. */
  alarms?: number[];
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const text = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

const utf8 = new TextEncoder();

/** Lines may be 75 bytes long. Longer ones go on, one space in. */
function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const bytes = utf8.encode(ch).length;
    if (size + bytes > (out.length ? 74 : 75)) {
      out.push(part);
      part = '';
      size = 0;
    }
    part += ch;
    size += bytes;
  }
  out.push(part);
  return out.join('\r\n ');
}

function nextDay(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replaceAll('-', '');
}

/** Stamp the day the words last changed, even when the file is downloaded later. */
export function calendar(events: CalendarEvent[], changed = '2026-12-30'): string {
  // No METHOD line: that makes a file an invitation, which must then name an organiser.
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hammant Labs//Eclipse planner//EN', 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${changed.replaceAll('-', '')}T000000Z`);
    if (typeof e.start === 'string') {
      lines.push(`DTSTART;VALUE=DATE:${e.start.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${nextDay(e.start)}`, 'TRANSP:TRANSPARENT');
    } else {
      lines.push(`DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end ?? e.start)}`);
    }
    lines.push(`SUMMARY:${text(e.summary)}`, `DESCRIPTION:${text(e.description)}`);
    if (e.location) lines.push(`LOCATION:${text(e.location)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    for (const minutes of e.alarms ?? []) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(e.summary)}`, `TRIGGER:-PT${minutes}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Both downloads for a town have the same event UID, so either may replace the other. */
export function calendarAdvice(country: string | undefined): string {
  const page = country && advice(country);
  return page ? `Before you travel, check the Foreign Office’s advice for ${country}: ${page.url}` : '';
}

/** Calendar alerts repeat the title. Keep the full answer in the notes. */
export function daySummary(a: Answer): string {
  const peak = `about ${a.maxClock} ${a.zoneName}`;
  if (a.townCentre) {
    if (a.dark) return `Total eclipse in ${a.townCentre}: about ${a.length} from about ${a.second!.clock} ${a.zoneName}`;
    if (a.kind === 'edge') return `Eclipse in ${a.townCentre}: on the edge of the path, most covered at ${peak}`;
    return `Partial eclipse in ${a.townCentre}: ${a.covered} covered at ${peak}`;
  }
  if (a.dark) return `Total eclipse, 2 August 2027, from about ${a.second!.clock} ${a.zoneName}`;
  if (a.kind === 'edge') return 'Eclipse, 2 August 2027: you may miss totality';
  return `Partial eclipse, 2 August 2027: ${a.covered} covered at ${peak}`;
}

/** Keep the instants in UTC for the calendar and the local clocks alongside them for the traveller. */
export function spotCalendar(a: Answer, pin: string, url: string, country: string | undefined): string {
  const contactTime = (time: Date) => a.minuteTimes ? new Date(Math.floor(+time / 60000) * 60000) : time;
  const lines = [
    plainAnswer(a),
    eyeWords(a.dark),
    `Glasses marked ISO 12312-2. NASA on watching safely: ${NASA_SAFETY}`,
    estimate(a),
    `Local time (${a.zoneName}): ${a.first!.clock} to ${a.last!.clock}.`,
    `Most covered at about ${a.maxClock} ${a.zoneName}.`,
    a.second && a.third && !a.totalRange ? `Totality: about ${a.second.clock} to ${a.third.clock} ${a.zoneName}.` : '',
    calendarAdvice(country),
    url,
  ];
  return calendar([{
    uid: `eclipse-2027-${pin}@eclipse.hammantlabs.com`,
    summary: daySummary(a), description: lines.filter(Boolean).join('\n'),
    start: contactTime(a.first!.utc), end: contactTime(a.last!.utc), location: a.name, url, alarms: [24 * 60, 60],
  }], a.townCentre ? undefined : '2026-12-31');
}
