// Turns an activity_log row into a readable line. Pure: the page loads the rows and the actor names.

export const ENTITY_LABELS: Record<string, string> = {
  tasks: "Sarcină",
  meetings: "Ședință",
  decisions: "Decizie",
  schools: "Liceu",
  counties: "Județ",
  objective_plans: "Plan de obiective",
  objectives: "Obiectiv",
  dept_reports: "Raport lunar",
  report_entries: "Activitate din raport",
  report_events: "Eveniment neprevăzut",
  announcements: "Anunț",
  documents: "Document",
};

const VERBS: Record<string, string> = { INSERT: "a creat", UPDATE: "a modificat", DELETE: "a șters" };

export type LogRow = { id: number; actor_id: string | null; entity: string; entity_id: string | null; action: string; diff: Record<string, unknown> | null; created_at: string };

export function describeLog(row: LogRow): { verb: string; what: string; title: string; href: string | null } {
  const snap = (row.action === "UPDATE" ? (row.diff?.new as Record<string, unknown> | undefined) : row.diff) ?? {};
  const raw = snap.title ?? snap.name ?? snap.text ?? snap.description ?? snap.period ?? "";
  const title = String(raw).slice(0, 120);
  const href =
    row.action === "DELETE" || !row.entity_id
      ? null
      : row.entity === "tasks"
        ? `/tasks/${row.entity_id}`
        : row.entity === "meetings"
          ? `/meetings/${row.entity_id}`
          : row.entity === "objective_plans" || row.entity === "objectives"
            ? "/objectives"
            : row.entity.startsWith("report") || row.entity === "dept_reports"
              ? "/reports/monthly"
              : null;
  return { verb: VERBS[row.action] ?? row.action, what: (ENTITY_LABELS[row.entity] ?? row.entity).toLowerCase(), title, href };
}
