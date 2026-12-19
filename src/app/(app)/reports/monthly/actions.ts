"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { dateInputValue } from "@/lib/dates";
import { parseDuration } from "@/lib/monthly-report";
import { canWriteDeptPlan } from "@/lib/permissions";
import { monthMeetings } from "@/lib/report-meetings";
import { createUserClient } from "@/lib/supabase/server";

export type FormState = { ok: boolean; message: string } | null;
const fail = (message: string): FormState => ({ ok: false, message });
const ok = (message = "Salvat."): FormState => ({ ok: true, message });
const refresh = () => {
  revalidatePath("/reports/monthly");
  revalidatePath("/objectives");
};

// RLS (can_edit_report, dr_*, rev_*) decides who may write; these checks only give readable errors.
const empty = (v: unknown) => (v === "" || v == null ? undefined : v);
const id = z.uuid();
const period = z.string().regex(/^\d{4}-\d{2}-01$/, "Lună invalidă");
const text = (max: number) => z.preprocess(empty, z.string().trim().max(max, "Text prea lung").optional());

type Db = ReturnType<typeof createUserClient>;

// The month's report row; a mentor or VP opens it with their first entry.
async function ensureReport(db: Db, clerkId: string, departmentId: number, per: string) {
  const { data: found } = await db.from("dept_reports").select("id").eq("department_id", departmentId).eq("period", per).maybeSingle();
  if (found) return found.id as string;
  const { data, error } = await db.from("dept_reports").insert({ department_id: departmentId, period: per, created_by: clerkId }).select("id").single();
  return error ? null : (data.id as string);
}

export async function saveGeneral(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireProfile();
  const p = z.object({ departmentId: z.coerce.number().int().positive(), period, numbers: text(5000), general: text(8000) }).safeParse(Object.fromEntries(formData));
  if (!me || !p.success) return fail(p.success ? "Nu ești autentificat." : p.error.issues[0].message);
  if (!canWriteDeptPlan(me, p.data.departmentId)) return fail("Partea generală o completează VP-ul departamentului.");
  const db = createUserClient();
  const reportId = await ensureReport(db, me.clerkId, p.data.departmentId, p.data.period);
  if (!reportId) return fail("Raportul nu a putut fi creat.");
  const { data } = await db
    .from("dept_reports")
    .update({ numbers: p.data.numbers ?? null, general: p.data.general ?? null, updated_at: new Date().toISOString() })
    .eq("id", reportId)
    .select("id");
  if (!data?.length) return fail("Nu poți modifica acest raport.");
  refresh();
  return ok();
}

const entrySchema = z.object({
  id: z.preprocess(empty, id.optional()),
  departmentId: z.coerce.number().int().positive(),
  period,
  memberId: z.preprocess(empty, z.string().max(100).optional()),
  section: z.enum(["A", "B", "C"]),
  otherDepartmentId: z.preprocess(empty, z.coerce.number().int().positive().optional()),
  entryDate: z.iso.date("Dată invalidă"),
  description: z.string().trim().min(1, "Descrierea e obligatorie").max(1000, "Descriere prea lungă"),
  duration: text(40),
  objectiveId: z.preprocess(empty, id.optional()),
});

export async function saveEntry(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireProfile();
  const p = entrySchema.safeParse(Object.fromEntries(formData));
  if (!me || !p.success) return fail(p.success ? "Nu ești autentificat." : p.error.issues[0].message);
  const d = p.data;
  if (!d.entryDate.startsWith(d.period.slice(0, 7))) return fail("Data trebuie să fie în luna raportului.");
  if (d.section === "C" && !d.otherDepartmentId) return fail("Alege departamentul pentru care ai lucrat.");
  if (d.section === "C" && d.otherDepartmentId === d.departmentId) return fail("Pentru propriul departament folosește secțiunea B.");
  let minutes: number | null = null;
  if (d.duration) {
    minutes = parseDuration(d.duration);
    if (minutes === null) return fail("Durată invalidă (ex. 1h 45 min, 30 min, 2h).");
  }
  // Only the VP (or above) writes for someone else; everyone else writes as themselves.
  const memberId = d.memberId && d.memberId !== me.clerkId ? (canWriteDeptPlan(me, d.departmentId) ? d.memberId : null) : me.clerkId;
  if (!memberId) return fail("Poți completa doar activitatea ta.");

  const db = createUserClient();
  const reportId = await ensureReport(db, me.clerkId, d.departmentId, d.period);
  if (!reportId) return fail("Nu poți completa raportul acestei luni.");
  const row = {
    section: d.section,
    other_department_id: d.section === "C" ? d.otherDepartmentId! : null,
    entry_date: d.entryDate,
    description: d.description,
    minutes,
    objective_id: d.objectiveId ?? null,
  };
  const { data, error } = d.id
    ? await db.from("report_entries").update(row).eq("id", d.id).select("id")
    : await db.from("report_entries").insert({ ...row, report_id: reportId, member_id: memberId }).select("id");
  if (error || !data?.length) return fail("Nu poți salva această activitate.");
  refresh();
  return ok();
}

export async function deleteEntry(entryId: string): Promise<FormState> {
  if (!id.safeParse(entryId).success) return fail("Cerere invalidă.");
  const { data } = await createUserClient().from("report_entries").delete().eq("id", entryId).select("id");
  if (!data?.length) return fail("Nu poți șterge această activitate.");
  refresh();
  return ok("Șters.");
}

// Turns the department meetings of the month that I attended into entries (linked to the meeting);
// the duration is filled in afterwards. Meetings I already have an entry for are skipped.
export async function importMeetings(departmentId: number, per: string): Promise<FormState> {
  const me = await requireProfile();
  if (!me || !period.safeParse(per).success) return fail("Cerere invalidă.");
  const db = createUserClient();
  const meetings = (await monthMeetings(db, departmentId, per)).filter((m) => m.attendees.includes(me.clerkId));
  if (meetings.length === 0) return fail("Nu ești trecut ca participant la nicio ședință din luna asta.");
  const reportId = await ensureReport(db, me.clerkId, departmentId, per);
  if (!reportId) return fail("Nu poți completa raportul acestei luni.");
  const { data: mine } = await db.from("report_entries").select("meeting_id").eq("report_id", reportId).eq("member_id", me.clerkId).not("meeting_id", "is", null);
  const have = new Set((mine ?? []).map((e) => e.meeting_id));
  const fresh = meetings.filter((m) => !have.has(m.id));
  if (fresh.length === 0) return ok("Toate ședințele tale sunt deja în raport.");
  const { error } = await db.from("report_entries").insert(
    fresh.map((m) => ({ report_id: reportId, member_id: me.clerkId, section: "B", entry_date: dateInputValue(m.held_at), description: `Ședință: ${m.title}`, meeting_id: m.id })),
  );
  if (error) return fail("Ședințele nu au putut fi importate.");
  refresh();
  return ok(`${fresh.length} ședințe adăugate; completează durata.`);
}

export async function saveEvent(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireProfile();
  const p = z
    .object({
      id: z.preprocess(empty, id.optional()),
      departmentId: z.coerce.number().int().positive(),
      period,
      title: z.string().trim().min(1, "Titlul e obligatoriu").max(200),
      description: text(3000),
      eventDate: z.preprocess(empty, z.iso.date("Dată invalidă").optional()),
      hours: z.preprocess(empty, z.coerce.number().min(0).max(999).optional()),
    })
    .safeParse(Object.fromEntries(formData));
  if (!me || !p.success) return fail(p.success ? "Nu ești autentificat." : p.error.issues[0].message);
  const d = p.data;
  if (!canWriteDeptPlan(me, d.departmentId)) return fail("Evenimentele neprevăzute le completează VP-ul departamentului.");
  const db = createUserClient();
  const reportId = await ensureReport(db, me.clerkId, d.departmentId, d.period);
  if (!reportId) return fail("Raportul nu a putut fi creat.");
  const row = { title: d.title, description: d.description ?? null, event_date: d.eventDate ?? null, hours: d.hours ?? null };
  const { data, error } = d.id
    ? await db.from("report_events").update(row).eq("id", d.id).select("id")
    : await db.from("report_events").insert({ ...row, report_id: reportId, created_by: me.clerkId }).select("id");
  if (error || !data?.length) return fail("Nu poți salva evenimentul.");
  refresh();
  return ok();
}

export async function deleteEvent(eventId: string): Promise<FormState> {
  if (!id.safeParse(eventId).success) return fail("Cerere invalidă.");
  const { data } = await createUserClient().from("report_events").delete().eq("id", eventId).select("id");
  if (!data?.length) return fail("Nu poți șterge evenimentul.");
  refresh();
  return ok("Șters.");
}
