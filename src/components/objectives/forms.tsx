import { saveGroup, saveObjective, savePlanMeta, saveStep } from "@/app/(app)/objectives/actions";
import { ActionForm } from "@/components/platform/controls";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export type Person = { value: string; label: string };
const people = (list: Person[]) => [{ value: "", label: "Fără responsabil" }, ...list];
const grid = "grid gap-2 sm:grid-cols-2";

export function PlanMetaForm({ plan }: { plan: { id: string; due_date: string | null; reviewed: string | null } }) {
  return (
    <ActionForm action={savePlanMeta} submitLabel="Salvează" keep className={grid}>
      <input type="hidden" name="planId" value={plan.id} />
      <DatePicker name="dueDate" aria-label="Până la data de" defaultValue={plan.due_date ?? ""} />
      <Input name="reviewed" placeholder="Revizuit la (ex. 5 octombrie)" maxLength={100} defaultValue={plan.reviewed ?? ""} />
    </ActionForm>
  );
}

export function GroupForm({ planId, group, list }: { planId: string; group?: { id: string; name: string; responsible_id: string | null }; list: Person[] }) {
  return (
    <ActionForm action={saveGroup} submitLabel={group ? "Salvează" : "Adaugă subdepartament"} keep={!!group} className={grid}>
      <input type="hidden" name="planId" value={planId} />
      {group && <input type="hidden" name="id" value={group.id} />}
      <Input name="name" required maxLength={200} placeholder="Subdepartament / categorie (ex. Operațional)" defaultValue={group?.name ?? ""} />
      <Select name="responsibleId" aria-label="Responsabil" defaultValue={group?.responsible_id ?? ""} options={people(list)} />
    </ActionForm>
  );
}

type Objective = { id: string; kind: string; extension_type: string | null; title: string; deadline: string | null; est_hours: number | null; responsible_id: string | null };

export function ObjectiveForm({ groupId, kind, objective, list }: { groupId: string; kind: "objective" | "extension"; objective?: Objective; list: Person[] }) {
  return (
    <ActionForm action={saveObjective} submitLabel={objective ? "Salvează" : kind === "extension" ? "Adaugă extindere" : "Adaugă obiectiv"} keep={!!objective} className={grid}>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="kind" value={kind} />
      {objective && <input type="hidden" name="id" value={objective.id} />}
      <Input className="sm:col-span-2" name="title" required maxLength={300} placeholder={kind === "extension" ? "Extindere" : "Obiectiv"} defaultValue={objective?.title ?? ""} />
      {kind === "extension" && (
        <Select
          name="extensionType"
          required
          aria-label="Tip extindere"
          defaultValue={objective?.extension_type ?? ""}
          options={[{ value: "improvement", label: "Îmbunătățire" }, { value: "new", label: "Nou" }]}
        />
      )}
      <DatePicker name="deadline" aria-label="Deadline" defaultValue={objective?.deadline ?? ""} />
      <Input name="estHours" type="number" step="0.5" min="0" placeholder="Ore estimate" defaultValue={objective?.est_hours ?? ""} />
      <Select name="responsibleId" aria-label="Responsabil" defaultValue={objective?.responsible_id ?? ""} options={people(list)} />
    </ActionForm>
  );
}

type Step = { id: string; title: string; deadline: string | null; est_hours: number | null; responsible_id: string | null };

export function StepForm({ objectiveId, parentId, step, list }: { objectiveId: string; parentId?: string; step?: Step; list: Person[] }) {
  return (
    <ActionForm action={saveStep} submitLabel={step ? "Salvează" : parentId ? "Adaugă sub-pas" : "Adaugă pas"} keep={!!step} className={grid}>
      <input type="hidden" name="objectiveId" value={objectiveId} />
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      {step && <input type="hidden" name="id" value={step.id} />}
      <Input className="sm:col-span-2" name="title" required maxLength={300} placeholder={parentId ? "Sub-pas" : "Pas"} defaultValue={step?.title ?? ""} />
      <DatePicker name="deadline" aria-label="Deadline" defaultValue={step?.deadline ?? ""} />
      <Input name="estHours" type="number" step="0.5" min="0" placeholder="Ore estimate" defaultValue={step?.est_hours ?? ""} />
      <Select name="responsibleId" aria-label="Responsabil" defaultValue={step?.responsible_id ?? ""} options={people(list)} />
    </ActionForm>
  );
}
