import { describe, expect, test } from "bun:test";
import { formatMinutes, halfOfMonth, meetingCoverage, objectiveCoverage, parseDuration, periodParam, prevPeriod } from "./monthly-report";

describe("parseDuration", () => {
  test.each([
    ["1h 45 min", 105],
    ["30 min", 30],
    ["2h", 120],
    ["1h30min", 90],
    ["1:45", 105],
    ["90", 90],
    ["1,5h", 90],
  ])("%s", (raw, minutes) => expect(parseDuration(raw)).toBe(minutes));
  test("rejects text", () => {
    expect(parseDuration("")).toBeNull();
    expect(parseDuration("mult")).toBeNull();
  });
});

test("formatMinutes", () => {
  expect(formatMinutes(945)).toBe("15h 45 min");
  expect(formatMinutes(120)).toBe("2h");
  expect(formatMinutes(30)).toBe("30 min");
  expect(formatMinutes(null)).toBe("0 min");
});

test("halfOfMonth and periods", () => {
  expect(halfOfMonth("2026-10-15")).toBe(1);
  expect(halfOfMonth("2026-10-16")).toBe(2);
  expect(prevPeriod("2026-01-01")).toBe("2025-12-01");
  expect(periodParam("2026-10")).toBe("2026-10-01");
  expect(periodParam("2026-13")).toMatch(/^\d{4}-\d{2}-01$/);
});

test("coverage", () => {
  const c = meetingCoverage(
    [
      { id: "m1", decisionCount: 1, hasMinutes: true },
      { id: "m2", decisionCount: 0, hasMinutes: false },
    ],
    [{ meeting_id: "m1" }, { meeting_id: null }],
  );
  expect(c.linked.map((m) => m.id)).toEqual(["m1"]);
  expect(c.unlinked.map((m) => m.id)).toEqual(["m2"]);
  expect(c.noMinutes.map((m) => m.id)).toEqual(["m2"]);
  expect(c.noDecisions.map((m) => m.id)).toEqual(["m2"]);

  const o = objectiveCoverage(
    [{ id: "o1", kind: "objective" }, { id: "o2", kind: "objective" }, { id: "e1", kind: "extension" }],
    [{ objective_id: "o1" }, { objective_id: null }],
  );
  expect(o.unlinkedEntries).toBe(1);
  expect(o.idle.map((x) => x.id)).toEqual(["o2"]);
});
