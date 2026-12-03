import {
    appendFileSync,
    existsSync,
    mkdirSync,
    readFileSync,
    renameSync,
    writeFileSync,
  } from 'node:fs';
  import { dirname, resolve } from 'node:path';
  
  export type BreakerState = 'closed' | 'open' | 'half-open';
  
  export interface BreakerSnapshot {
    version: 1;
    state: BreakerState;
    consecutiveFailure: string | null;
    consecutiveFailures: number;
    noProgress: number;
    redHistory: boolean[];
    openedAt: string | null;
    cooldownMs: number;
    trip: string | null;
    probeStartedAt: string | null;
  }
  
  export interface TaskOutcome {
    taskId: string;
    exitStatus: 'ok' | 'agent_failed' | 'timeout';
    acceptance: readonly { exit: number }[];
    acceptancePassed: boolean;
    hasPatch: boolean;
    agentLog: string;
    costUsd: number | null;
    maxUsd: number;
    probe: boolean;
  }
  
  const NORMAL_COOLDOWN_MS = 30 * 60 * 1000;
  const QUOTA_COOLDOWN_MS = 24 * 60 * 60 * 1000;
  const MAX_COOLDOWN_MS = 24 * 60 * 60 * 1000;
  const PROBE_LEASE_MS = 10 * 60 * 1000;
  const STATE_FILE = resolve('.harness/breaker.json');
  const LOG_FILE = resolve('docs/lab3/stop-log.jsonl');
  
  function initialState(): BreakerSnapshot {
    return {
      version: 1,
      state: 'closed',
      consecutiveFailure: null,
      consecutiveFailures: 0,
      noProgress: 0,
      redHistory: [],
      openedAt: null,
      cooldownMs: NORMAL_COOLDOWN_MS,
      trip: null,
      probeStartedAt: null,
    };
  }
  
  function load(file = STATE_FILE): BreakerSnapshot {
    if (!existsSync(file)) return initialState();
  
    const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (
      typeof value !== 'object' ||
      value === null ||
      !('version' in value) ||
      value.version !== 1 ||
      !('state' in value) ||
      !['closed', 'open', 'half-open'].includes(String(value.state))
    ) {
      throw new Error(`Некоректний стан circuit breaker у ${file}`);
    }
  
    return value as BreakerSnapshot;
  }
  
  function save(state: BreakerSnapshot, file = STATE_FILE): void {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    renameSync(temp, file);
  }
  
  function log(event: Record<string, unknown>): void {
    mkdirSync(dirname(LOG_FILE), { recursive: true });
    appendFileSync(
      LOG_FILE,
      `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`,
      'utf8',
    );
  }
  
  function open(
    state: BreakerSnapshot,
    trip: string,
    cooldownMs: number,
    taskId: string,
    file: string,
  ): BreakerSnapshot {
    const next: BreakerSnapshot = {
      ...state,
      state: 'open',
      openedAt: new Date().toISOString(),
      cooldownMs: Math.min(cooldownMs, MAX_COOLDOWN_MS),
      trip,
      probeStartedAt: null,
    };
    save(next, file);
    log({ event: 'breaker_open', taskId, trip, cooldownMs: next.cooldownMs });
    return next;
  }
  
  export function mayRun(
    file = STATE_FILE,
    now = Date.now(),
  ): { allow: boolean; probe: boolean; reason: string } {
    const state = load(file);
  
    if (state.state === 'closed') {
      return { allow: true, probe: false, reason: 'closed' };
    }
  
    if (state.state === 'half-open') {
      const started = state.probeStartedAt ? Date.parse(state.probeStartedAt) : now;
      if (now - started < PROBE_LEASE_MS) {
        return { allow: false, probe: false, reason: 'probe already in flight' };
      }
  
      open(
        state,
        'probe_timeout',
        Math.max(60 * 60 * 1000, state.cooldownMs * 2),
        'unknown',
        file,
      );
      return { allow: false, probe: false, reason: 'expired probe lease' };
    }
  
    if (!state.openedAt) {
      throw new Error('Breaker у стані open не має openedAt');
    }
  
    const readyAt = Date.parse(state.openedAt) + state.cooldownMs;
    if (now < readyAt) {
      return {
        allow: false,
        probe: false,
        reason: `cooldown until ${new Date(readyAt).toISOString()}`,
      };
    }
  
    const next: BreakerSnapshot = {
      ...state,
      state: 'half-open',
      probeStartedAt: new Date(now).toISOString(),
    };
    save(next, file);
    log({ event: 'breaker_half_open', trip: state.trip });
    return { allow: true, probe: true, reason: 'one probe allowed' };
  }
  
  export function recordTask(
    outcome: TaskOutcome,
    file = STATE_FILE,
  ): BreakerSnapshot {
    let state = load(file);
    const quota = /\b429\b|quota exceeded|exhausted your daily quota/i.test(
      outcome.agentLog,
    );
    const budgetExceeded =
      outcome.maxUsd > 0 &&
      outcome.costUsd !== null &&
      outcome.costUsd > outcome.maxUsd;
    const green =
      outcome.exitStatus === 'ok' &&
      outcome.hasPatch &&
      outcome.acceptance.length > 0 &&
      outcome.acceptancePassed;
    const redGate =
      outcome.acceptance.length > 0 &&
      outcome.acceptance.some((item) => item.exit !== 0);
  
    if (outcome.probe) {
      if (green && !quota && !budgetExceeded) {
        state = {
          ...initialState(),
          redHistory: state.redHistory,
        };
        save(state, file);
        log({ event: 'breaker_closed', taskId: outcome.taskId, probe: true });
        return state;
      }
  
      const cooldown = quota
        ? QUOTA_COOLDOWN_MS
        : Math.max(60 * 60 * 1000, state.cooldownMs * 2);
      return open(
        state,
        quota ? 'provider_quota_429' : 'probe_failed',
        cooldown,
        outcome.taskId,
        file,
      );
    }
  
    if (quota) {
      return open(
        state,
        'provider_quota_429',
        QUOTA_COOLDOWN_MS,
        outcome.taskId,
        file,
      );
    }
  
    if (budgetExceeded) {
      return open(state, 'task_budget_exceeded', NORMAL_COOLDOWN_MS, outcome.taskId, file);
    }
  
    const noProgress = green ? 0 : state.noProgress + 1;
    const redHistory =
      outcome.acceptance.length > 0
        ? [...state.redHistory, redGate].slice(-3)
        : state.redHistory;
  
    let failure: string | null = null;
    if (!green) {
      failure =
        outcome.exitStatus === 'timeout'
          ? 'timeout'
          : outcome.exitStatus === 'agent_failed'
            ? 'agent_failed'
            : !outcome.acceptancePassed
              ? 'acceptance_failed'
              : 'no_successful_artifact';
    }
  
    const consecutiveFailures =
      failure && failure === state.consecutiveFailure
        ? state.consecutiveFailures + 1
        : failure
          ? 1
          : 0;
  
    state = {
      ...state,
      consecutiveFailure: failure,
      consecutiveFailures,
      noProgress,
      redHistory,
    };
    save(state, file);
  
    const redCount = redHistory.filter(Boolean).length;
    if (consecutiveFailures >= 3) {
      return open(state, `three_consecutive_${failure}`, NORMAL_COOLDOWN_MS, outcome.taskId, file);
    }
    if (noProgress >= 3) {
      return open(state, 'three_tasks_without_progress', NORMAL_COOLDOWN_MS, outcome.taskId, file);
    }
    if (redHistory.length === 3 && redCount >= 2) {
      return open(state, 'two_red_gates_in_last_three_tasks', NORMAL_COOLDOWN_MS, outcome.taskId, file);
    }
  
    return state;
  }