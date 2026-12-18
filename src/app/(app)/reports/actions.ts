"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { canFillReports, canManageReports } from "@/lib/permissions";
import { departmentMeetings } from "@/lib/report-meetings";
import { fieldsSchema, parseAnswers, reportPeriod } from "@/lib/reports";
import { createUserClient } from "@/lib/supabase/server";

export type FormState = { ok: boolean; message: string } | null;
const fail = (message: string): FormState => ({ ok: false, message });

const newFormSchema = z.object({
  title: z.string().trim().min(1, "Titlul e obligatoriu").max(200, "Titlu prea lung"),
  description: z.string().trim().max(2000, "Descriere prea lungă"),
  fields: z.string().transform((s, ctx) => {
    try {
      return JSON.parse(s) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Câmpuri invalide" });
      return z.NEVER;
    }
  }),
});

export async function createReportForm(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireProfile();
  if (!me) return fail("Nu ești autentificat.");
  if (!canManageReports(me)) return fail("Doar consiliul director creează formulare.");
  const parsed = newFormSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const fields = fieldsSchema.safeParse(parsed.data.fields);
  if (!fields.success) return fail(fields.error.issues[0].message);

  const { error } = await createUserClient().from("report_forms").insert({
    title: parsed.data.title,
    description: parsed.data.description || null,
    fields: fields.data,
    created_by: me.clerkId,
  });
  if (error) return fail("Formularul nu a putut fi creat.");
  revalidatePath("/reports");
  return { ok: true, message: "Formular creat." };
}

export async function setReportFormOpen(formData: FormData) {
  const me = await requireProfile();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!me || !canManageReports(me) || !id.success) return;
  await createUserClient().from("report_forms").update({ is_open: formData.get("open") === "1" }).eq("id", id.data);
  revalidatePath("/reports", "layout");
}

// One report per department per month, editable all month: a mentor saves their department's
// report (created on the first save, updated after), copying in that month's department meetings.
// With a responseId it edits that report instead (CD, any month). RLS decides who may.
export async function saveReport(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireProfile();
  if (!me) return fail("Nu ești autentificat.");
  const db = createUserClient();
  const responseId = z.uuid().safeParse(formData.get("responseId"));
  const editing = responseId.success;
  if (!editing && (!canFillReports(me) || me.departmentId === null)) return fail("Doar mentorii completează rapoarte.");

  let formId = z.uuid().safeParse(formData.get("formId")).data;
  if (editing) {
    const { data: r } = await db.from("report_responses").select("form_id").eq("id", responseId.data).maybeSingle();
    formId = r?.form_id;
  }
  if (!formId) return fail("Formular invalid.");

  const { data: form } = await db.from("report_forms").select("fields, is_open").eq("id", formId).maybeSingle();
  if (!form || (!editing && !form.is_open)) return fail("Formularul nu mai e deschis.");
  const fields = fieldsSchema.safeParse(form.fields);
  if (!fields.success) return fail("Formularul are o problemă.");
  const result = parseAnswers(fields.data, (n) => formData.getAll(n).filter((v): v is string => typeof v === "string"));
  if (!result.ok) return fail(result.message);

  const now = new Date().toISOString();
  if (editing) {
    const { data } = await db.from("report_responses").update({ answers: result.answers, updated_at: now }).eq("id", responseId.data).select("id");
    if (!data?.length) return fail("Nu poți modifica acest raport.");
  } else {
    const period = reportPeriod();
    const meetings = await departmentMeetings(db, me.departmentId!, period);
    const { data: existing } = await db.from("report_responses").select("id").eq("form_id", formId).eq("department_id", me.departmentId!).eq("period", period).maybeSingle();
    const { error } = existing
      ? await db.from("report_responses").update({ answers: result.answers, meetings, updated_at: now }).eq("id", existing.id)
      : await db.from("report_responses").insert({ form_id: formId, submitted_by: me.clerkId, department_id: me.departmentId, period, answers: result.answers, meetings });
    if (error) return fail("Raportul nu a putut fi salvat.");
  }
  revalidatePath("/reports", "layout");
  return { ok: true, message: "Raport salvat. Îl poți modifica toată luna." };
}

export async function deleteReport(responseId: string): Promise<FormState> {
  const me = await requireProfile();
  if (!me || !z.uuid().safeParse(responseId).success) return fail("Cerere invalidă.");
  const { data } = await createUserClient().from("report_responses").delete().eq("id", responseId).select("id");
  if (!data?.length) return fail("Nu poți șterge acest raport.");
  revalidatePath("/reports", "layout");
  return { ok: true, message: "Șters." };
}
