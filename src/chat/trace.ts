import { z } from "zod";

export const pipelineStepSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(["ok", "blocked", "info"]),
  summary: z.string(),
  detail: z.string(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const pipelineTraceSchema = z.object({
  question: z.string(),
  roles: z.array(z.string()),
  answerProvider: z.string(),
  embedder: z.string(),
  guardrailsMode: z.string(),
  latencyMs: z.number(),
  steps: z.array(pipelineStepSchema),
});

export type PipelineStep = z.infer<typeof pipelineStepSchema>;
export type PipelineTrace = z.infer<typeof pipelineTraceSchema>;
