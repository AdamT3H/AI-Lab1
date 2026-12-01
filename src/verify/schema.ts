import { z } from 'zod';

/** Один критерій приймання зі spec.md — один запис вердикту. */
export const criterionVerdict = z
  .object({
    id: z.string().min(1),
    verdict: z.enum(['pass', 'fail', 'unknown']),
    reason: z.string().min(1),
    evidence: z.string(),
  })
  .strict();

export const verifyReport = z.object({ results: z.array(criterionVerdict).min(1) }).strict();

export type CriterionVerdict = z.infer<typeof criterionVerdict>;
export type VerifyReport = z.infer<typeof verifyReport>;

/** Брама: червоно, щойно є хоч один fail. unknown браму не валить, але потрапляє у звіт. */
export function isBlocked(report: VerifyReport): boolean {
  return report.results.some((r) => r.verdict === 'fail');
}