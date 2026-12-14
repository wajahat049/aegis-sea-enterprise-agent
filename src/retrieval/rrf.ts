/** Reciprocal Rank Fusion score contribution for a 1-based rank. */
export function rrfContribution(rank: number, k = 60): number {
  if (rank < 1) throw new Error("rank must be >= 1");
  return 1 / (k + rank);
}

export function fuseRrfScores(
  denseRank: number | null,
  keywordRank: number | null,
  k = 60,
): number {
  let score = 0;
  if (denseRank != null) score += rrfContribution(denseRank, k);
  if (keywordRank != null) score += rrfContribution(keywordRank, k);
  return score;
}
