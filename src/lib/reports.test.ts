import { expect, test } from "bun:test";
import { fieldsSchema, formatAnswer, nextPeriod, parseAnswers, PN_MONTHLY_REPORT_FIELDS, reportPeriod, summarize, type ReportField } from "./reports";

const fields: ReportField[] = [
  { id: "aaaa", type: "text", label: "Rezumat", required: true },
  { id: "bbbb", type: "scale", label: "Nota", required: false },
  { id: "cccc", type: "multiselect", label: "Teme", required: false, options: ["a", "b"] },
  { id: "dddd", type: "yesno", label: "Întâlnire", required: false },
];
const post = (o: Record<string, string[]>) => (n: string) => o[n] ?? [];

test("valid answers are typed", () => {
  const r = parseAnswers(fields, post({ f_aaaa: ["ok"], f_bbbb: ["4"], f_cccc: ["a", "b"], f_dddd: ["yes"] }));
  expect(r).toEqual({ ok: true, answers: { aaaa: "ok", bbbb: 4, cccc: ["a", "b"], dddd: true } });
});

test("required, range and option checks", () => {
  expect(parseAnswers(fields, post({})).ok).toBe(false);
  expect(parseAnswers(fields, post({ f_aaaa: ["x"], f_bbbb: ["9"] })).ok).toBe(false);
  expect(parseAnswers(fields, post({ f_aaaa: ["x"], f_cccc: ["zzz"] })).ok).toBe(false);
});

test("builder rules", () => {
  expect(fieldsSchema.safeParse([]).success).toBe(false);
  expect(fieldsSchema.safeParse([{ id: "eeee", type: "select", label: "x", required: false, options: ["a"] }]).success).toBe(false);
  expect(fieldsSchema.safeParse(fields).success).toBe(true);
  expect(formatAnswer(false)).toBe("Nu");
});

test("PN monthly report template is valid and includes all individual task sections", () => {
  expect(fieldsSchema.safeParse(PN_MONTHLY_REPORT_FIELDS).success).toBe(true);
  expect(PN_MONTHLY_REPORT_FIELDS.map((field) => field.id)).toContain("period");
  expect(PN_MONTHLY_REPORT_FIELDS.map((field) => field.id)).toContain("feedbackearly");
  expect(PN_MONTHLY_REPORT_FIELDS.map((field) => field.id)).toContain("departmentlate");
  expect(PN_MONTHLY_REPORT_FIELDS.map((field) => field.id)).toContain("otherdepearly");
});

test("month helpers use Romanian time", () => {
  expect(reportPeriod(new Date("2026-12-31T22:30:00Z"))).toBe("2027-01-01"); // already 1 Jan in Bucharest
  expect(reportPeriod(new Date("2026-12-18T12:00:00Z"))).toBe("2026-12-01");
  expect(nextPeriod("2026-12-01")).toBe("2027-01-01");
  expect(nextPeriod("2026-03-01")).toBe("2026-04-01");
});

test("summarize averages and tallies", () => {
  const s = summarize(fields, [
    { aaaa: "x", bbbb: 4, cccc: ["a"], dddd: true },
    { aaaa: "y", bbbb: 2, cccc: ["a", "b"], dddd: false },
    { aaaa: "z" },
  ]);
  expect(s[0].answered).toBe(3);
  expect(s[1].avg).toBe(3);
  expect(s[2].counts).toEqual([["a", 2], ["b", 1]]);
  expect(s[3].counts).toEqual([["Da", 1], ["Nu", 1]]);
});
