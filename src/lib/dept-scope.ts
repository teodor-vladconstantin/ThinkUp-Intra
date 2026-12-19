import "server-only";
import { fillMissingNames, type Profile } from "@/lib/auth";
import { isCd } from "@/lib/permissions";
import type { createUserClient } from "@/lib/supabase/server";

type Db = ReturnType<typeof createUserClient>;

// Which department a page shows: the CD (and superadmin) pick any with ?dept=, everyone else only their own.
export async function resolveDepartment(db: Db, me: Profile, raw: unknown) {
  const { data } = await db.from("departments").select("id, name").order("id");
  const all = data ?? [];
  const departments = isCd(me) ? all : all.filter((d) => d.id === me.departmentId);
  const asked = Number(raw);
  const departmentId =
    departments.find((d) => d.id === asked)?.id ?? departments.find((d) => d.id === me.departmentId)?.id ?? departments[0]?.id ?? null;
  return { departments, departmentId };
}

// Active members of a department, as select options.
export async function deptPeople(db: Db, departmentId: number) {
  const { data } = await db.from("profiles").select("clerk_id, full_name").eq("department_id", departmentId).eq("is_active", true).order("full_name");
  const rows = data ?? [];
  await fillMissingNames(rows);
  return rows.map((p) => ({ value: p.clerk_id, label: p.full_name ?? p.clerk_id }));
}
