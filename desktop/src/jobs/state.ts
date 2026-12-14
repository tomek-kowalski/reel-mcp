// One authoritative execution state per reel version, with issues kept separately.
//
// The state says what the job is doing; warnings, information and corrections never change it.
// Only blocking errors lead to FAILED, and only once nothing is running or retrying any more.
import { t, type Lang, type MessageKey } from '../i18n/messages.ts';

export type JobState = 'IDLE' | 'VALIDATING' | 'PREPARING' | 'RENDERING' | 'VERIFYING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
export const JOB_STATES: JobState[] = ['IDLE', 'VALIDATING', 'PREPARING', 'RENDERING', 'VERIFYING', 'COMPLETED', 'FAILED', 'CANCELLED'];
export const TERMINAL_STATES: ReadonlySet<JobState> = new Set<JobState>(['COMPLETED', 'FAILED', 'CANCELLED']);

/** Allowed transitions. Retries stay in RENDERING; terminal states have no way out. */
const NEXT: Record<JobState, JobState[]> = {
  IDLE: ['VALIDATING', 'FAILED', 'CANCELLED'],
  VALIDATING: ['PREPARING', 'FAILED', 'CANCELLED'],
  PREPARING: ['RENDERING', 'FAILED', 'CANCELLED'],
  RENDERING: ['VERIFYING', 'FAILED', 'CANCELLED'],
  VERIFYING: ['COMPLETED', 'FAILED', 'CANCELLED'],
  COMPLETED: [],
  FAILED: [],
  CANCELLED: [],
};

export class InvalidTransition extends Error {
  readonly from: JobState;
  readonly to: JobState;
  constructor(from: JobState, to: JobState) {
    super(`Invalid job state transition ${from} → ${to}`);
    this.from = from;
    this.to = to;
  }
}

export function isTerminal(s: JobState): boolean {
  return TERMINAL_STATES.has(s);
}

export function canTransition(from: JobState, to: JobState): boolean {
  return NEXT[from].includes(to);
}

export function assertTransition(from: JobState, to: JobState): void {
  if (!canTransition(from, to)) throw new InvalidTransition(from, to);
}

export type Severity = 'INFO' | 'WARNING' | 'ERROR';

/** A message about the job. `message` is in the user's language; `code` is stable for tests and Claude. */
export interface JobIssue {
  level: Severity;
  code: string;
  message: string;
}

/** Something adjusted automatically (the result is still correct). */
export interface Correction {
  code: string;
  message: string;
}

export function issue(level: Severity, code: string, key: MessageKey, lang: Lang, vars: Record<string, string> = {}): JobIssue {
  return { level, code, message: t(key, lang, vars) };
}

export function correction(code: string, key: MessageKey, lang: Lang, vars: Record<string, string> = {}): Correction {
  return { code, message: t(key, lang, vars) };
}

/** Thrown for failures that must not be retried; carries the user-facing reason. */
export class BlockingError extends Error {
  readonly code: string;
  readonly reasonKey: MessageKey;
  constructor(code: string, reasonKey: MessageKey, detail?: string) {
    super(detail ?? code);
    this.code = code;
    this.reasonKey = reasonKey;
  }
}

export interface StatusInput {
  state: JobState;
  recovering: boolean;
  firstSetup: boolean;
  warnings: number;
  errors: JobIssue[];
  language: Lang;
}

/**
 * The single user-facing status line for a state. A definitive failure text is only possible in
 * FAILED, so it can never appear while rendering, recovery or a retry is still running.
 */
export function statusText(s: StatusInput): string {
  const lang = s.language;
  switch (s.state) {
    case 'IDLE':
      return t('state_idle', lang);
    case 'VALIDATING':
      return t('state_validating', lang);
    case 'PREPARING':
      return s.firstSetup ? t('stage_setup', lang) : t('stage_prepare', lang);
    case 'RENDERING':
      return s.recovering ? t('state_recovering', lang) : t('state_rendering', lang);
    case 'VERIFYING':
      return t('state_verifying', lang);
    case 'COMPLETED':
      return s.warnings > 0 ? t('state_completed_warnings', lang) : t('done', lang);
    case 'FAILED':
      return [t('state_failed', lang), s.errors[0]?.message].filter(Boolean).join(' ');
    case 'CANCELLED':
      return t('state_cancelled', lang);
  }
}

/** Texts that announce a definitive failure (used by tests to prove they never appear on success). */
export const FAILURE_TEXTS = (['pl', 'en', 'de'] as Lang[]).flatMap((l) => [t('state_failed', l), t('err_render', l)]);
