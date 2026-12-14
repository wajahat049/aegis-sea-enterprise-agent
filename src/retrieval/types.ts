import { z } from "zod";

export const retrievalHitSchema = z.object({
  chunkId: z.string().uuid(),
  documentId: z.string().uuid(),
  title: z.string(),
  content: z.string(),
  score: z.number(),
  denseRank: z.number().nullable(),
  keywordRank: z.number().nullable(),
  allowedRoles: z.array(z.string()),
});

export type RetrievalHit = z.infer<typeof retrievalHitSchema>;

export type SearchOptions = {
  k?: number;
  candidateLimit?: number;
  rrfK?: number;
};
