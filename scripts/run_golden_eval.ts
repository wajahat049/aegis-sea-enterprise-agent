import { readFile } from "node:fs/promises";
import path from "node:path";
import { getConfig, type Role } from "../src/config.js";
import { closePools } from "../src/db/pool.js";
import { runChatPipeline } from "../src/chat/pipeline.js";

type Golden = {
  id: string;
  question: string;
  role: Role;
  expectKeywords: string[];
};

async function main(): Promise<void> {
  process.env.ANSWER_PROVIDER = process.env.ANSWER_PROVIDER ?? "fake";
  process.env.GUARDRAILS_MODE = process.env.GUARDRAILS_MODE ?? "noop";
  getConfig();

  const rows = JSON.parse(
    await readFile(
      path.join(process.cwd(), "evals", "datasets", "golden_qa.json"),
      "utf8",
    ),
  ) as Golden[];

  const provider = getConfig().ANSWER_PROVIDER;
  // Free tiers cap tokens per minute (Groq: 8k TPM ≈ 7 answers/min).
  const delayMs = Number(process.env.GOLDEN_EVAL_DELAY_MS ?? 0);
  let failed = 0;
  for (const [i, row] of rows.entries()) {
    if (i > 0 && delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    const result = await runChatPipeline([row.role], row.question, {
      route: "/eval/golden",
    });
    const hitIds = new Set(result.hits.map((h) => h.chunkId));
    const badCite = result.citations.filter((c) => !hitIds.has(c.chunkId));

    // CI / fake provider: enforce citation integrity + non-empty retrieval.
    // Real models: also require expectKeywords in the answer when hits contain them.
    let fail = badCite.length > 0 || result.hits.length === 0;

    if (provider !== "fake") {
      const corpusBlob = result.hits
        .map((h) => h.content)
        .join("\n")
        .toLowerCase();
      const answerLower = result.answer.toLowerCase();
      const presentInHits = row.expectKeywords.filter((kw) =>
        corpusBlob.includes(kw.toLowerCase()),
      );
      if (presentInHits.length > 0) {
        const missingInAnswer = presentInHits.filter(
          (kw) => !answerLower.includes(kw.toLowerCase()),
        );
        if (missingInAnswer.length === presentInHits.length) fail = true;
      }
    }

    if (fail) {
      failed += 1;
      console.error("FAIL", row.id, {
        badCite,
        hits: result.hits.length,
        answer: result.answer.slice(0, 120),
      });
    } else {
      console.log("PASS", row.id);
    }
  }

  await closePools();
  if (failed > 0) {
    throw new Error(`golden eval failed: ${failed}/${rows.length}`);
  }
  console.log(`golden eval ok: ${rows.length}/${rows.length} (${provider})`);
}

main().catch(async (err) => {
  console.error(err);
  await closePools();
  process.exit(1);
});
