import { getConfig } from "../src/config.js";
import { closePools } from "../src/db/pool.js";
import { createEmbedder } from "../src/ingestion/embedder.js";
import { ingestCorpus } from "../src/ingestion/ingest.js";

async function main(): Promise<void> {
  const cfg = getConfig();
  const embedder = createEmbedder();
  console.log(`Ingesting with embedder=${embedder.name}`);
  const result = await ingestCorpus(cfg.CORPUS_DIR, embedder);
  console.log(result);
  await closePools();
}

main().catch(async (err) => {
  console.error(err);
  await closePools();
  process.exit(1);
});
