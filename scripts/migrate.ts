import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { getConfig } from "../src/config.js";
import { closePools, getAdminPool } from "../src/db/pool.js";

async function main(): Promise<void> {
  getConfig();
  const dir = path.join(process.cwd(), "db", "migrations");
  const files = (await readdir(dir))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const pool = getAdminPool();
  for (const file of files) {
    const sql = await readFile(path.join(dir, file), "utf8");
    await pool.query(sql);
    console.log(`Applied ${file}`);
  }
  await closePools();
}

main().catch(async (err) => {
  console.error(err);
  await closePools();
  process.exit(1);
});
