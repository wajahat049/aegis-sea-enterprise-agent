import { config as loadDotenv } from "dotenv";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll } from "vitest";
import { getConfig, resetConfigCache } from "../../src/config.js";
import { closePools, getAdminPool } from "../../src/db/pool.js";
import { FakeEmbedder } from "../../src/ingestion/embedder.js";
import { ingestCorpus } from "../../src/ingestion/ingest.js";

loadDotenv();
process.env.EMBEDDER = "fake";
process.env.ANSWER_PROVIDER = "fake";
process.env.GUARDRAILS_MODE = "noop";
resetConfigCache();

let ready = false;

export async function ensureDbReady(): Promise<void> {
  if (ready) return;
  getConfig();
  const dir = path.join(process.cwd(), "db", "migrations");
  const files = (await readdir(dir))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const pool = getAdminPool();
  for (const file of files) {
    const sql = await readFile(path.join(dir, file), "utf8");
    await pool.query(sql);
  }
  await ingestCorpus(getConfig().CORPUS_DIR, new FakeEmbedder());
  ready = true;
}

beforeAll(async () => {
  await ensureDbReady();
});

export async function teardown(): Promise<void> {
  await closePools();
}
