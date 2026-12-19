import Link from "next/link";
import { redirect } from "next/navigation";
import { MonthNav } from "@/components/month-nav";
import { ActionForm, ActionButton, fieldClass } from "@/components/platform/controls";
import { EntryForm, type EntryRow } from "@/components/reports/entry-form";
import { SectionLabel } from "@/components/section-label";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { requireProfile } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/dates";
import { deptPeople, resolveDepartment } from "@/lib/dept-scope";
import { formatMinutes, halfOfMonth, meetingCoverage, monthLabel, objectiveCoverage, periodParam, SECTIONS, totalsBy, type Section } from "@/lib/monthly-report";
import { canEditReportEntry, canWriteDeptPlan } from "@/lib/permissions";
import { monthMeetings } from "@/lib/report-meetings";
import { reportPeriod } from "@/lib/reports";
import { createUserClient } from "@/lib/supabase/server";
import { deleteEntry, deleteEvent, importMeetings, saveEvent, saveGeneral } from "./actions";

type Ev = { id: string; title: string; description: string | null; event_date: string | null; hours: number | null };

export default async function MonthlyReportPage(props: PageProps<"/reports/monthly">) {
  const me = await requireProfile();
  if (!me) redirect("/sign-in");
  const sp = await props.searchParams;
  const period = periodParam(sp.period);
  const db = createUserClient();
  const { departments, departmentId } = await resolveDepartment(db, me, sp.dept);
  if (departmentId === null) redirect("/dashboard");
  const dept = departments.find((d) => d.id === departmentId)!;
  const writer = canWriteDeptPlan(me, departmentId);
  const canAdd = canEditReportEntry(me, departmentId, me.clerkId, period, reportPeriod());

  const [{ data: report }, plan, meetings, list] = await Promise.all([
    db.from("dept_reports").select("id, numbers, general").eq("department_id", departmentId).eq("period", period).maybeSingle(),
    db
      .from("objective_plans")
      .select("id, objective_groups(name, objectives(id, kind, title, est_hours, done))")
      .eq("department_id", departmentId)
      .eq("period", period)
      .maybeSingle(),
    monthMeetings(db, departmentId, period),
    deptPeople(db, departmentId),
  ]);
  const [entriesRes, eventsRes] = report
    ? await Promise.all([
        db.from("report_entries").select("id, member_id, section, other_department_id, entry_date, description, minutes, objective_id, meeting_id").eq("report_id", report.id).order("entry_date"),
        db.from("report_events").select("id, title, description, event_date, hours").eq("report_id", report.id).order("event_date"),
      ])
    : [{ data: [] }, { data: [] }];
  const entries = (entriesRes.data ?? []) as unknown as EntryRow[];
  const events = (eventsRes.data ?? []) as unknown as Ev[];
  const objectives = ((plan.data as unknown as { objective_groups: { name: string; objectives: { id: string; kind: string; title: string; est_hours: number | null; done: boolean }[] }[] } | null)?.objective_groups ?? []).flatMap((g) =>
    g.objectives.map((o) => ({ ...o, group: g.name })),
  );
  const objectiveOptions = objectives.map((o) => ({ value: o.id, label: `${o.kind === "extension" ? "[Extindere] " : ""}${o.title}` }));
  const otherDepartments = departments.length > 1 ? (await db.from("departments").select("id, name").neq("id", departmentId)).data ?? [] : [];
  const otherOptions = otherDepartments.map((d) => ({ value: String(d.id), label: d.name }));
  const deptName = (id: number | null) => otherDepartments.find((d) => d.id === id)?.name ?? "alt departament";
  const nameOf = (id: string) => list.find((p) => p.value === id)?.label ?? "—";

  const cover = meetingCoverage(meetings.map((m) => ({ id: m.id, decisionCount: m.decisions.length, hasMinutes: !!m.minutes?.trim() })), entries);
  const objCover = objectiveCoverage(objectives, entries);
  const perObjective = totalsBy(entries.filter((e) => e.objective_id), (e) => e.objective_id!);
  const perMember = totalsBy(entries, (e) => e.member_id);
  const members = [...new Set([...entries.map((e) => e.member_id)])];
  const silent = list.filter((p) => !members.includes(p.value));
  const entryCount = (id: string) => entries.filter((e) => e.objective_id === id).length;
  const queryBack = `period=${period.slice(0, 7)}&dept=${departmentId}`;

  const editable = (e: EntryRow) => canEditReportEntry(me, departmentId, e.member_id, period, reportPeriod());
  const EntryItem = ({ e }: { e: EntryRow }) => (
    <li className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span>
          {formatDate(e.entry_date)} — {e.description}
          {e.section === "C" && <span className="text-muted-foreground"> (pentru {deptName(e.other_department_id)})</span>}
          {e.minutes ? <b> · {formatMinutes(e.minutes)}</b> : <span className="text-muted-foreground"> · fără durată</span>}
          {e.meeting_id && <Badge variant="secondary" className="ml-2">ședință</Badge>}
          {e.objective_id ? (
            <span className="text-primary"> → {objectives.find((o) => o.id === e.objective_id)?.title ?? "obiectiv"}</span>
          ) : (
            <Badge variant="destructive" className="ml-2">fără obiectiv</Badge>
          )}
        </span>
        {editable(e) && (
          <>
            <ActionButton confirmText="Ștergi?" action={deleteEntry.bind(null, e.id)}>Șterge</ActionButton>
            <details>
              <summary className="cursor-pointer text-xs text-primary">Editează</summary>
              <div className="mt-2 min-w-80 max-w-xl">
                <EntryForm departmentId={departmentId} period={period} objectives={objectiveOptions} otherDepartments={otherOptions} entry={e} />
              </div>
            </details>
          </>
        )}
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <SectionLabel>Rapoarte</SectionLabel>
        <h1 className="text-2xl font-semibold">Raport lunar · {dept.name}</h1>
        <MonthNav basePath="/reports/monthly" period={period} departments={departments} departmentId={departmentId} />
        <p className="text-sm text-muted-foreground">
          Fiecare membru își trece activitatea cu obiectivul din <Link href={`/objectives?${queryBack}`} className="text-primary hover:underline">planul lunii</Link>; ședințele și deciziile lunii se leagă aici automat.
        </p>
      </div>

      <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
        <h2 className="text-lg font-semibold">Verificare</h2>
        <ul className="space-y-1">
          <Check ok={meetings.length > 0 && cover.unlinked.length === 0} text={`Ședințe legate în raport: ${cover.linked.length}/${meetings.length}`} />
          {cover.unlinked.length > 0 && <Sub>Nelegate: {cover.unlinked.map((m) => meetings.find((x) => x.id === m.id)!.title).join(", ")}</Sub>}
          <Check ok={cover.noMinutes.length === 0} text={`Ședințe fără minută: ${cover.noMinutes.length}`} />
          <Check ok={cover.noDecisions.length === 0} text={`Ședințe fără nicio decizie notată: ${cover.noDecisions.length}`} />
          <Check ok={!!plan.data} text={plan.data ? "Plan de obiective existent" : "Nu există plan de obiective pentru luna asta"} />
          <Check ok={objCover.unlinkedEntries === 0} text={`Activități fără obiectiv: ${objCover.unlinkedEntries}`} />
          {objCover.idle.length > 0 && <Check ok={false} text={`Obiective fără nicio activitate: ${objCover.idle.map((o) => objectives.find((x) => x.id === o.id)!.title).join(", ")}`} />}
          <Check ok={silent.length === 0} text={silent.length ? `Fără activitate încă: ${silent.map((p) => p.label).join(", ")}` : "Toți membrii au activitate"} />
        </ul>
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Ședințele lunii și deciziile lor</h2>
          {canAdd && <ActionButton variant="outline" action={importMeetings.bind(null, departmentId, period)}>Adaugă ședințele la care am participat</ActionButton>}
        </div>
        {meetings.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nicio ședință de departament notată în {monthLabel(period)}.</p>
        ) : (
          <ul className="space-y-3 text-sm">
            {meetings.map((m) => (
              <li key={m.id}>
                <Link href={`/meetings/${m.id}`} className="font-medium text-primary hover:underline">{m.title}</Link>{" "}
                <span className="text-muted-foreground">· {formatDateTime(m.held_at)}</span>{" "}
                {cover.linked.some((l) => l.id === m.id) ? <Badge variant="secondary">legată în raport</Badge> : <Badge variant="destructive">nelegată</Badge>}
                {m.decisions.length > 0 ? (
                  <ul className="list-disc pl-5">{m.decisions.map((d) => <li key={d.id}>{d.text}</li>)}</ul>
                ) : (
                  <p className="text-muted-foreground">Nicio decizie notată.</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Activitate generală</h2>
        {writer ? (
          <ActionForm action={saveGeneral} submitLabel="Salvează" keep>
            <input type="hidden" name="departmentId" value={departmentId} />
            <input type="hidden" name="period" value={period} />
            <label className="text-sm font-medium">Numere actualizate (followers / parteneri / bani etc.)</label>
            <textarea name="numbers" rows={3} maxLength={5000} defaultValue={report?.numbers ?? ""} className={fieldClass} />
            <label className="text-sm font-medium">Activități și rezultate</label>
            <textarea name="general" rows={5} maxLength={8000} defaultValue={report?.general ?? ""} className={fieldClass} />
          </ActionForm>
        ) : (
          <div className="space-y-2 text-sm whitespace-pre-wrap">
            <p><b>Numere actualizate:</b> {report?.numbers || "—"}</p>
            <p><b>Activități și rezultate:</b> {report?.general || "—"}</p>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Obiectivele lunii: progres</h2>
        {objectives.length === 0 ? (
          <p className="text-sm text-muted-foreground">Fără obiective. <Link href={`/objectives?${queryBack}`} className="text-primary hover:underline">Creează planul lunii</Link>.</p>
        ) : (
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left"><th className="p-2">Obiectiv</th><th className="p-2">Estimat</th><th className="p-2">Lucrat</th><th className="p-2">Activități</th><th className="p-2">Stare</th></tr></thead>
            <tbody>
              {objectives.map((o) => (
                <tr key={o.id} className="border-b last:border-0">
                  <td className="p-2">{o.kind === "extension" && <Badge variant="secondary" className="mr-2">Extindere</Badge>}{o.title}<span className="text-xs text-muted-foreground"> · {o.group}</span></td>
                  <td className="p-2 whitespace-nowrap">{o.est_hours != null ? `${o.est_hours}h` : "—"}</td>
                  <td className="p-2 whitespace-nowrap">{formatMinutes(perObjective.get(o.id) ?? 0)}</td>
                  <td className="p-2">{entryCount(o.id)}</td>
                  <td className="p-2">{o.done ? <Badge variant="secondary">realizat</Badge> : entryCount(o.id) === 0 ? <Badge variant="destructive">neînceput</Badge> : "în lucru"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Activitate individuală</h2>
        {(canAdd || writer) && (
          <div className="rounded-xl border bg-card p-4">
            <h3 className="mb-3 font-medium">Adaugă o activitate</h3>
            <EntryForm departmentId={departmentId} period={period} objectives={objectiveOptions} otherDepartments={otherOptions} members={writer ? list : undefined} />
          </div>
        )}
        {members.length === 0 && <p className="text-sm text-muted-foreground">Nicio activitate trecută încă.</p>}
        {members.map((id) => (
          <div key={id} className="space-y-3 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">{nameOf(id)} <span className="font-normal text-muted-foreground">· total {formatMinutes(perMember.get(id) ?? 0)}</span></h3>
            {(Object.keys(SECTIONS) as Section[]).map((s) => {
              const mine = entries.filter((e) => e.member_id === id && e.section === s);
              if (mine.length === 0) return null;
              return (
                <div key={s} className="space-y-1 text-sm">
                  <p className="font-medium">{s}. {SECTIONS[s]}</p>
                  {([1, 2] as const).map((h) => {
                    const part = mine.filter((e) => halfOfMonth(e.entry_date) === h);
                    return part.length === 0 ? null : (
                      <div key={h} className="pl-3">
                        <p className="text-xs text-muted-foreground">{h === 1 ? "1–15" : "16–30/31"}</p>
                        <ul className="list-disc space-y-1 pl-5">{part.map((e) => <EntryItem key={e.id} e={e} />)}</ul>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ))}
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Evenimente neprevăzute</h2>
        {events.length === 0 && <p className="text-sm text-muted-foreground">Niciun eveniment neprevăzut notat.</p>}
        <ul className="space-y-2 text-sm">
          {events.map((ev) => (
            <li key={ev.id} className="space-y-1">
              <p>
                <b>{ev.title}</b>
                {ev.event_date && <span className="text-muted-foreground"> · {formatDate(ev.event_date)}</span>}
                {ev.hours != null && <span className="text-muted-foreground"> · {ev.hours}h</span>}
              </p>
              {ev.description && <p className="whitespace-pre-wrap text-muted-foreground">{ev.description}</p>}
              {writer && (
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton confirmText="Ștergi?" action={deleteEvent.bind(null, ev.id)}>Șterge</ActionButton>
                  <details>
                    <summary className="cursor-pointer text-xs text-primary">Editează</summary>
                    <div className="mt-2 max-w-xl"><EventForm departmentId={departmentId} period={period} ev={ev} /></div>
                  </details>
                </div>
              )}
            </li>
          ))}
        </ul>
        {writer && (
          <details className="rounded-lg border border-dashed p-3">
            <summary className="cursor-pointer text-sm font-medium text-primary">Adaugă eveniment neprevăzut</summary>
            <div className="mt-3 max-w-xl"><EventForm departmentId={departmentId} period={period} /></div>
          </details>
        )}
      </section>
    </div>
  );
}

function Check({ ok, text }: { ok: boolean; text: string }) {
  return <li className={ok ? "text-success" : "text-destructive"}>{ok ? "✓" : "✗"} {text}</li>;
}
const Sub = ({ children }: { children: React.ReactNode }) => <li className="pl-5 text-xs text-muted-foreground">{children}</li>;

function EventForm({ departmentId, period, ev }: { departmentId: number; period: string; ev?: Ev }) {
  return (
    <ActionForm action={saveEvent} submitLabel={ev ? "Salvează" : "Adaugă"} keep={!!ev} className="grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="departmentId" value={departmentId} />
      <input type="hidden" name="period" value={period} />
      {ev && <input type="hidden" name="id" value={ev.id} />}
      <Input className="sm:col-span-2" name="title" required maxLength={200} placeholder="Ce s-a întâmplat" defaultValue={ev?.title ?? ""} />
      <DatePicker name="eventDate" aria-label="Data" defaultValue={ev?.event_date ?? ""} />
      <Input name="hours" type="number" step="0.5" min="0" placeholder="Ore consumate" defaultValue={ev?.hours ?? ""} />
      <textarea name="description" rows={3} maxLength={3000} placeholder="Impact și cum a fost rezolvat" defaultValue={ev?.description ?? ""} className={`${fieldClass} sm:col-span-2`} />
    </ActionForm>
  );
}
