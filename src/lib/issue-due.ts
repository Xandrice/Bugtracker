export type DueTone = "overdue" | "today" | "normal";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Today as a UTC calendar day. Due dates are stored as midnight UTC. */
export const utcToday = () => new Date().toISOString().slice(0, 10);

/**
 * Short due label for cards and rows: Yesterday, Today, a weekday within the
 * next week, otherwise a date. `day` and `today` are YYYY-MM-DD, so the server
 * and the browser always agree whatever their time zones.
 */
export function describeDue(day: string | null, today: string, done = false): { label: string; tone: DueTone } | null {
  if (!day) return null;
  const date = new Date(`${day}T00:00:00.000Z`);
  const days = Math.round((date.getTime() - Date.parse(`${today}T00:00:00.000Z`)) / DAY_MS);
  const format = (options: Intl.DateTimeFormatOptions) => date.toLocaleDateString("en-US", { timeZone: "UTC", ...options });
  const label =
    days === 0 ? "Today"
    : days === -1 ? "Yesterday"
    : days === 1 ? "Tomorrow"
    : days > 1 && days < 7 ? format({ weekday: "short" })
    : format({ month: "short", day: "numeric", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
  return { label, tone: done || days > 0 ? "normal" : days === 0 ? "today" : "overdue" };
}
