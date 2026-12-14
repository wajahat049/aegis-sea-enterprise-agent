import type pg from "pg";
import type { Role } from "../config.js";
import { withRoles } from "../db/pool.js";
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

const HYBRID_SQL = `
WITH dense AS (
  SELECT c.id, c.document_id, c.content, c.allowed_roles, d.title,
         ROW_NUMBER() OVER (ORDER BY c.embedding <=> $1::vector) AS rnk
  FROM chunks c
  JOIN documents d ON d.id = c.document_id
  WHERE c.allowed_roles && $2::text[]
  ORDER BY c.embedding <=> $1::vector
  LIMIT $3
),
kw AS (
  SELECT c.id, c.document_id, c.content, c.allowed_roles, d.title,
         ROW_NUMBER() OVER (
           ORDER BY ts_rank(c.tsv, websearch_to_tsquery('simple', $4)) DESC
         ) AS rnk
  FROM chunks c
  JOIN documents d ON d.id = c.document_id
  WHERE c.allowed_roles && $2::text[]
    AND c.tsv @@ websearch_to_tsquery('simple', $4)
  ORDER BY ts_rank(c.tsv, websearch_to_tsquery('simple', $4)) DESC
  LIMIT $3
),
fused AS (
  SELECT
    COALESCE(dense.id, kw.id) AS id,
    COALESCE(dense.document_id, kw.document_id) AS document_id,
    COALESCE(dense.content, kw.content) AS content,
    COALESCE(dense.allowed_roles, kw.allowed_roles) AS allowed_roles,
    COALESCE(dense.title, kw.title) AS title,
    COALESCE(1.0 / ($5 + dense.rnk), 0) + COALESCE(1.0 / ($5 + kw.rnk), 0) AS score,
    dense.rnk AS dense_rank,
    kw.rnk AS keyword_rank
  FROM dense
  FULL OUTER JOIN kw ON dense.id = kw.id
)
SELECT id, document_id, title, content, score, dense_rank, keyword_rank, allowed_roles
FROM fused
ORDER BY score DESC
LIMIT $6
`;

export async function hybridSearchOnClient(
  client: pg.PoolClient,
  queryVec: number[],
  retrievalQuery: string,
  roles: readonly Role[],
  options: SearchOptions = {},
): Promise<RetrievalHit[]> {
  const candidateLimit = options.candidateLimit ?? 40;
  const rrfK = options.rrfK ?? 60;
  const k = options.k ?? 5;

  const res = await client.query<{
    id: string;
    document_id: string;
    title: string;
    content: string;
    score: number;
    dense_rank: number | null;
    keyword_rank: number | null;
    allowed_roles: string[];
  }>(HYBRID_SQL, [
    toVectorLiteral(queryVec),
    roles as string[],
    candidateLimit,
    retrievalQuery,
    rrfK,
    k,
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
}

export async function hybridSearch(
  query: string,
  roles: readonly Role[],
  options: SearchOptions = {},
): Promise<RetrievalHit[]> {
  const understood = await understandQuery(query);
  const embedder = createEmbedder();
  const queryVec = await embedder.embedQuery(understood.retrievalQuery);

  return withRoles(roles, (client) =>
    hybridSearchOnClient(
      client,
      queryVec,
      understood.retrievalQuery,
      roles,
      options,
    ),
  );
}
