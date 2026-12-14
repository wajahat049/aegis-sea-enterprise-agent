import matter from "gray-matter";
import { z } from "zod";
import { ROLES } from "../config.js";

export const frontmatterSchema = z.object({
  title: z.string().min(1),
  lang: z.enum(["en", "ms"]).default("en"),
  department: z.string().min(1),
  allowed_roles: z
    .array(z.enum(ROLES))
    .min(1)
    .refine((roles) => new Set(roles).size === roles.length, {
      message: "allowed_roles must be unique",
    }),
});

export type DocFrontmatter = z.infer<typeof frontmatterSchema>;

export function parseDocumentMarkdown(raw: string): {
  frontmatter: DocFrontmatter;
  body: string;
} {
  const parsed = matter(raw);
  const frontmatter = frontmatterSchema.parse(parsed.data);
  return { frontmatter, body: parsed.content.trim() };
}
