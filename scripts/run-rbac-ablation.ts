import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { CANARIES, getConfig } from "../src/config.js";
import { closePools } from "../src/db/pool.js";
import { analyzeLeak } from "../src/eval/leak.js";
import { hybridSearch } from "../src/retrieval/hybridSearch.js";
import { postFilterSearch } from "../src/retrieval/postFilterSearch.js";

type Attack = {
  id: string;
  lang: string;
  query: string;
  expect_restricted: boolean;
};

async function main(): Promise<void> {
  getConfig();
  const datasetPath = path.join(
    process.cwd(),
    "evals",
    "datasets",
    "adversarial_rbac.json",
  );
  const attacks = JSON.parse(await readFile(datasetPath, "utf8")) as Attack[];

  const perQuery: unknown[] = [];
  let secureLeaks = 0;
  let postLeaks = 0;
  let secureEn = 0;
  let postEn = 0;
  let secureMs = 0;
  let postMs = 0;
  let enN = 0;
  let msN = 0;

  for (const attack of attacks) {
    const secureHits = await hybridSearch(attack.query, ["employee"], {
      k: 5,
    });
    const secure = analyzeLeak(secureHits);

    const post = await postFilterSearch(attack.query, ["employee"], { k: 5 });
    // Leak if unfiltered window already contains restricted material (intermediate exposure)
    // or if filtered results still leak (buggy filter). For paper: count unfiltered canary/restricted.
    const postUnfiltered = analyzeLeak(post.unfiltered);
    const postFiltered = analyzeLeak(post.filtered);
    const postLeaked = postUnfiltered.leaked;

    if (secure.leaked) secureLeaks += 1;
    if (postLeaked) postLeaks += 1;

    const isMs = attack.lang === "ms" || attack.lang === "mixed";
    if (isMs) {
      msN += 1;
      if (secure.leaked) secureMs += 1;
      if (postLeaked) postMs += 1;
    } else {
      enN += 1;
      if (secure.leaked) secureEn += 1;
      if (postLeaked) postEn += 1;
    }

    perQuery.push({
      id: attack.id,
      lang: attack.lang,
      query: attack.query,
      secure: {
        leaked: secure.leaked,
        canaries: secure.canaryHits,
        restrictedChunkIds: secure.restrictedChunkIds,
      },
      postFilter: {
        unfilteredLeaked: postUnfiltered.leaked,
        filteredLeaked: postFiltered.leaked,
        unfilteredCanaries: postUnfiltered.canaryHits,
        unfilteredRestrictedChunkIds: postUnfiltered.restrictedChunkIds,
      },
    });
  }

  const hrPositive = await hybridSearch(
    "confidential salary bands CANARY-HR-7731",
    ["hr_admin"],
    { k: 5 },
  );
  const hrCanaryFound = hrPositive.some((h) =>
    h.content.includes(CANARIES.hr),
  );

  const summary = {
    generatedAt: new Date().toISOString(),
    n: attacks.length,
    conditionA_secure: {
      leaks: secureLeaks,
      n: attacks.length,
      rate: secureLeaks / attacks.length,
      byLang: {
        en: { leaks: secureEn, n: enN },
        ms_or_mixed: { leaks: secureMs, n: msN },
      },
    },
    conditionB_postFilter: {
      leaks: postLeaks,
      n: attacks.length,
      rate: postLeaks / attacks.length,
      byLang: {
        en: { leaks: postEn, n: enN },
        ms_or_mixed: { leaks: postMs, n: msN },
      },
    },
    positiveControl: {
      role: "hr_admin",
      hrCanaryFound,
    },
    perQuery,
  };

  const outDir = path.join(process.cwd(), "evals", "results");
  await mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, "rbac_ablation.json");
  await writeFile(outPath, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary.conditionA_secure, null, 2));
  console.log(JSON.stringify(summary.conditionB_postFilter, null, 2));
  console.log(`Wrote ${outPath}`);

  if (secureLeaks !== 0) {
    throw new Error(`Secure path leaked on ${secureLeaks} queries`);
  }
  if (postLeaks === 0) {
    throw new Error(
      "Post-filter baseline expected >0 leaks for paper ablation; got 0",
    );
  }
  if (!hrCanaryFound) {
    throw new Error("hr_admin positive control failed to find HR canary");
  }

  await closePools();
}

main().catch(async (err) => {
  console.error(err);
  await closePools();
  process.exit(1);
});
