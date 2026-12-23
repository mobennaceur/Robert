/** Dates : stockées en ISO UTC, raisonnées à l'heure de Paris. */
export const ZONE = 'Europe/Paris';
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const ms = (iso: string) => Date.parse(iso);
export const iso = (t: number) => new Date(t).toISOString();
export const addMin = (at: string, minutes: number) => iso(ms(at) + minutes * MIN);
export const minutesBetween = (from: string, to: string) => (ms(to) - ms(from)) / MIN;

const format = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export type Local = {
  date: string;
  month: string;
  year: number;
  hour: number;
  minute: number;
  weekday: number;
  minuteOfDay: number;
};

/** Décompose un instant à l'heure de Paris. Le lundi vaut 0. */
export function local(at: string): Local {
  const parts: Record<string, string> = {};
  for (const p of format.formatToParts(new Date(at))) parts[p.type] = p.value;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  return {
    date,
    month: date.slice(0, 7),
    year: Number(parts.year),
    hour,
    minute,
    weekday: (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7,
    minuteOfDay: hour * 60 + minute,
  };
}

/** Instant correspondant à une date et une heure de Paris. Deux passes suffisent aux changements d'heure. */
export function fromLocal(date: string, minuteOfDay: number): string {
  const wanted = Date.parse(`${date}T00:00:00Z`) + minuteOfDay * MIN;
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const seen = local(iso(guess));
    guess += wanted - (Date.parse(`${seen.date}T00:00:00Z`) + seen.minuteOfDay * MIN);
  }
  return iso(guess);
}

export function addMonths(at: string, months: number): string {
  const d = new Date(at);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
}

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** Nuit au sens tarifaire : de 22 h à 6 h, heure de Paris. */
export const isNight = (at: string) => {
  const { hour } = local(at);
  return hour >= 22 || hour < 6;
};

/** Heures de pointe, heures chargées ou circulation fluide, d'après le jour et l'heure de Paris. */
export function traffic(at: string): 'rush' | 'busy' | 'free' {
  const { weekday, minuteOfDay: m } = local(at);
  const between = (a: number, b: number) => m >= a * 60 && m < b * 60;
  if (weekday < 5)
    return between(7, 10) || between(16.5, 19.5) ? 'rush' : between(10, 16.5) || between(19.5, 21) ? 'busy' : 'free';
  return between(11, 20) ? 'busy' : 'free';
}

/** Prochaine fois où il sera la même heure que `like`, en laissant au moins `noticeMin` minutes devant soi. */
export function nextSameHour(now: string, like: string, noticeMin: number): string {
  const { minuteOfDay } = local(like);
  const today = local(now).date;
  const same = fromLocal(today, minuteOfDay);
  return ms(same) > ms(now) + noticeMin * 60_000 ? same : fromLocal(addDays(today, 1), minuteOfDay);
}
