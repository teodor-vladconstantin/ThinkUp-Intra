// Infographics with plain CSS: server-rendered, no chart library, no client JS.
import Link from "next/link";
import { cn } from "@/lib/utils";

export const COLORS = {
  primary: "var(--primary)",
  danger: "var(--destructive)",
  warn: "var(--warning)",
  ok: "var(--success)",
  mute: "var(--muted-foreground)",
};

export function Tile({ label, value, sub, tone = "primary", href }: { label: string; value: React.ReactNode; sub?: string; tone?: keyof typeof COLORS; href?: string }) {
  const body = (
    <div className="h-full rounded-xl border bg-card p-4" style={{ borderTop: `3px solid ${COLORS[tone]}` }}>
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
  return href ? <Link href={href} className="block transition hover:opacity-80">{body}</Link> : body;
}

export function Panel({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-3 rounded-xl border bg-card p-4", className)}>
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export type Bar = { label: string; value: number; display?: string; tone?: keyof typeof COLORS; href?: string };

export function BarList({ rows, max }: { rows: Bar[]; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nicio dată.</p>;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.label} className="space-y-1">
          <div className="flex justify-between gap-2">
            {r.href ? <Link href={r.href} className="hover:text-primary">{r.label}</Link> : <span>{r.label}</span>}
            <span className="font-medium">{r.display ?? r.value}</span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full" style={{ width: `${Math.min(100, (r.value / top) * 100)}%`, background: COLORS[r.tone ?? "primary"] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export type Slice = { label: string; value: number; tone: keyof typeof COLORS };

export function Donut({ slices }: { slices: Slice[] }) {
  const total = slices.reduce((a, s) => a + s.value, 0);
  let acc = 0;
  const stops = slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const from = (acc / total) * 100;
      acc += s.value;
      return `${COLORS[s.tone]} ${from}% ${(acc / total) * 100}%`;
    });
  return (
    <div className="flex items-center gap-5">
      <div
        role="img"
        aria-label={slices.map((s) => `${s.label}: ${s.value}`).join(", ")}
        className="grid size-28 shrink-0 place-items-center rounded-full"
        style={{ background: total ? `conic-gradient(${stops.join(", ")})` : "var(--muted)" }}
      >
        <div className="grid size-16 place-items-center rounded-full bg-card text-lg font-semibold">{total}</div>
      </div>
      <ul className="space-y-1 text-sm">
        {slices.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span className="size-3 rounded-sm" style={{ background: COLORS[s.tone] }} /> {s.label}: <b>{s.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

// One horizontal bar split in parts (e.g. a department's tasks by status).
export function Stacked({ label, parts }: { label: string; parts: { value: number; tone: keyof typeof COLORS; title: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div className="space-y-1 text-sm">
      <div className="flex justify-between"><span>{label}</span><span className="font-medium">{total}</span></div>
      <div className="flex h-3 overflow-hidden rounded-full bg-muted">
        {parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.title} title={`${p.title}: ${p.value}`} style={{ width: `${(p.value / total) * 100}%`, background: COLORS[p.tone] }} />
        ))}
      </div>
    </div>
  );
}
