import { getConfig } from "../src/config.js";
import { closePools, getAppPool } from "../src/db/pool.js";

async function main(): Promise<void> {
  getConfig();
  const pool = getAppPool();
  const res = await pool.query<{
    n: string;
    avg_usd: string;
    avg_latency_ms: string;
  }>(
    `SELECT COUNT(*)::text AS n,
            COALESCE(AVG(estimated_usd), 0)::text AS avg_usd,
            COALESCE(AVG(latency_ms), 0)::text AS avg_latency_ms
     FROM cost_events`,
  );
  const row = res.rows[0]!;
  console.log(
    JSON.stringify(
      {
        events: Number(row.n),
        avgEstimatedUsd: Number(row.avg_usd),
        avgLatencyMs: Number(row.avg_latency_ms),
      },
      null,
      2,
    ),
  );
  await closePools();
}

main().catch(async (err) => {
  console.error(err);
  await closePools();
  process.exit(1);
});
