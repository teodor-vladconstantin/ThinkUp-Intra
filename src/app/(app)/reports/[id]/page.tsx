import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { ActionButton } from "@/components/platform/controls";
import { FillForm } from "@/components/reports/fill-form";
import { SectionLabel } from "@/components/section-label";
import { Button } from "@/components/ui/button";
import { requireProfile } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { canFillReports, canManageReports } from "@/lib/permissions";
import { departmentMeetings } from "@/lib/report-meetings";
import { fieldsSchema, formatAnswer, reportPeriod, summarize, type Answer, type MeetingSnapshot } from "@/lib/reports";
import { createUserClient } from "@/lib/supabase/server";
import { deleteReport, setReportFormOpen } from "../actions";

type Response = {
  id: string;
  answers: Record<string, Answer>;
  meetings: MeetingSnapshot[];
  period: string | null;
  created_at: string;
  updated_at: string;
  author: { full_name: string | null } | null;
  department: { name: string } | null;
};

const monthLabel = (period: string) => new Date(`${period}T12:00:00Z`).toLocaleDateString("ro-RO", { month: "long", year: "numeric", timeZone: "UTC" });

function Meetings({ meetings }: { meetings: MeetingSnapshot[] }) {
  if (meetings.length === 0) return <p className="text-sm text-muted-foreground">Nicio ședință de departament notată în luna asta.</p>;
  return (
    <ul className="space-y-3 text-sm">
      {meetings.map((m, i) => (
        <li key={i}>
          <p className="font-medium">
            {m.title} <span className="font-normal text-muted-foreground">· {formatDate(m.held_at)}</span>
          </p>
          {m.minutes && <p className="whitespace-pre-wrap text-muted-foreground">{m.minutes}</p>}
          {m.decisions.length > 0 && (
            <ul className="list-disc pl-5">
              {m.decisions.map((d, j) => (
                <li key={j}>{d}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function ReportFormPage(props: PageProps<"/reports/[id]">) {
  const me = await requireProfile();
  if (!me) redirect("/sign-in");
  const id = z.uuid().safeParse((await props.params).id);
  if (!id.success) notFound();

  const db = createUserClient();
  const { data: form } = await db.from("report_forms").select("id, title, description, fields, is_open").eq("id", id.data).maybeSingle();
  const fields = fieldsSchema.safeParse(form?.fields);
  if (!form || !fields.success) notFound();
  const manage = canManageReports(me);
  const period = reportPeriod();

  // CD: every report. A mentor: only their department's report of this month, which they edit all month.
  const { data } = manage
    ? await db
        .from("report_responses")
        .select("id, answers, meetings, period, created_at, updated_at, author:profiles!submitted_by(full_name), department:departments(name)")
        .eq("form_id", form.id)
        .order("period", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
    : { data: [] };
  const responses = (data ?? []) as unknown as Response[];

  const mine =
    canFillReports(me) && me.departmentId !== null
      ? {
          existing: (
            await db.from("report_responses").select("id, answers").eq("form_id", form.id).eq("department_id", me.departmentId).eq("period", period).maybeSingle()
          ).data as { id: string; answers: Record<string, Answer> } | null,
          meetings: await departmentMeetings(db, me.departmentId, period),
        }
      : null;

  const editId = z.uuid().safeParse((await props.searchParams).edit);
  const editing = manage && editId.success ? responses.find((r) => r.id === editId.data) : undefined;
  const stats = manage ? summarize(fields.data, responses.map((r) => r.answers)) : [];
  const thisMonth = responses.filter((r) => r.period === period).length;
  const byMonth = [...Map.groupBy(responses.filter((r) => r.period), (r) => r.period!)].map(([p, rs]) => `${monthLabel(p)}: ${rs.length}`);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-3">
          <SectionLabel>Rapoarte</SectionLabel>
          <h1 className="text-2xl font-semibold">{form.title}</h1>
          {form.description && <p className="text-sm text-muted-foreground">{form.description}</p>}
        </div>
        {manage && (
          <form action={setReportFormOpen}>
            <input type="hidden" name="id" value={form.id} />
            <input type="hidden" name="open" value={form.is_open ? "0" : "1"} />
            <Button type="submit" variant="outline">{form.is_open ? "Închide formularul" : "Redeschide formularul"}</Button>
          </form>
        )}
      </div>

      {mine && form.is_open && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Raportul departamentului · {monthLabel(period)}</h2>
          <p className="text-sm text-muted-foreground">
            Un singur raport pe lună pentru departamentul tău; îl poți modifica oricând în luna asta. Ședințele de mai jos se adaugă automat la fiecare salvare.
          </p>
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <h3 className="font-medium">Ședințe din {monthLabel(period)}</h3>
            <Meetings meetings={mine.meetings} />
          </div>
          <FillForm formId={form.id} fields={fields.data} answers={mine.existing?.answers} />
        </section>
      )}

      {manage && editing && (
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              Editezi raportul {editing.department?.name ?? editing.author?.full_name ?? ""} {editing.period && `· ${monthLabel(editing.period)}`}
            </h2>
            <Button asChild variant="outline" size="sm">
              <Link href={`/reports/${form.id}`}>Închide</Link>
            </Button>
          </div>
          <FillForm key={editing.id} formId={form.id} fields={fields.data} answers={editing.answers} responseId={editing.id} />
        </section>
      )}

      {manage && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Statistici</h2>
          {responses.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nicio dată încă.</p>
          ) : (
            <div className="space-y-3 rounded-xl border bg-card p-4 text-sm">
              <p>
                <span className="font-medium">{responses.length}</span> rapoarte în total · <span className="font-medium">{thisMonth}</span> în {monthLabel(period)}
                {byMonth.length > 0 && <span className="text-muted-foreground"> ({byMonth.join(" · ")})</span>}
              </p>
              <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                {stats.map((s) => (
                  <li key={s.field.id}>
                    <span className="font-medium">{s.field.label}</span> <span className="text-muted-foreground">({s.answered}/{responses.length} răspunsuri)</span>
                    {s.avg !== undefined && (
                      <p>
                        medie {s.avg.toFixed(1)}
                        {s.field.type === "number" && ` · total ${s.sum}`}
                      </p>
                    )}
                    {s.counts && s.counts.length > 0 && <p>{s.counts.map(([k, n]) => `${k}: ${n}`).join(" · ")}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h2 className="pt-2 text-lg font-semibold">Rapoarte ({responses.length})</h2>
          {responses.length === 0 ? (
            <p className="text-sm text-muted-foreground">Niciun raport încă.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="p-2">Departament</th>
                    <th className="p-2">Luna</th>
                    <th className="p-2">Actualizat</th>
                    {fields.data.map((f) => (
                      <th key={f.id} className="p-2">{f.label}</th>
                    ))}
                    <th className="p-2">Ședințe</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {responses.map((r) => (
                    <tr key={r.id} className="border-b align-top last:border-0">
                      <td className="p-2 whitespace-nowrap">{r.department?.name ?? r.author?.full_name ?? "—"}</td>
                      <td className="p-2 whitespace-nowrap">{r.period ? monthLabel(r.period) : formatDate(r.created_at)}</td>
                      <td className="p-2 whitespace-nowrap">{formatDate(r.updated_at)}</td>
                      {fields.data.map((f) => (
                        <td key={f.id} className="p-2 whitespace-pre-wrap">{formatAnswer(r.answers[f.id])}</td>
                      ))}
                      <td className="p-2">
                        {r.meetings.length === 0 ? (
                          "—"
                        ) : (
                          <details>
                            <summary className="cursor-pointer text-primary">{r.meetings.length}</summary>
                            <div className="mt-2 min-w-64">
                              <Meetings meetings={r.meetings} />
                            </div>
                          </details>
                        )}
                      </td>
                      <td className="p-2 whitespace-nowrap">
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/reports/${form.id}?edit=${r.id}`}>Editează</Link>
                        </Button>
                        <ActionButton action={deleteReport.bind(null, r.id)} confirmText="Ștergi?">
                          Șterge
                        </ActionButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
