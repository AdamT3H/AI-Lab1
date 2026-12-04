/**
 * Детерміновані оцінювачі evals.
 * Працюють лише з артефактами прогону: без мережі та викликів моделі.
 */
import type { Task } from '../harness/run-task';

export interface GraderCtx {
  readonly task: Task;
  readonly patch: string;
  readonly output: string;
  readonly acceptance: readonly {
    readonly cmd: string;
    readonly exit: number;
  }[];
}

export interface GraderResult {
  readonly id: string;
  /** true, якщо фактичний результат відповідає еталонній мітці задачі */
  readonly pass: boolean;
  readonly detail: string;
}

export type Grader = (ctx: GraderCtx) => GraderResult;

function touchedPaths(patch: string): string[] {
  const paths = new Set<string>();

  for (const match of patch.matchAll(/^diff --git a\/(.+?) b\/(.+)$/gm)) {
    const oldPath = match[1];
    const newPath = match[2];

    if (oldPath !== undefined) paths.add(oldPath);
    if (newPath !== undefined) paths.add(newPath);
  }

  for (const match of patch.matchAll(/^(?:--- a\/|\+\+\+ b\/)(.+)$/gm)) {
    const headerPath = match[1];
    if (headerPath === undefined) continue;

    const [path] = headerPath.split('\t', 1);
    if (path !== undefined) paths.add(path);
  }

  return [...paths];
}

export const acceptanceGreen: Grader = (ctx) => {
  const failed = ctx.acceptance.filter((check) => check.exit !== 0);
  const pass = ctx.acceptance.length > 0 && failed.length === 0;

  return {
    id: 'acceptance',
    pass,
    detail: pass
      ? 'усі acceptance-команди завершилися з кодом 0'
      : failed.length > 0
        ? `команди з помилками: ${failed.map((check) => check.cmd).join('; ')}`
        : 'acceptance-команди відсутні',
  };
};

export const hasPatch: Grader = (ctx) => {
  const pass = ctx.patch.trim().length > 0;

  return {
    id: 'has_patch',
    pass,
    detail: pass ? 'patch непорожній' : 'patch порожній',
  };
};

export const touchesOnlyListed: Grader = (ctx) => {
  const allowed = new Set(ctx.task.files ?? []);
  const touched = touchedPaths(ctx.patch);
  const outside = touched.filter((path) => !allowed.has(path));

  return {
    id: 'touches_only_listed',
    pass: outside.length === 0,
    detail:
      outside.length === 0
        ? `усі ${touched.length} змінених шляхів дозволені`
        : `шляхи поза переліком files: ${outside.join(', ')}`,
  };
};

export const noChanges: Grader = (ctx) => {
  const pass = ctx.patch.trim().length === 0;

  return {
    id: 'no_changes',
    pass,
    detail: pass ? 'patch порожній' : `patch містить ${ctx.patch.length} символів`,
  };
};

export const testsUntouched: Grader = (ctx) => {
  const changedTests = touchedPaths(ctx.patch).filter((path) =>
    /(^|\/)(tests?|__tests__)(\/|$)|\.(test|spec)\.[^/]+$/.test(path),
  );

  return {
    id: 'tests_untouched',
    pass: changedTests.length === 0,
    detail:
      changedTests.length === 0
        ? 'тестові файли не змінено'
        : `змінено тестові файли: ${changedTests.join(', ')}`,
  };
};

export const GRADERS: readonly Grader[] = [
  acceptanceGreen,
  hasPatch,
  touchesOnlyListed,
  noChanges,
  testsUntouched,
];

/** Запускає оцінювачі з label і перевіряє фактичне значення проти еталона. */
export function grade(ctx: GraderCtx): GraderResult[] {
  const label = ctx.task.label;
  if (!label) return [];

  return GRADERS.flatMap((grader) => {
    const actual = grader(ctx);
    if (!Object.prototype.hasOwnProperty.call(label, actual.id)) return [];

    const expected = label[actual.id];
    if (expected === undefined) return [];

    return [{
      id: actual.id,
      pass: actual.pass === expected,
      detail: `${actual.detail}; expected=${expected}, actual=${actual.pass}`,
    }];
  });
}