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
