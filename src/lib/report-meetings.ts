import "server-only";
import { nextPeriod, type MeetingSnapshot } from "@/lib/reports";
import type { createUserClient } from "@/lib/supabase/server";

// The department's meetings (with minutes and decisions) held in the report's month.
// RLS lets a department member read their own department's meetings.
export async function departmentMeetings(db: ReturnType<typeof createUserClient>, departmentId: number, period: string): Promise<MeetingSnapshot[]> {
  // ponytail: month edges at +02:00 (winter time); a meeting within an hour of midnight at DST can land in the neighbour month.
  const { data } = await db
    .from("meetings")
    .select("title, held_at, minutes, decisions(text)")
    .eq("kind", "department")
    .eq("department_id", departmentId)
    .gte("held_at", `${period}T00:00:00+02:00`)
    .lt("held_at", `${nextPeriod(period)}T00:00:00+02:00`)
    .order("held_at");
  return ((data ?? []) as unknown as { title: string; held_at: string; minutes: string | null; decisions: { text: string }[] }[]).map((m) => ({
    title: m.title,
    held_at: m.held_at,
    minutes: m.minutes,
    decisions: m.decisions.map((d) => d.text),
  }));
}

export type MonthMeeting = { id: string; title: string; held_at: string; minutes: string | null; attendees: string[]; decisions: { id: string; text: string }[] };

// Same month window as departmentMeetings(), but live and with ids: the monthly report links to the
// meetings (and shows their decisions) instead of copying them.
export async function monthMeetings(db: ReturnType<typeof createUserClient>, departmentId: number, period: string): Promise<MonthMeeting[]> {
  const { data } = await db
    .from("meetings")
    .select("id, title, held_at, minutes, attendees, decisions(id, text)")
    .eq("kind", "department")
    .eq("department_id", departmentId)
    .gte("held_at", `${period}T00:00:00+02:00`)
    .lt("held_at", `${nextPeriod(period)}T00:00:00+02:00`)
    .order("held_at");
  return (data ?? []) as unknown as MonthMeeting[];
}
