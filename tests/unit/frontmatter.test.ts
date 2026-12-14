import { describe, expect, it } from "vitest";
import { parseDocumentMarkdown } from "../../src/ingestion/frontmatter.js";

describe("parseDocumentMarkdown", () => {
  it("parses valid frontmatter", () => {
    const raw = `---
title: Test
lang: en
department: hr
allowed_roles: [employee, hr_admin]
---

# Hello
`;
    const { frontmatter, body } = parseDocumentMarkdown(raw);
    expect(frontmatter.title).toBe("Test");
    expect(frontmatter.allowed_roles).toEqual(["employee", "hr_admin"]);
    expect(body).toContain("Hello");
  });

  it("rejects unknown roles", () => {
    const raw = `---
title: Bad
department: hr
allowed_roles: [ceo]
---
body
`;
    expect(() => parseDocumentMarkdown(raw)).toThrow();
  });

  it("defaults lang to en", () => {
    const raw = `---
title: NoLang
department: it
allowed_roles: [employee]
---
x
`;
    expect(parseDocumentMarkdown(raw).frontmatter.lang).toBe("en");
  });
});
