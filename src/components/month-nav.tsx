import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { monthLabel, nextPeriod, periodQuery, prevPeriod } from "@/lib/monthly-report";

// Department pills + previous/next month, as plain links (state lives in the URL).
export function MonthNav({
  basePath,
  period,
  departments,
  departmentId,
}: {
  basePath: string;
  period: string;
  departments?: { id: number; name: string }[];
  departmentId: number | null;
}) {
  const href = (p: string, d: number | null) => `${basePath}?period=${periodQuery(p)}${d ? `&dept=${d}` : ""}`;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {departments && departments.length > 1 && (
        <div className="flex gap-1">
          {departments.map((d) => (
            <Button key={d.id} asChild size="sm" variant={d.id === departmentId ? "default" : "outline"} className="rounded-full">
              <Link href={href(period, d.id)}>{d.name}</Link>
            </Button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-1">
        <Button asChild size="icon" variant="outline" aria-label="Luna precedentă">
          <Link href={href(prevPeriod(period), departmentId)}>
            <ChevronLeft />
          </Link>
        </Button>
        <span className="min-w-36 text-center font-medium capitalize">{monthLabel(period)}</span>
        <Button asChild size="icon" variant="outline" aria-label="Luna următoare">
          <Link href={href(nextPeriod(period), departmentId)}>
            <ChevronRight />
          </Link>
        </Button>
      </div>
    </div>
  );
}
