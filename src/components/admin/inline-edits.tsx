import { updateAnnouncement, updateDecision, updateDocument } from "@/app/(app)/admin/edit-actions";
import { ActionForm, fieldClass } from "@/components/platform/controls";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { dateInputValue } from "@/lib/dates";
import { VISIBILITY_LABELS, VISIBILITIES } from "@/lib/documents";

export function DecisionEdit({ id, text }: { id: string; text: string }) {
  return (
    <ActionForm action={updateDecision} submitLabel="Salvează" keep>
      <input type="hidden" name="id" value={id} />
      <textarea name="text" required rows={2} maxLength={1000} defaultValue={text} className={fieldClass} />
    </ActionForm>
  );
}

export function AnnouncementEdit({ a }: { a: { id: string; title: string; body: string | null; important: boolean; expires_at: string | null } }) {
  return (
    <ActionForm action={updateAnnouncement} submitLabel="Salvează" keep>
      <input type="hidden" name="id" value={a.id} />
      <Input name="title" required maxLength={200} defaultValue={a.title} />
      <textarea name="body" rows={3} maxLength={5000} defaultValue={a.body ?? ""} className={fieldClass} />
      <DatePicker name="expiresAt" aria-label="Expiră pe" placeholder="Fără expirare" defaultValue={a.expires_at ? dateInputValue(a.expires_at) : ""} />
      <label className="flex items-center gap-2 text-sm"><Checkbox name="important" defaultChecked={a.important} /> Important</label>
    </ActionForm>
  );
}

export function DocumentEdit({ d, departments }: { d: { id: string; title: string; url: string; visibility: string; department_id: number | null }; departments: { id: number; name: string }[] }) {
  return (
    <ActionForm action={updateDocument} submitLabel="Salvează" keep>
      <input type="hidden" name="id" value={d.id} />
      <Input name="title" required maxLength={200} defaultValue={d.title} />
      <Input name="url" type="url" required defaultValue={d.url} />
      <Select name="visibility" aria-label="Vizibilitate" defaultValue={d.visibility} options={VISIBILITIES.map((v) => ({ value: v, label: VISIBILITY_LABELS[v] }))} />
      <Select name="departmentId" aria-label="Departament" defaultValue={d.department_id ? String(d.department_id) : ""} options={[{ value: "", label: "—" }, ...departments.map((x) => ({ value: String(x.id), label: x.name }))]} />
    </ActionForm>
  );
}
