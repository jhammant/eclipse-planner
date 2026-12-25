/** Calendar files: a reminder that needs no account, no email address and nothing from us afterwards. */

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

/** Lines may be 75 bytes long. Longer ones go on, one space in. */
function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const bytes = Buffer.byteLength(ch);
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

/** `made` is the day the file was built, so the same build always writes the same bytes. */
export function calendar(events: CalendarEvent[], made: string): string {
  // No METHOD line: that makes a file an invitation, which must then name an organiser.
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hammant Labs//Eclipse planner//EN', 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${made.replaceAll('-', '')}T000000Z`);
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
