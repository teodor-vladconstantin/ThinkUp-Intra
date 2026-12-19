import Link from "next/link";
import { redirect } from "next/navigation";
import { Pagination } from "@/components/pagination";
import { SectionLabel } from "@/components/section-label";
import { Button } from "@/components/ui/button";
import { describeLog, ENTITY_LABELS, type LogRow } from "@/lib/activity";
import { requireProfile } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { DEFAULT_PAGE_SIZE, pageRange, parsePage } from "@/lib/pagination";
import { createUserClient } from "@/lib/supabase/server";

// "Tot ce mișcă": the audit log (activity_log) for the superadmin, newest first, filterable by what changed.
export default async function ActivityPage(props: PageProps<"/admin/activity">) {
  const me = await requireProfile();
  if (!me?.isSuperadmin) redirect("/dashboard");
  const sp = await props.searchParams;
  const page = parsePage(sp.page);
  const entity = typeof sp.entity === "string" && sp.entity in ENTITY_LABELS ? sp.entity : "";
  const { from, to } = pageRange(page);

  const db = createUserClient();
  let q = db.from("activity_log").select("id, actor_id, entity, entity_id, action, diff, created_at", { count: "exact" }).order("id", { ascending: false }).range(from, to);
  if (entity) q = q.eq("entity", entity);
  const { data, count } = await q;
  const rows = (data ?? []) as unknown as LogRow[];
  const ids = [...new Set(rows.map((r) => r.actor_id).filter(Boolean) as string[])];
  const { data: actors } = ids.length ? await db.from("profiles").select("clerk_id, full_name").in("clerk_id", ids) : { data: [] };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <SectionLabel>Superadmin</SectionLabel>
        <h1 className="text-2xl font-semibold">Jurnal de activitate</h1>
        <div className="flex flex-wrap gap-1">
          <Button asChild size="sm" variant={entity ? "outline" : "default"} className="rounded-full"><Link href="/admin/activity">Tot</Link></Button>
          {Object.entries(ENTITY_LABELS).map(([k, l]) => (
            <Button key={k} asChild size="sm" variant={entity === k ? "default" : "outline"} className="rounded-full"><Link href={`/admin/activity?entity=${k}`}>{l}</Link></Button>
          ))}
        </div>
      </div>
      <Pagination basePath="/admin/activity" page={page} pageSize={DEFAULT_PAGE_SIZE} total={count ?? 0} params={entity ? { entity } : {}} label="evenimente" />
      <ul className="divide-y rounded-xl border bg-card text-sm">
        {rows.map((r) => {
          const x = describeLog(r);
          const who = actors?.find((a) => a.clerk_id === r.actor_id)?.full_name ?? "sistem";
          return (
            <li key={r.id} className="p-3">
              <b>{who}</b> {x.verb} {x.what} {x.href ? <Link href={x.href} className="text-primary hover:underline">{x.title || "deschide"}</Link> : <i>{x.title}</i>}
              <span className="ml-2 text-xs text-muted-foreground">{formatDateTime(r.created_at)}</span>
            </li>
          );
        })}
        {rows.length === 0 && <li className="p-3 text-muted-foreground">Nimic încă.</li>}
      </ul>
    </div>
  );
}
