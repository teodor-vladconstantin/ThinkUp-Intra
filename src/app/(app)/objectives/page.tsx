import { redirect } from "next/navigation";
import { GroupForm, ObjectiveForm, PlanMetaForm, StepForm, type Person } from "@/components/objectives/forms";
import { MonthNav } from "@/components/month-nav";
import { ActionButton } from "@/components/platform/controls";
import { SectionLabel } from "@/components/section-label";
import { Badge } from "@/components/ui/badge";
import { requireProfile } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { deptPeople, resolveDepartment } from "@/lib/dept-scope";
import { monthLabel, periodParam } from "@/lib/monthly-report";
import { canWriteDeptPlan } from "@/lib/permissions";
import { createUserClient } from "@/lib/supabase/server";
import { createPlan, deleteItem, deletePlan, toggleDone } from "./actions";

type Step = { id: string; parent_id: string | null; title: string; est_hours: number | null; deadline: string | null; responsible_id: string | null; done: boolean; position: number };
type Objective = {
  id: string;
  kind: "objective" | "extension";
  extension_type: "improvement" | "new" | null;
  title: string;
  deadline: string | null;
  est_hours: number | null;
  responsible_id: string | null;
  done: boolean;
  objective_steps: Step[];
};
type Group = { id: string; name: string; responsible_id: string | null; position: number; objectives: Objective[] };

const byDeadline = <T extends { deadline: string | null }>(a: T, b: T) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999");
const letters = "abcdefghijklmnopqrstuvwxyz";
const roman = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv", "xvi", "xvii", "xviii", "xix", "xx"];

export default async function ObjectivesPage(props: PageProps<"/objectives">) {
  const me = await requireProfile();
  if (!me) redirect("/sign-in");
  const sp = await props.searchParams;
  const period = periodParam(sp.period);
  const db = createUserClient();
  const { departments, departmentId } = await resolveDepartment(db, me, sp.dept);
  if (departmentId === null) redirect("/dashboard");
  const writable = canWriteDeptPlan(me, departmentId);

  const { data: plan } = await db.from("objective_plans").select("id, due_date, reviewed").eq("department_id", departmentId).eq("period", period).maybeSingle();
  const list = await deptPeople(db, departmentId);
  const name = (id: string | null) => list.find((p) => p.value === id)?.label;

  const { data: groupRows } = plan
    ? await db
        .from("objective_groups")
        .select(
          "id, name, responsible_id, position, objectives(id, kind, extension_type, title, deadline, est_hours, responsible_id, done, objective_steps(id, parent_id, title, est_hours, deadline, responsible_id, done, position))",
        )
        .eq("plan_id", plan.id)
        .order("position")
        .order("name")
    : { data: [] };
  const groups = (groupRows ?? []) as unknown as Group[];
  const all = groups.flatMap((g) => g.objectives);
  const main = all.filter((o) => o.kind === "objective");
  const extensions = all.filter((o) => o.kind === "extension");

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <SectionLabel>Obiective</SectionLabel>
        <h1 className="text-2xl font-semibold">Obiective · {departments.find((d) => d.id === departmentId)?.name}</h1>
        <MonthNav basePath="/objectives" period={period} departments={departments} departmentId={departmentId} />
      </div>

      {!plan ? (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Niciun plan de obiective pentru {monthLabel(period)}.</p>
          {writable && <ActionButton variant="outline" action={createPlan.bind(null, departmentId, period)}>Creează planul lunii</ActionButton>}
        </div>
      ) : (
        <>
          <div className="space-y-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Badge variant="secondary">{main.filter((o) => o.done).length}/{main.length} obiective realizate</Badge>
              {plan.due_date && <span>Până la data de: <b>{formatDate(plan.due_date)}</b></span>}
              {plan.reviewed && <span>Revizuit la: <b>{plan.reviewed}</b></span>}
              {extensions.length < 3 && <Badge variant="destructive">Extindere: {extensions.length}/3 (minimum 3)</Badge>}
              {writable && <ActionButton confirmText="Ștergi tot planul?" action={deletePlan.bind(null, plan.id)}>Șterge planul</ActionButton>}
            </div>
            {writable && <PlanMetaForm plan={plan} />}
          </div>

          <h2 className="text-lg font-semibold">Obiective</h2>
          {groups.map((g, gi) => (
            <Section key={g.id} title={`${String.fromCharCode(65 + gi)}. ${g.name}`} sub={name(g.responsible_id)}
              actions={writable && (
                <>
                  <details><summary className="cursor-pointer text-sm text-primary">Editează</summary><div className="mt-2"><GroupForm planId={plan.id} group={g} list={list} /></div></details>
                  <ActionButton confirmText="Ștergi grupul și tot ce conține?" action={deleteItem.bind(null, "group", g.id)}>Șterge</ActionButton>
                </>
              )}>
              <ul className="space-y-3">
                {g.objectives.filter((o) => o.kind === "objective").sort(byDeadline).map((o, i) => (
                  <ObjectiveRow key={o.id} o={o} n={`${i + 1}.`} groupId={g.id} list={list} writable={writable} name={name} />
                ))}
              </ul>
              {writable && <AddBox label="Adaugă obiectiv"><ObjectiveForm groupId={g.id} kind="objective" list={list} /></AddBox>}
            </Section>
          ))}
          {writable && <AddBox label="Adaugă subdepartament / categorie"><GroupForm planId={plan.id} list={list} /></AddBox>}

          <h2 className="pt-2 text-lg font-semibold">Extindere (min. 3)</h2>
          {groups.length === 0 ? (
            <p className="text-sm text-muted-foreground">Adaugă mai întâi un subdepartament.</p>
          ) : (
            groups.map((g, gi) => (
              <Section key={g.id} title={`${String.fromCharCode(65 + gi)}. ${g.name}`} sub={undefined}>
                <ul className="space-y-3">
                  {g.objectives.filter((o) => o.kind === "extension").sort(byDeadline).map((o, i) => (
                    <ObjectiveRow key={o.id} o={o} n={`${i + 1}.`} groupId={g.id} list={list} writable={writable} name={name} />
                  ))}
                </ul>
                {writable && <AddBox label="Adaugă extindere"><ObjectiveForm groupId={g.id} kind="extension" list={list} /></AddBox>}
              </Section>
            ))
          )}
        </>
      )}
    </div>
  );
}

function Section({ title, sub, actions, children }: { title: string; sub?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {title} {sub && <span className="font-normal text-muted-foreground">· @{sub}</span>}
        </h3>
        <div className="flex items-center gap-2">{actions}</div>
      </div>
      {children}
    </section>
  );
}

function AddBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="rounded-lg border border-dashed p-3">
      <summary className="cursor-pointer text-sm font-medium text-primary">{label}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function meta(x: { deadline: string | null; est_hours: number | null; responsible_id: string | null }, name: (id: string | null) => string | undefined) {
  return [x.est_hours != null && `${x.est_hours}h`, x.deadline && formatDate(x.deadline), name(x.responsible_id) && `@${name(x.responsible_id)}`].filter(Boolean).join(" · ");
}

function ObjectiveRow({ o, n, groupId, list, writable, name }: { o: Objective; n: string; groupId: string; list: Person[]; writable: boolean; name: (id: string | null) => string | undefined }) {
  const top = o.objective_steps.filter((s) => !s.parent_id).sort(byDeadline);
  return (
    <li className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={o.done ? "text-muted-foreground line-through" : "font-medium"}>
          {n} {o.title}
          {o.extension_type && <Badge variant="secondary" className="ml-2">{o.extension_type === "new" ? "Nou" : "Îmbunătățire"}</Badge>}
          <span className="ml-2 text-xs font-normal text-muted-foreground">{meta(o, name)}</span>
        </p>
        {writable && (
          <span className="flex items-center gap-1">
            <ActionButton variant="outline" action={toggleDone.bind(null, "objective", o.id, !o.done)}>{o.done ? "Redeschide" : "Realizat"}</ActionButton>
            <ActionButton confirmText="Ștergi?" action={deleteItem.bind(null, "objective", o.id)}>Șterge</ActionButton>
          </span>
        )}
      </div>

      {top.length > 0 && (
        <ol className="space-y-1 pl-4 text-sm">
          {top.map((s, i) => (
            <StepRow key={s.id} s={s} label={`${letters[i] ?? i + 1}.`} objective={o} list={list} writable={writable} name={name}>
              {o.objective_steps.filter((c) => c.parent_id === s.id).sort(byDeadline).map((c, j) => (
                <StepRow key={c.id} s={c} label={`${roman[j] ?? j + 1}.`} objective={o} list={list} writable={writable} name={name} />
              ))}
            </StepRow>
          ))}
        </ol>
      )}

      {writable && (
        <div className="flex flex-wrap gap-4 text-sm">
          <details><summary className="cursor-pointer text-primary">Editează</summary><div className="mt-2"><ObjectiveForm groupId={groupId} kind={o.kind} objective={o} list={list} /></div></details>
          <details><summary className="cursor-pointer text-primary">Adaugă pas</summary><div className="mt-2"><StepForm objectiveId={o.id} list={list} /></div></details>
        </div>
      )}
    </li>
  );
}

function StepRow({ s, label, objective, list, writable, name, children }: { s: Step; label: string; objective: Objective; list: Person[]; writable: boolean; name: (id: string | null) => string | undefined; children?: React.ReactNode }) {
  return (
    <li className="list-none">
      <div className="flex flex-wrap items-center gap-2">
        <span className={s.done ? "text-muted-foreground line-through" : ""}>
          {label} {s.title} <span className="text-xs text-muted-foreground">{meta(s, name)}</span>
        </span>
        {writable && (
          <>
            <ActionButton action={toggleDone.bind(null, "step", s.id, !s.done)}>{s.done ? "↺" : "✓"}</ActionButton>
            <ActionButton confirmText="Ștergi?" action={deleteItem.bind(null, "step", s.id)}>Șterge</ActionButton>
            <details>
              <summary className="cursor-pointer text-xs text-primary">Editează</summary>
              <div className="mt-2 min-w-72"><StepForm objectiveId={objective.id} parentId={s.parent_id ?? undefined} step={s} list={list} /></div>
            </details>
            {!s.parent_id && (
              <details>
                <summary className="cursor-pointer text-xs text-primary">+ sub-pas</summary>
                <div className="mt-2 min-w-72"><StepForm objectiveId={objective.id} parentId={s.id} list={list} /></div>
              </details>
            )}
          </>
        )}
      </div>
      {children && <ol className="space-y-1 pl-6">{children}</ol>}
    </li>
  );
}
