import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { getConfig, type Role } from "../config.js";
import { getIngestPool } from "../db/pool.js";
import { chunkMarkdown } from "./chunker.js";
import { createEmbedder, type Embedder } from "./embedder.js";
import { parseDocumentMarkdown } from "./frontmatter.js";

function checksum(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function toVectorLiteral(vec: number[]): string {
  return `[${vec.join(",")}]`;
}

export async function ingestCorpus(
  corpusDir: string = getConfig().CORPUS_DIR,
  embedder: Embedder = createEmbedder(),
): Promise<{ upserted: number; skipped: number }> {
  const pool = getIngestPool();
  const files = (await readdir(corpusDir))
    .filter((f) => f.endsWith(".md"))
    .sort();

  let upserted = 0;
  let skipped = 0;

  for (const file of files) {
    const sourcePath = path.join(corpusDir, file);
    const raw = await readFile(sourcePath, "utf8");
    const sum = checksum(raw);
    const { frontmatter, body } = parseDocumentMarkdown(raw);

    const existing = await pool.query<{ checksum: string }>(
      `SELECT checksum FROM documents WHERE source_path = $1`,
      [sourcePath],
    );
    if (existing.rows[0]?.checksum === sum) {
      skipped += 1;
      continue;
    }

    const chunks = chunkMarkdown(body);
    const embeddings = await embedder.embedDocuments(chunks);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`DELETE FROM documents WHERE source_path = $1`, [
        sourcePath,
      ]);
      const doc = await client.query<{ id: string }>(
        `INSERT INTO documents (title, source_path, lang, department, allowed_roles, checksum)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [
          frontmatter.title,
          sourcePath,
          frontmatter.lang,
          frontmatter.department,
          frontmatter.allowed_roles as Role[],
          sum,
        ],
      );
      const documentId = doc.rows[0]!.id;
      for (let i = 0; i < chunks.length; i++) {
        await client.query(
          `INSERT INTO chunks
             (document_id, chunk_index, content, lang, department, allowed_roles, embedding)
           VALUES ($1, $2, $3, $4, $5, $6, $7::vector)`,
          [
            documentId,
            i,
            chunks[i],
            frontmatter.lang,
            frontmatter.department,
            frontmatter.allowed_roles as Role[],
            toVectorLiteral(embeddings[i]!),
          ],
        );
      }
      await client.query("COMMIT");
      upserted += 1;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  return { upserted, skipped };
}
