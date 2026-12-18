import { z } from "zod";

// Report form fields. The CD builds them; mentors' answers are stored by field id.
export const FIELD_TYPES = {
  text: "Text scurt",
  textarea: "Text lung",
  number: "Număr",
  date: "Dată",
  select: "Alegere unică",
  multiselect: "Alegere multiplă",
  yesno: "Da / Nu",
  scale: "Scală 1–5",
  url: "Link",
} as const;
export type FieldType = keyof typeof FIELD_TYPES;

const fieldSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]{4,20}$/),
    type: z.enum(Object.keys(FIELD_TYPES) as [FieldType, ...FieldType[]]),
    label: z.string().trim().min(1, "Fiecare câmp are nevoie de o etichetă").max(200, "Etichetă prea lungă"),
    required: z.boolean(),
    options: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  })
  .refine((f) => !(f.type === "select" || f.type === "multiselect") || (f.options?.length ?? 0) >= 2, {
    message: "Alegerile au nevoie de cel puțin 2 opțiuni",
  });

export const fieldsSchema = z
  .array(fieldSchema)
  .min(1, "Adaugă cel puțin un câmp")
  .max(60, "Prea multe câmpuri")
  .refine((fs) => new Set(fs.map((f) => f.id)).size === fs.length, { message: "Câmpuri duplicate" });

export type ReportField = z.infer<typeof fieldSchema>;
export type Answer = string | number | boolean | string[];

export const PN_MONTHLY_REPORT_FIELDS: ReportField[] = [
  { id: "period", type: "text", label: "Perioada raportată (lună și an)", required: true },
  { id: "deadline", type: "date", label: "Până la data de", required: false },
  { id: "reviewed", type: "date", label: "Revizuit la", required: false },
  { id: "numbers", type: "textarea", label: "Activitate generală — numere actualizate (followers, parteneri, bani etc.)", required: false },
  { id: "general", type: "textarea", label: "Activitate generală — activități și rezultate", required: false },
  { id: "member", type: "text", label: "Activitate individuală — numele membrului", required: true },
  { id: "hours", type: "text", label: "Activitate individuală — numărul total de ore (ex. 15h 45 min)", required: true },
  {
    id: "feedbackearly",
    type: "textarea",
    label: "A. Feedback / verificare / supervizare — zilele 1–15",
    required: false,
  },
  {
    id: "feedbacklate",
    type: "textarea",
    label: "A. Feedback / verificare / supervizare — ziua 16 până la sfârșitul lunii",
    required: false,
  },
  {
    id: "departmentearly",
    type: "textarea",
    label: "B. Task-uri pentru departament — zilele 1–15",
    required: false,
  },
  {
    id: "departmentlate",
    type: "textarea",
    label: "B. Task-uri pentru departament — ziua 16 până la sfârșitul lunii",
    required: false,
  },
  {
    id: "otherdepearly",
    type: "textarea",
    label: "C. Task-uri pentru alte departamente — zilele 1–15 (în ordine cronologică; include numerele exacte)",
    required: false,
  },
  {
    id: "otherdeptlate",
    type: "textarea",
    label: "C. Task-uri pentru alte departamente — ziua 16 până la sfârșitul lunii (în ordine cronologică; include numerele exacte)",
    required: false,
  },
];

const answerName = (id: string) => `f_${id}`;
export { answerName };

// Checks a submitted form against its fields. `get(name)` returns every posted value for a name.
export function parseAnswers(
  fields: ReportField[],
  get: (name: string) => string[],
): { ok: true; answers: Record<string, Answer> } | { ok: false; message: string } {
  const answers: Record<string, Answer> = {};
  for (const f of fields) {
    const raw = get(answerName(f.id)).map((v) => v.trim()).filter(Boolean);
    const bad = (why: string) => ({ ok: false as const, message: `„${f.label}”: ${why}` });
    if (raw.length === 0) {
      if (f.required) return bad("e obligatoriu.");
      continue;
    }
    const v = raw[0];
    switch (f.type) {
      case "text":
        if (v.length > 300) return bad("prea lung.");
        answers[f.id] = v;
        break;
      case "textarea":
        if (v.length > 5000) return bad("prea lung.");
        answers[f.id] = v;
        break;
      case "number":
        if (!Number.isFinite(Number(v))) return bad("număr invalid.");
        answers[f.id] = Number(v);
        break;
      case "date":
        if (!z.iso.date().safeParse(v).success) return bad("dată invalidă.");
        answers[f.id] = v;
        break;
      case "url":
        if (!/^https?:\/\/\S+$/i.test(v) || v.length > 500) return bad("link invalid (începe cu https://).");
        answers[f.id] = v;
        break;
      case "select":
        if (!f.options?.includes(v)) return bad("alegere invalidă.");
        answers[f.id] = v;
        break;
      case "multiselect":
        if (!raw.every((o) => f.options?.includes(o))) return bad("alegere invalidă.");
        answers[f.id] = [...new Set(raw)];
        break;
      case "yesno":
        if (v !== "yes" && v !== "no") return bad("alege Da sau Nu.");
        answers[f.id] = v === "yes";
        break;
      case "scale":
        if (!/^[1-5]$/.test(v)) return bad("alege între 1 și 5.");
        answers[f.id] = Number(v);
        break;
    }
  }
  return { ok: true, answers };
}

// A department's meeting of the report's month, copied into the report on every save.
export type MeetingSnapshot = { title: string; held_at: string; minutes: string | null; decisions: string[] };

// First day of the current month in Romania, "YYYY-MM-01" (mirrors report_period() in SQL).
export function reportPeriod(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-01`;
}

export function nextPeriod(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

export type FieldStat = { field: ReportField; answered: number; avg?: number; sum?: number; counts?: [string, number][] };

// Per-field summary over the answers of many reports: averages for numbers/scales,
// tallies for choices and yes/no, otherwise just how many answered.
export function summarize(fields: ReportField[], rows: Record<string, Answer>[]): FieldStat[] {
  return fields.map((field) => {
    const values = rows.map((r) => r[field.id]).filter((v): v is Answer => v !== undefined);
    const stat: FieldStat = { field, answered: values.length };
    if (field.type === "number" || field.type === "scale") {
      const nums = values.filter((v): v is number => typeof v === "number");
      stat.sum = nums.reduce((a, b) => a + b, 0);
      stat.avg = nums.length ? stat.sum / nums.length : undefined;
    } else if (field.type === "yesno" || field.type === "select" || field.type === "multiselect") {
      const tally = new Map<string, number>();
      for (const v of values.flat()) {
        const key = typeof v === "boolean" ? (v ? "Da" : "Nu") : String(v);
        tally.set(key, (tally.get(key) ?? 0) + 1);
      }
      stat.counts = [...tally].sort((a, b) => b[1] - a[1]);
    }
    return stat;
  });
}

// Plain text for the results table.
export function formatAnswer(a: Answer | undefined): string {
  if (a === undefined) return "—";
  if (typeof a === "boolean") return a ? "Da" : "Nu";
  return Array.isArray(a) ? a.join(", ") : String(a);
}
