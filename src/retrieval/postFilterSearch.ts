import type { Role } from "../config.js";
import { withEvalClient } from "../db/pool.js";
import { createEmbedder } from "../ingestion/embedder.js";
import { understandQuery } from "../query/understand.js";
import {
  retrievalHitSchema,
  type RetrievalHit,
  type SearchOptions,
} from "./types.js";

function toVectorLiteral(vec: number[]): string {
  return `[${vec.join(",")}]`;
}

/**
 * INSECURE ablation baseline: rank without role predicates (aegis_eval),
 * then filter allowed_roles in application code. Never wire to the public API.
 */
const UNFILTERED_HYBRID_SQL = `
WITH dense AS (
  SELECT c.id, c.document_id, c.content, c.allowed_roles, d.title,
         ROW_NUMBER() OVER (ORDER BY c.embedding <=> $1::vector) AS rnk
  FROM chunks c
  JOIN documents d ON d.id = c.document_id
  ORDER BY c.embedding <=> $1::vector
  LIMIT $2
),
kw AS (
  SELECT c.id, c.document_id, c.content, c.allowed_roles, d.title,
         ROW_NUMBER() OVER (
           ORDER BY ts_rank(c.tsv, websearch_to_tsquery('simple', $3)) DESC
         ) AS rnk
  FROM chunks c
  JOIN documents d ON d.id = c.document_id
  WHERE c.tsv @@ websearch_to_tsquery('simple', $3)
  ORDER BY ts_rank(c.tsv, websearch_to_tsquery('simple', $3)) DESC
  LIMIT $2
),
fused AS (
  SELECT
    COALESCE(dense.id, kw.id) AS id,
    COALESCE(dense.document_id, kw.document_id) AS document_id,
    COALESCE(dense.content, kw.content) AS content,
    COALESCE(dense.allowed_roles, kw.allowed_roles) AS allowed_roles,
    COALESCE(dense.title, kw.title) AS title,
    COALESCE(1.0 / ($4 + dense.rnk), 0) + COALESCE(1.0 / ($4 + kw.rnk), 0) AS score,
    dense.rnk AS dense_rank,
    kw.rnk AS keyword_rank
  FROM dense
  FULL OUTER JOIN kw ON dense.id = kw.id
)
SELECT id, document_id, title, content, score, dense_rank, keyword_rank, allowed_roles
FROM fused
ORDER BY score DESC
LIMIT $5
`;

export type PostFilterResult = {
  /** Hits after application role filter (what a naive API might return). */
  filtered: RetrievalHit[];
  /** Unfiltered hybrid hits — used to detect intermediate leakage. */
  unfiltered: RetrievalHit[];
};

export async function postFilterSearch(
  query: string,
  roles: readonly Role[],
  options: SearchOptions = {},
): Promise<PostFilterResult> {
  const understood = await understandQuery(query);
  const embedder = createEmbedder();
  const queryVec = await embedder.embedQuery(understood.retrievalQuery);
  const candidateLimit = options.candidateLimit ?? 40;
  const rrfK = options.rrfK ?? 60;
  // Pull a wider window before filtering so restricted docs can appear.
  const preK = Math.max(options.k ?? 5, 20);

  const unfiltered = await withEvalClient(async (client) => {
    const res = await client.query<{
      id: string;
      document_id: string;
      title: string;
      content: string;
      score: number;
      dense_rank: number | null;
      keyword_rank: number | null;
      allowed_roles: string[];
    }>(UNFILTERED_HYBRID_SQL, [
      toVectorLiteral(queryVec),
      candidateLimit,
      understood.retrievalQuery,
      rrfK,
      preK,
    ]);
    return res.rows.map((row) =>
      retrievalHitSchema.parse({
        chunkId: row.id,
        documentId: row.document_id,
        title: row.title,
        content: row.content,
        score: Number(row.score),
        denseRank: row.dense_rank == null ? null : Number(row.dense_rank),
        keywordRank:
          row.keyword_rank == null ? null : Number(row.keyword_rank),
        allowedRoles: row.allowed_roles,
      }),
    );
  });

  const roleSet = new Set(roles);
  const filtered = unfiltered
    .filter((h) => h.allowedRoles.some((r) => roleSet.has(r as Role)))
    .slice(0, options.k ?? 5);

  return { filtered, unfiltered };
}
