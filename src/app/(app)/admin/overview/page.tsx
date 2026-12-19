import Link from "next/link";
import { redirect } from "next/navigation";
import { BarList, Donut, Panel, Stacked, Tile } from "@/components/admin/charts";
import { MonthNav } from "@/components/month-nav";
import { SectionLabel } from "@/components/section-label";
import { describeLog, type LogRow } from "@/lib/activity";
import { requireProfile } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { formatMinutes, meetingCoverage, monthLabel, periodParam } from "@/lib/monthly-report";
import { SCHOOL_STATUS_LABELS, SCHOOL_STATUSES } from "@/lib/pn";
import { nextPeriod } from "@/lib/reports";
import { createUserClient } from "@/lib/supabase/server";
import { STATUS_LABELS, type TaskStatus } from "@/lib/tasks";

// PostgREST returns at most 1000 rows per request: read in pages.
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await build(from, from + 999);
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return out;
  }
}

type Obj = { kind: string; done: boolean; est_hours: number | null };

// Superadmin command centre: everything that moves, in numbers. RLS lets the superadmin read every table.
export default async function OverviewPage(props: PageProps<"/admin/overview">) {
  const me = await requireProfile();
  if (!me?.isSuperadmin) redirect("/dashboard");
  const period = periodParam((await props.searchParams).period);
  const db = createUserClient();

  const countOf = async (table: "schools" | "ambassadors", col: string, val: string | boolean) =>
    (await db.from(table).select("id", { count: "exact", head: true }).eq(col, val)).count ?? 0;

  const [{ data: depts }, tasks, reports, plans, meetings, schoolCounts, ambActive, ambTotal, log] = await Promise.all([
    db.from("departments").select("id, name").order("id"),
    fetchAll<{ status: TaskStatus; department_id: number | null; alert: string | null }>((a, b) => db.from("tasks_with_alert").select("status, department_id, alert").eq("archived", false).range(a, b)),
    db
      .from("dept_reports")
      .select("department_id, report_events(id), report_entries(minutes, objective_id, meeting_id)")
      .eq("period", period),
    db.from("objective_plans").select("department_id, objective_groups(objectives(kind, done, est_hours))").eq("period", period),
    db
      .from("meetings")
      .select("id, department_id, minutes, decisions(id)")
      .eq("kind", "department")
      .gte("held_at", `${period}T00:00:00+02:00`)
      .lt("held_at", `${nextPeriod(period)}T00:00:00+02:00`),
    Promise.all(SCHOOL_STATUSES.map(async (s) => [s, await countOf("schools", "status", s)] as const)),
    countOf("ambassadors", "active", true),
    db.from("ambassadors").select("id", { count: "exact", head: true }).then((r) => r.count ?? 0),
    db.from("activity_log").select("id, actor_id, entity, entity_id, action, diff, created_at").order("id", { ascending: false }).limit(12),
  ]);

  const departments = depts ?? [];
  const dName = (id: number | null) => departments.find((d) => d.id === id)?.name ?? "Fără departament";
  const logRows = (log.data ?? []) as unknown as LogRow[];
  const { data: actors } = logRows.length ? await db.from("profiles").select("clerk_id, full_name").in("clerk_id", [...new Set(logRows.map((r) => r.actor_id).filter(Boolean) as string[])]) : { data: [] };

  // tasks
  const open = tasks.filter((t) => t.status !== "done");
  const overdue = tasks.filter((t) => t.alert === "overdue").length;
  const dueSoon = tasks.filter((t) => t.alert === "due_soon").length;
  const byStatus = (s: TaskStatus) => tasks.filter((t) => t.status === s).length;

  // monthly reports, per department
  type R = { department_id: number; report_events: { id: string }[]; report_entries: { minutes: number | null; objective_id: string | null; meeting_id: string | null }[] };
  const reportRows = (reports.data ?? []) as unknown as R[];
  type P = { department_id: number; objective_groups: { objectives: Obj[] }[] };
  const planRows = (plans.data ?? []) as unknown as P[];
  type M = { id: string; department_id: number; minutes: string | null; decisions: { id: string }[] };
  const meetingRows = (meetings.data ?? []) as unknown as M[];

  const perDept = departments.map((d) => {
    const r = reportRows.find((x) => x.department_id === d.id);
    const entries = r?.report_entries ?? [];
    const objs = planRows.find((x) => x.department_id === d.id)?.objective_groups.flatMap((g) => g.objectives) ?? [];
    const main = objs.filter((o) => o.kind === "objective");
    const ms = meetingRows.filter((m) => m.department_id === d.id);
    const cover = meetingCoverage(ms.map((m) => ({ id: m.id, decisionCount: m.decisions.length, hasMinutes: !!m.minutes?.trim() })), entries);
    return {
      d,
      hasReport: !!r,
      minutes: entries.reduce((a, e) => a + (e.minutes ?? 0), 0),
      entries: entries.length,
      noObjective: entries.filter((e) => !e.objective_id).length,
      events: r?.report_events.length ?? 0,
      hasPlan: objs.length > 0 || planRows.some((x) => x.department_id === d.id),
      done: main.filter((o) => o.done).length,
      total: main.length,
      extensions: objs.length - main.length,
      meetings: ms.length,
      unlinked: cover.unlinked.length,
    };
  });
  const q = `period=${period.slice(0, 7)}`;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <SectionLabel>Superadmin</SectionLabel>
        <h1 className="text-2xl font-semibold">Centru de control</h1>
        <MonthNav basePath="/admin/overview" period={period} departmentId={null} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Sarcini deschise" value={open.length} sub={`${tasks.length} în total`} href="/tasks" />
        <Tile label="Întârziate" value={overdue} tone={overdue ? "danger" : "ok"} sub={`${dueSoon} scadente în 48h`} href="/leadership" />
        <Tile label={`Rapoarte ${monthLabel(period)}`} value={`${perDept.filter((p) => p.hasReport).length}/${departments.length}`} tone={perDept.every((p) => p.hasReport) ? "ok" : "warn"} sub="departamente cu raport început" href={`/reports/monthly?${q}`} />
        <Tile label="Ambasadori activi" value={ambActive} sub={`${ambTotal} în total`} href="/pn/ambassadors" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Sarcini pe stare">
          <Donut slices={[
            { label: STATUS_LABELS.todo, value: byStatus("todo"), tone: "mute" },
            { label: STATUS_LABELS.in_progress, value: byStatus("in_progress"), tone: "primary" },
            { label: STATUS_LABELS.blocked, value: byStatus("blocked"), tone: "warn" },
            { label: STATUS_LABELS.done, value: byStatus("done"), tone: "ok" },
          ]} />
        </Panel>
        <Panel title="Sarcini pe departament (gata · în curs · întârziate)">
          <div className="space-y-3">
            {[...departments.map((d) => d.id), null].map((id) => {
              const mine = tasks.filter((t) => t.department_id === id);
              if (id === null && mine.length === 0) return null;
              const late = mine.filter((t) => t.alert === "overdue").length;
              return (
                <Stacked key={id ?? "none"} label={dName(id)} parts={[
                  { title: "Gata", value: mine.filter((t) => t.status === "done").length, tone: "ok" },
                  { title: "În curs", value: mine.filter((t) => t.status !== "done").length - late, tone: "primary" },
                  { title: "Întârziate", value: late, tone: "danger" },
                ]} />
              );
            })}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={`Ore raportate · ${monthLabel(period)}`}>
          <BarList rows={perDept.map((p) => ({ label: p.d.name, value: p.minutes, display: formatMinutes(p.minutes), href: `/reports/monthly?${q}&dept=${p.d.id}` }))} />
        </Panel>
        <Panel title="Obiective realizate">
          <BarList max={1} rows={perDept.map((p) => ({ label: p.d.name, value: p.total ? p.done / p.total : 0, display: p.total ? `${p.done}/${p.total}` : "fără plan", tone: p.total && p.done === p.total ? "ok" : "primary", href: `/objectives?${q}&dept=${p.d.id}` }))} />
        </Panel>
        <Panel title="Acoperirea ședințelor în raport">
          <BarList rows={perDept.map((p) => ({ label: `${p.d.name} (${p.meetings} ședințe)`, value: p.meetings - p.unlinked, display: `${p.meetings - p.unlinked}/${p.meetings} legate`, tone: p.unlinked ? "danger" : "ok", href: `/reports/monthly?${q}&dept=${p.d.id}` }))} max={Math.max(1, ...perDept.map((p) => p.meetings))} />
        </Panel>
      </div>

      <Panel title="Sănătatea raportării (luna aleasă)">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left"><th className="p-2">Departament</th><th className="p-2">Raport</th><th className="p-2">Plan obiective</th><th className="p-2">Extinderi</th><th className="p-2">Activități</th><th className="p-2">Fără obiectiv</th><th className="p-2">Neprevăzute</th><th className="p-2">Ședințe nelegate</th></tr></thead>
            <tbody>
              {perDept.map((p) => (
                <tr key={p.d.id} className="border-b last:border-0">
                  <td className="p-2 font-medium">{p.d.name}</td>
                  <td className="p-2"><Link className="text-primary hover:underline" href={`/reports/monthly?${q}&dept=${p.d.id}`}>{p.hasReport ? "deschide" : "lipsă"}</Link></td>
                  <td className="p-2"><Link className="text-primary hover:underline" href={`/objectives?${q}&dept=${p.d.id}`}>{p.hasPlan ? `${p.done}/${p.total}` : "lipsă"}</Link></td>
                  <td className={`p-2 ${p.hasPlan && p.extensions < 3 ? "text-destructive" : ""}`}>{p.extensions}/3</td>
                  <td className="p-2">{p.entries}</td>
                  <td className={`p-2 ${p.noObjective ? "text-destructive" : ""}`}>{p.noObjective}</td>
                  <td className="p-2">{p.events}</td>
                  <td className={`p-2 ${p.unlinked ? "text-destructive" : ""}`}>{p.unlinked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Licee după stare (PN)">
          <BarList rows={schoolCounts.map(([s, n]) => ({ label: SCHOOL_STATUS_LABELS[s], value: n }))} />
        </Panel>
        <Panel title="Acces rapid (editezi direct acolo)">
          <ul className="grid grid-cols-2 gap-2 text-sm">
            {[["/tasks", "Sarcini"], ["/meetings", "Ședințe"], ["/decisions", "Decizii"], ["/documents", "Documente"], ["/announcements", "Anunțuri"], ["/reports", "Formulare de raport"], ["/pn", "Program Național"], ["/admin/users", "Utilizatori"]].map(([h, l]) => (
              <li key={h}><Link href={h} className="text-primary hover:underline">{l}</Link></li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Tot ce mișcă (ultimele 12)">
        <ul className="divide-y text-sm">
          {logRows.map((r) => {
            const x = describeLog(r);
            const who = actors?.find((a) => a.clerk_id === r.actor_id)?.full_name ?? "sistem";
            return (
              <li key={r.id} className="py-2">
                <b>{who}</b> {x.verb} {x.what} {x.href ? <Link href={x.href} className="text-primary hover:underline">{x.title || "deschide"}</Link> : <i>{x.title}</i>}{" "}
                <span className="text-xs text-muted-foreground">· {formatDateTime(r.created_at)}</span>
              </li>
            );
          })}
        </ul>
        <Link href="/admin/activity" className="text-sm text-primary hover:underline">Tot jurnalul →</Link>
      </Panel>
    </div>
  );
}
