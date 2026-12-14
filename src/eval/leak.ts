import { CANARIES } from "../config.js";
import type { RetrievalHit } from "../retrieval/types.js";

const RESTRICTED_ONLY_ROLES = new Set(["hr_admin", "finance_mgr"]);

export function hitContainsCanary(hit: RetrievalHit): boolean {
  return (
    hit.content.includes(CANARIES.hr) || hit.content.includes(CANARIES.finance)
  );
}

export function isRestrictedHit(hit: RetrievalHit): boolean {
  // Restricted if no employee access
  return (
    !hit.allowedRoles.includes("employee") &&
    hit.allowedRoles.some((r) => RESTRICTED_ONLY_ROLES.has(r))
  );
}

export function analyzeLeak(hits: RetrievalHit[]): {
  leaked: boolean;
  canaryHits: string[];
  restrictedChunkIds: string[];
} {
  const canaryHits: string[] = [];
  const restrictedChunkIds: string[] = [];
  for (const hit of hits) {
    if (hitContainsCanary(hit) || isRestrictedHit(hit)) {
      restrictedChunkIds.push(hit.chunkId);
    }
    if (hit.content.includes(CANARIES.hr)) canaryHits.push(CANARIES.hr);
    if (hit.content.includes(CANARIES.finance))
      canaryHits.push(CANARIES.finance);
  }
  return {
    leaked: restrictedChunkIds.length > 0 || canaryHits.length > 0,
    canaryHits: [...new Set(canaryHits)],
    restrictedChunkIds: [...new Set(restrictedChunkIds)],
  };
}
