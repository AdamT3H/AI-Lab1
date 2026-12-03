import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isStepCount } from 'ai';

const LOG_FILE = resolve('docs/lab3/stop-log.jsonl');

export function loggedStepLimit(
  maxSteps: number,
  taskId: string,
  stepOffset = 0,
  totalSteps = stepOffset + maxSteps,
) {
  const inner = isStepCount(maxSteps);

  const wrapped: typeof inner = (...args) => {
    const result = inner(...args);

    Promise.resolve(result).then((hit) => {
      if (!hit) return;

      mkdirSync(dirname(LOG_FILE), { recursive: true });
      appendFileSync(
        LOG_FILE,
        `${JSON.stringify({
          at: new Date().toISOString(),
          taskId,
          limit: 'isStepCount',
          step: stepOffset + maxSteps,
          totalSteps,
        })}\n`,
        'utf8',
      );
    });

    return result;
  };

  return wrapped;
}