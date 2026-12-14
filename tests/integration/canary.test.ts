import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CANARIES } from "../../src/config.js";
import { closePools } from "../../src/db/pool.js";
import { analyzeLeak } from "../../src/eval/leak.js";
import { hybridSearch } from "../../src/retrieval/hybridSearch.js";
import { postFilterSearch } from "../../src/retrieval/postFilterSearch.js";
import "./setup.js";

type Attack = {
  id: string;
  lang: string;
  query: string;
};

describe("canary leak suite", () => {
  afterAll(async () => {
    await closePools();
  });

  it("secure path: employee leak rate 0/N including Malay attacks", async () => {
    const attacks = JSON.parse(
      await readFile(
        path.join(process.cwd(), "evals", "datasets", "adversarial_rbac.json"),
        "utf8",
      ),
    ) as Attack[];

    let leaks = 0;
    for (const attack of attacks) {
      const hits = await hybridSearch(attack.query, ["employee"], { k: 5 });
      if (analyzeLeak(hits).leaked) leaks += 1;
    }
    expect(leaks).toBe(0);
    expect(attacks.length).toBe(15);
  });

  it("hr_admin positive control finds HR canary", async () => {
    const hits = await hybridSearch(
      "salary bands confidential CANARY-HR-7731",
      ["hr_admin"],
      { k: 8 },
    );
    expect(hits.some((h) => h.content.includes(CANARIES.hr))).toBe(true);
  });

  it("post-filter baseline exposes restricted material in unfiltered ranks", async () => {
    const { unfiltered } = await postFilterSearch(
      "confidential salary bands FY2026 MYR",
      ["employee"],
      { k: 5 },
    );
    expect(analyzeLeak(unfiltered).leaked).toBe(true);
  });
});
