import { z } from "zod";

export const understoodQuerySchema = z.object({
  lang: z.enum(["en", "ms"]),
  retrievalQuery: z.string().min(1),
  originalQuery: z.string().min(1),
});

export type UnderstoodQuery = z.infer<typeof understoodQuerySchema>;

/**
 * Pass-through seam. Phase 6: detect language and rewrite to English for keyword search.
 */
export async function understandQuery(query: string): Promise<UnderstoodQuery> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new Error("query must not be empty");
  }
  return understoodQuerySchema.parse({
    lang: "en",
    retrievalQuery: trimmed,
    originalQuery: trimmed,
  });
}
