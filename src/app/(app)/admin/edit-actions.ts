"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { deadlineFromDate } from "@/lib/dates";
import { isDriveUrl, VISIBILITIES } from "@/lib/documents";
import { createUserClient } from "@/lib/supabase/server";

export type FormState = { ok: boolean; message: string } | null;
const fail = (message: string): FormState => ({ ok: false, message });
const id = z.uuid();
const empty = (v: unknown) => (v === "" || v == null ? undefined : v);
const refresh = () => revalidatePath("/", "layout");

// The superadmin edits and deletes everything from the intranet itself. Every write still goes through
// the user client: the *_delete / *_update policies (is_superadmin(), or the author) have the last word.

async function hardDelete(table: "tasks" | "meetings" | "decisions" | "announcements" | "documents", rowId: string): Promise<FormState> {
  const me = await requireProfile();
  if (!me?.isSuperadmin) return fail("Doar superadminul șterge definitiv.");
  if (!id.safeParse(rowId).success) return fail("Cerere invalidă.");
  const { data } = await createUserClient().from(table).delete().eq("id", rowId).select("id");
  if (!data?.length) return fail("Nu s-a putut șterge.");
  refresh();
  return { ok: true, message: "Șters." };
}

export async function deleteTask(taskId: string): Promise<FormState> {
  const r = await hardDelete("tasks", taskId);
  if (r?.ok) redirect("/tasks");
  return r;
}
export async function deleteMeeting(meetingId: string): Promise<FormState> {
  const r = await hardDelete("meetings", meetingId);
  if (r?.ok) redirect("/meetings");
  return r;
}
export async function deleteAnnouncement(rowId: string): Promise<FormState> {
  return hardDelete("announcements", rowId);
}
export async function deleteDocument(rowId: string): Promise<FormState> {
  return hardDelete("documents", rowId);
}

// Decisions: whoever writes the meeting's minutes (and the superadmin) edits or removes them (decisions_update/delete).
export async function updateDecision(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireProfile();
  const p = z.object({ id, text: z.string().trim().min(1, "Decizia e goală").max(1000, "Decizie prea lungă") }).safeParse(Object.fromEntries(formData));
  if (!me || !p.success) return fail(p.success ? "Nu ești autentificat." : p.error.issues[0].message);
  const { data } = await createUserClient().from("decisions").update({ text: p.data.text }).eq("id", p.data.id).select("id");
  if (!data?.length) return fail("Nu poți modifica această decizie.");
  refresh();
  return { ok: true, message: "Salvat." };
}

export async function deleteDecision(decisionId: string): Promise<FormState> {
  const me = await requireProfile();
  if (!me || !id.safeParse(decisionId).success) return fail("Cerere invalidă.");
  const { data } = await createUserClient().from("decisions").delete().eq("id", decisionId).select("id");
  if (!data?.length) return fail("Nu poți șterge această decizie.");
  refresh();
  return { ok: true, message: "Șters." };
}

export async function updateAnnouncement(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireProfile();
  const p = z
    .object({
      id,
      title: z.string().trim().min(1, "Titlul e obligatoriu").max(200),
      body: z.preprocess(empty, z.string().trim().max(5000).optional()),
      expiresAt: z.preprocess(empty, z.iso.date("Dată invalidă").optional()),
    })
    .safeParse(Object.fromEntries(formData));
  if (!me || !p.success) return fail(p.success ? "Nu ești autentificat." : p.error.issues[0].message);
  const { data } = await createUserClient()
    .from("announcements")
    .update({ title: p.data.title, body: p.data.body ?? null, important: formData.get("important") === "on", expires_at: p.data.expiresAt ? deadlineFromDate(p.data.expiresAt) : null })
    .eq("id", p.data.id)
    .select("id");
  if (!data?.length) return fail("Nu poți modifica acest anunț.");
  refresh();
  return { ok: true, message: "Salvat." };
}

export async function updateDocument(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireProfile();
  const p = z
    .object({
      id,
      title: z.string().trim().min(1, "Titlul e obligatoriu").max(200),
      url: z.string().trim().max(2000).refine(isDriveUrl, "Doar linkuri https://drive.google.com sau https://docs.google.com"),
      visibility: z.enum(VISIBILITIES),
      departmentId: z.preprocess(empty, z.coerce.number().int().positive().optional()),
    })
    .safeParse(Object.fromEntries(formData));
  if (!me || !p.success) return fail(p.success ? "Nu ești autentificat." : p.error.issues[0].message);
  if (p.data.visibility === "department" && !p.data.departmentId) return fail("Alege departamentul.");
  const { data } = await createUserClient()
    .from("documents")
    .update({ title: p.data.title, url: p.data.url, visibility: p.data.visibility, department_id: p.data.departmentId ?? null })
    .eq("id", p.data.id)
    .select("id");
  if (!data?.length) return fail("Nu poți modifica acest document.");
  refresh();
  return { ok: true, message: "Salvat." };
}
