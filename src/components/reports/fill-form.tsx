import { ActionForm, fieldClass } from "@/components/platform/controls";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { saveReport } from "@/app/(app)/reports/actions";
import { answerName, type Answer, type ReportField } from "@/lib/reports";

// Server-rendered inputs named f_<fieldId>; the server action checks them against the fields.
// `answers` pre-fills a report that already exists; `responseId` edits that report (CD).
export function FillForm({
  formId,
  fields,
  answers = {},
  responseId,
}: {
  formId: string;
  fields: ReportField[];
  answers?: Record<string, Answer>;
  responseId?: string;
}) {
  return (
    <ActionForm action={saveReport} submitLabel={responseId || Object.keys(answers).length ? "Salvează modificările" : "Salvează raportul"} className="space-y-4" keep>
      <input type="hidden" name="formId" value={formId} />
      {responseId && <input type="hidden" name="responseId" value={responseId} />}
      {fields.map((f) => {
        const name = answerName(f.id);
        const a = answers[f.id];
        const text = a === undefined || Array.isArray(a) || typeof a === "boolean" ? "" : String(a);
        return (
          <fieldset key={f.id} className="space-y-1.5">
            <legend className="text-sm font-medium">
              {f.label}
              {f.required && <span className="text-destructive"> *</span>}
            </legend>
            {f.type === "text" && <Input name={name} maxLength={300} required={f.required} defaultValue={text} />}
            {f.type === "textarea" && <textarea name={name} rows={4} maxLength={5000} required={f.required} defaultValue={text} className={fieldClass} />}
            {f.type === "number" && <Input name={name} type="number" step="any" required={f.required} defaultValue={text} />}
            {f.type === "date" && <DatePicker name={name} required={f.required} aria-label={f.label} defaultValue={text} />}
            {f.type === "url" && <Input name={name} type="url" placeholder="https://" maxLength={500} required={f.required} defaultValue={text} />}
            {f.type === "select" && <Select name={name} required={f.required} aria-label={f.label} defaultValue={text} options={(f.options ?? []).map((o) => ({ value: o, label: o }))} />}
            {f.type === "multiselect" &&
              f.options?.map((o) => (
                <label key={o} className="flex items-center gap-2 text-sm">
                  <Checkbox name={name} value={o} defaultChecked={Array.isArray(a) && a.includes(o)} /> {o}
                </label>
              ))}
            {f.type === "yesno" && (
              <Select
                name={name}
                required={f.required}
                aria-label={f.label}
                defaultValue={typeof a === "boolean" ? (a ? "yes" : "no") : ""}
                options={[{ value: "yes", label: "Da" }, { value: "no", label: "Nu" }]}
              />
            )}
            {f.type === "scale" && (
              <Select name={name} required={f.required} aria-label={f.label} defaultValue={text} options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))} />
            )}
          </fieldset>
        );
      })}
    </ActionForm>
  );
}
