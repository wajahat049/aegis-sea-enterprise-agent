import pg from "pg";
import { getConfig, type Role } from "../config.js";

const { Pool } = pg;

let appPool: pg.Pool | null = null;
let ingestPool: pg.Pool | null = null;
let evalPool: pg.Pool | null = null;
let adminPool: pg.Pool | null = null;

function createPool(connectionString: string): pg.Pool {
  return new Pool({ connectionString, max: 10 });
}

export function getAdminPool(): pg.Pool {
  if (!adminPool) adminPool = createPool(getConfig().DATABASE_URL);
  return adminPool;
}

export function getAppPool(): pg.Pool {
  if (!appPool) appPool = createPool(getConfig().DATABASE_URL_APP);
  return appPool;
}

export function getIngestPool(): pg.Pool {
  if (!ingestPool) ingestPool = createPool(getConfig().DATABASE_URL_INGEST);
  return ingestPool;
}

export function getEvalPool(): pg.Pool {
  if (!evalPool) evalPool = createPool(getConfig().DATABASE_URL_EVAL);
  return evalPool;
}

export async function withRoles<T>(
  roles: readonly Role[],
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getAppPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(`SELECT set_config('app.roles', $1, true)`, [
      roles.join(","),
    ]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function withEvalClient<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getEvalPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function closePools(): Promise<void> {
  await Promise.all(
    [appPool, ingestPool, evalPool, adminPool]
      .filter(Boolean)
      .map((p) => p!.end()),
  );
  appPool = ingestPool = evalPool = adminPool = null;
}
