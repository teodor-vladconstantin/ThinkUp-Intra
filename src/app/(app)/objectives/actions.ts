"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { canWriteDeptPlan } from "@/lib/permissions";
import { createUserClient } from "@/lib/supabase/server";

export type FormState = { ok: boolean; message: string } | null;
const fail = (message: string): FormState => ({ ok: false, message });
const ok = (message = "Salvat."): FormState => ({ ok: true, message });

// Every write goes through the user client: RLS (can_write_dept_plan) has the last word.
// The checks here only turn a refusal into a readable message.
const empty = (v: unknown) => (v === "" || v == null ? undefined : v);
const optText = (max: number) => z.preprocess(empty, z.string().trim().max(max).optional());
const optDate = z.preprocess(empty, z.iso.date("Dată invalidă").optional());
const optHours = z.preprocess(empty, z.coerce.number().min(0, "Ore invalide").max(9999).optional());
const optPerson = z.preprocess(empty, z.string().max(100).optional());
const id = z.uuid();

const refresh = () => revalidatePath("/objectives");

export async function createPlan(departmentId: number, period: string): Promise<FormState> {
  const me = await requireProfile();
  if (!me || !canWriteDeptPlan(me, departmentId)) return fail("Nu poți crea obiective pentru acest departament.");
  if (!/^\d{4}-\d{2}-01$/.test(period)) return fail("Lună invalidă.");
  const { error } = await createUserClient().from("objective_plans").insert({ department_id: departmentId, period, created_by: me.clerkId });
  if (error) return fail(error.code === "23505" ? "Există deja un plan pentru luna asta." : "Planul nu a putut fi creat.");
  refresh();
  return ok("Plan creat.");
}

export async function savePlanMeta(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = z.object({ planId: id, dueDate: optDate, reviewed: optText(100) }).safeParse(Object.fromEntries(formData));
  if (!p.success) return fail(p.error.issues[0].message);
  const { data } = await createUserClient()
    .from("objective_plans")
    .update({ due_date: p.data.dueDate ?? null, reviewed: p.data.reviewed ?? null })
    .eq("id", p.data.planId)
    .select("id");
  if (!data?.length) return fail("Nu poți modifica acest plan.");
  refresh();
  return ok();
}

export async function saveGroup(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = z
    .object({ id: z.preprocess(empty, id.optional()), planId: id, name: z.string().trim().min(1, "Numele e obligatoriu").max(200), responsibleId: optPerson })
    .safeParse(Object.fromEntries(formData));
  if (!p.success) return fail(p.error.issues[0].message);
  const db = createUserClient();
  const row = { name: p.data.name, responsible_id: p.data.responsibleId ?? null };
  const { data, error } = p.data.id
    ? await db.from("objective_groups").update(row).eq("id", p.data.id).select("id")
    : await db.from("objective_groups").insert({ ...row, plan_id: p.data.planId }).select("id");
  if (error || !data?.length) return fail("Nu poți salva acest subdepartament.");
  refresh();
  return ok();
}

export async function saveObjective(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = z
    .object({
      id: z.preprocess(empty, id.optional()),
      groupId: id,
      kind: z.enum(["objective", "extension"]),
      extensionType: z.preprocess(empty, z.enum(["improvement", "new"]).optional()),
      title: z.string().trim().min(1, "Titlul e obligatoriu").max(300),
      deadline: optDate,
      estHours: optHours,
      responsibleId: optPerson,
    })
    .safeParse(Object.fromEntries(formData));
  if (!p.success) return fail(p.error.issues[0].message);
  const d = p.data;
  if (d.kind === "extension" && !d.extensionType) return fail("Alege tipul extinderii: îmbunătățire sau nou.");
  const row = {
    kind: d.kind,
    extension_type: d.kind === "extension" ? d.extensionType! : null,
    title: d.title,
    deadline: d.deadline ?? null,
    est_hours: d.estHours ?? null,
    responsible_id: d.responsibleId ?? null,
  };
  const db = createUserClient();
  const { data, error } = d.id
    ? await db.from("objectives").update(row).eq("id", d.id).select("id")
    : await db.from("objectives").insert({ ...row, group_id: d.groupId }).select("id");
  if (error || !data?.length) return fail("Nu poți salva acest obiectiv.");
  refresh();
  return ok();
}

export async function saveStep(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = z
    .object({
      id: z.preprocess(empty, id.optional()),
      objectiveId: id,
      parentId: z.preprocess(empty, id.optional()),
      title: z.string().trim().min(1, "Titlul e obligatoriu").max(300),
      deadline: optDate,
      estHours: optHours,
      responsibleId: optPerson,
    })
    .safeParse(Object.fromEntries(formData));
  if (!p.success) return fail(p.error.issues[0].message);
  const d = p.data;
  const db = createUserClient();
  if (d.parentId) {
    // Only two levels (Pas 1 / Pas 1.1), like the template.
    const { data: parent } = await db.from("objective_steps").select("parent_id, objective_id").eq("id", d.parentId).maybeSingle();
    if (!parent || parent.parent_id || parent.objective_id !== d.objectiveId) return fail("Pasul părinte e invalid (maxim două niveluri).");
  }
  const row = { title: d.title, deadline: d.deadline ?? null, est_hours: d.estHours ?? null, responsible_id: d.responsibleId ?? null };
  const { data, error } = d.id
    ? await db.from("objective_steps").update(row).eq("id", d.id).select("id")
    : await db.from("objective_steps").insert({ ...row, objective_id: d.objectiveId, parent_id: d.parentId ?? null }).select("id");
  if (error || !data?.length) return fail("Nu poți salva acest pas.");
  refresh();
  return ok();
}

const TABLES = { group: "objective_groups", objective: "objectives", step: "objective_steps" } as const;
type Kind = keyof typeof TABLES;

export async function toggleDone(kind: "objective" | "step", itemId: string, done: boolean): Promise<FormState> {
  if (!id.safeParse(itemId).success) return fail("Cerere invalidă.");
  const { data } = await createUserClient().from(TABLES[kind]).update({ done }).eq("id", itemId).select("id");
  if (!data?.length) return fail("Nu poți modifica acest element.");
  refresh();
  revalidatePath("/reports/monthly");
  return ok();
}

export async function deleteItem(kind: Kind, itemId: string): Promise<FormState> {
  if (!id.safeParse(itemId).success || !(kind in TABLES)) return fail("Cerere invalidă.");
  const { data } = await createUserClient().from(TABLES[kind]).delete().eq("id", itemId).select("id");
  if (!data?.length) return fail("Nu poți șterge acest element.");
  refresh();
  return ok("Șters.");
}

export async function deletePlan(planId: string): Promise<FormState> {
  if (!id.safeParse(planId).success) return fail("Cerere invalidă.");
  const { data } = await createUserClient().from("objective_plans").delete().eq("id", planId).select("id");
  if (!data?.length) return fail("Nu poți șterge acest plan.");
  refresh();
  return ok("Șters.");
}
