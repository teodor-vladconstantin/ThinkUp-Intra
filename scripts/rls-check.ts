// Runs SQL check files inside one transaction each, prints PASS/FAIL per check,
// then ROLLS BACK so no test fixture survives.
//
// Usage: bun run rls:check [path/to/check.sql]
// With no argument, every supabase/tests/*.sql file is run.
// Needs SUPABASE_DB_URL in .env.local (Bun loads it automatically). Use the
// "Session pooler" or direct connection string from Supabase -> Connect.
import { SQL } from "bun";
import { readdir } from "node:fs/promises";

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("SUPABASE_DB_URL is not set");
  process.exit(1);
}

type Row = { persona: string; check_name: string; expected: string; actual: string };

const db = new SQL(url);
const arg = process.argv[2];
let files: string[];

if (arg) {
  files = [arg];
} else {
  const dir = "supabase/tests";
  files = (await readdir(dir))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => `${dir}/${name}`);
}

class Rollback extends Error {}
const allRows: Array<Row & { file: string }> = [];

try {
  for (const file of files) {
    if (!(await Bun.file(file).exists())) {
      console.error(`RLS test file not found: ${file}`);
      process.exitCode = 1;
      break;
    }
    const script = await Bun.file(file).text();
    let rows: Row[] = [];
    try {
      await db.begin(async (tx) => {
        await tx.unsafe(script);
        rows = await tx`select persona, check_name, expected, actual from rls_results order by id`;
        throw new Rollback();
      });
    } catch (e) {
      if (!(e instanceof Rollback)) throw e;
    }
    allRows.push(...rows.map((row) => ({ ...row, file })));
  }
} finally {
  await db.close();
}

console.table(allRows.map((r) => ({
  file: r.file,
  persona: r.persona,
  check_name: r.check_name,
  expected: r.expected,
  actual: r.actual,
  result: r.expected === r.actual ? "PASS" : "FAIL",
})));
const failed = allRows.filter((r) => r.expected !== r.actual).length;
console.log(failed === 0 ? `All ${allRows.length} RLS checks passed across ${files.length} files.` : `${failed} of ${allRows.length} RLS checks FAILED.`);
process.exit(failed === 0 ? 0 : 1);
