import { z } from 'zod';

const finding = z.object({
  tool: z.string(), target: z.string(), severity: z.enum(['error', 'warning']), code: z.string(), path: z.string(), message: z.string(), recommendation: z.string(), source: z.string(),
});
export const compatibilityOutput = z.object({
  report: z.string(),
  tools: z.array(z.object({ name: z.string(), finding_count: z.number(), status: z.string() })),
  summary: z.object({ tool_count: z.number(), target_count: z.number(), finding_count: z.number(), errors: z.number(), warnings: z.number() }),
  findings: z.array(finding),
  limitations: z.array(z.string()),
});
