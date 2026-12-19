import { saveEntry } from "@/app/(app)/reports/monthly/actions";
import { ActionForm, fieldClass } from "@/components/platform/controls";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatMinutes, SECTIONS } from "@/lib/monthly-report";

export type EntryRow = {
  id: string;
  member_id: string;
  section: "A" | "B" | "C";
  other_department_id: number | null;
  entry_date: string;
  description: string;
  minutes: number | null;
  objective_id: string | null;
  meeting_id: string | null;
};

type Option = { value: string; label: string };

// Add (no `entry`) or edit one activity of the monthly report. Section C names the other department;
// every action can point at an objective of the month.
export function EntryForm({
  departmentId,
  period,
  objectives,
  otherDepartments,
  members,
  entry,
}: {
  departmentId: number;
  period: string;
  objectives: Option[];
  otherDepartments: Option[];
  members?: Option[]; // only for those who may write for others
  entry?: EntryRow;
}) {
  return (
    <ActionForm action={saveEntry} submitLabel={entry ? "Salvează" : "Adaugă activitatea"} keep={!!entry} className="grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="departmentId" value={departmentId} />
      <input type="hidden" name="period" value={period} />
      {entry && <input type="hidden" name="id" value={entry.id} />}
      {members && !entry && <Select name="memberId" aria-label="Membru" options={members} defaultValue="" placeholder="Eu (implicit)" />}
      <Select
        name="section"
        required
        aria-label="Secțiune"
        defaultValue={entry?.section ?? "B"}
        options={(Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).map((k) => ({ value: k, label: `${k}. ${SECTIONS[k]}` }))}
      />
      <Select name="otherDepartmentId" aria-label="Pentru departamentul (doar secțiunea C)" placeholder="Departament (doar la C)" defaultValue={entry?.other_department_id ? String(entry.other_department_id) : ""} options={[{ value: "", label: "—" }, ...otherDepartments]} />
      <DatePicker name="entryDate" required aria-label="Data" defaultValue={entry?.entry_date ?? ""} />
      <Input name="duration" placeholder="Durată (ex. 1h 45 min)" maxLength={40} defaultValue={entry?.minutes ? formatMinutes(entry.minutes) : ""} />
      <textarea
        name="description"
        required
        rows={2}
        maxLength={1000}
        placeholder="Ce ai făcut (cu numere exacte: oameni / postări / sume)"
        defaultValue={entry?.description ?? ""}
        className={`${fieldClass} sm:col-span-2`}
      />
      <div className="sm:col-span-2">
        <Select name="objectiveId" aria-label="Obiectiv" placeholder="Obiectiv" defaultValue={entry?.objective_id ?? ""} options={[{ value: "", label: "Fără obiectiv" }, ...objectives]} />
      </div>
    </ActionForm>
  );
}
