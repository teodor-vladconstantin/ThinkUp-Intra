import { nextPeriod, reportPeriod } from "@/lib/reports";

// Pure helpers for the monthly objectives + department report (no database here).

export const SECTIONS = {
  A: "Feedback / verificare / supervizare",
  B: "Task-uri pentru departament",
  C: "Task-uri pentru alte departamente",
} as const;
export type Section = keyof typeof SECTIONS;

export function prevPeriod(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`;
}

export { nextPeriod };

// ?period=2026-10 -> "2026-10-01"; anything else -> the current month.
export function periodParam(raw: unknown): string {
  return typeof raw === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? `${raw}-01` : reportPeriod();
}

export const periodQuery = (period: string) => period.slice(0, 7);

export const monthLabel = (period: string) =>
  new Date(`${period}T12:00:00Z`).toLocaleDateString("ro-RO", { month: "long", year: "numeric", timeZone: "UTC" });

// "1h 45 min", "30 min", "2h", "1:45", "90" (plain number = minutes) -> minutes; null if not a duration.
export function parseDuration(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  let m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (m) return +m[1] * 60 + +m[2];
  m = /^(?:(\d+(?:[.,]\d+)?)\s*(?:h|ore|ora|oră))?\s*(?:(\d+)\s*(?:min|m|minute)?)?$/.exec(s);
  if (!m || (m[1] === undefined && m[2] === undefined)) return null;
  const hours = m[1] ? Number(m[1].replace(",", ".")) : 0;
  return Math.round(hours * 60 + (m[2] ? +m[2] : 0));
}

// 945 -> "15h 45 min", 120 -> "2h", 30 -> "30 min".
export function formatMinutes(total: number | null | undefined): string {
  if (!total) return "0 min";
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [h ? `${h}h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}

// The PDF splits every list in "1-15" and "16-30/31".
export const halfOfMonth = (date: string): 1 | 2 => (Number(date.slice(8, 10)) <= 15 ? 1 : 2);

export type Entry = {
  id: string;
  member_id: string;
  section: Section;
  entry_date: string;
  minutes: number | null;
  objective_id: string | null;
  meeting_id: string | null;
};

export function totalsBy<T extends string>(entries: Entry[], key: (e: Entry) => T): Map<T, number> {
  const out = new Map<T, number>();
  for (const e of entries) out.set(key(e), (out.get(key(e)) ?? 0) + (e.minutes ?? 0));
  return out;
}

export type MeetingRef = { id: string; decisionCount: number; hasMinutes: boolean };

// "Are the meetings and decisions of the month in the report?" A meeting counts as linked when at
// least one entry of the report points at it.
export function meetingCoverage(meetings: MeetingRef[], entries: Pick<Entry, "meeting_id">[]) {
  const linked = new Set(entries.map((e) => e.meeting_id).filter(Boolean));
  return {
    linked: meetings.filter((m) => linked.has(m.id)),
    unlinked: meetings.filter((m) => !linked.has(m.id)),
    noMinutes: meetings.filter((m) => !m.hasMinutes),
    noDecisions: meetings.filter((m) => m.decisionCount === 0),
  };
}

// Actions without an objective, and objectives nobody worked on (extensions excluded: they are optional work).
export function objectiveCoverage(objectives: { id: string; kind: string }[], entries: Pick<Entry, "objective_id">[]) {
  const used = new Set(entries.map((e) => e.objective_id).filter(Boolean));
  return {
    unlinkedEntries: entries.filter((e) => !e.objective_id).length,
    idle: objectives.filter((o) => o.kind === "objective" && !used.has(o.id)),
  };
}
