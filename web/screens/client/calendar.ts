import type { RideView } from '../../../core/api/lib.ts';
import { NAME } from '../../design/brand.tsx';
import { place } from '../../format.ts';

const stamp = (at: string | number) => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '');
const plain = (t: string) => t.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');

/** Fichier de calendrier standard, avec un rappel une heure avant. */
export const calendarFile = (r: RideView) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${NAME}//FR`,
    'BEGIN:VEVENT',
    `UID:${r.id}@robert`,
    `DTSTAMP:${stamp(r.createdAt)}`,
    `DTSTART:${stamp(r.pickupAt)}`,
    `DTEND:${stamp(Date.parse(r.pickupAt) + r.durationS * 1000)}`,
    `SUMMARY:${plain(`Course vers ${place(r.to.label)}`)}`,
    `LOCATION:${plain(r.from.label)}`,
    `DESCRIPTION:${plain([r.number, r.driver && `${r.driver.name}, ${r.driver.car}, ${r.driver.plate}`, r.driver?.phone].filter(Boolean).join('\n'))}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Départ dans une heure',
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
