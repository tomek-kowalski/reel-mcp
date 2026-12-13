export type Severity = 'error' | 'warning' | 'recommendation';
export type CheckStatus = 'passed' | 'failed' | 'warning' | 'skipped';

export interface Issue {
  severity: Severity;
  code: string;
  message: string;
  /** JSON path or scene id the issue refers to. */
  path?: string;
  details?: Record<string, unknown>;
}

export interface CheckResult {
  id: string;
  label: string;
  status: CheckStatus;
  /** Why a check was skipped, or what was measured. */
  detail?: string;
  measured?: unknown;
  expected?: unknown;
}

/**
 * Collects issues and check results. A check that was not executed is reported as
 * "skipped" and the report can never be "passed" while a required check is skipped.
 */
export class Report {
  readonly issues: Issue[] = [];
  readonly checks: CheckResult[] = [];

  error(code: string, message: string, path?: string, details?: Record<string, unknown>): void {
    this.issues.push({ severity: 'error', code, message, path, details });
  }
  warn(code: string, message: string, path?: string, details?: Record<string, unknown>): void {
    this.issues.push({ severity: 'warning', code, message, path, details });
  }
  recommend(code: string, message: string, path?: string, details?: Record<string, unknown>): void {
    this.issues.push({ severity: 'recommendation', code, message, path, details });
  }
  check(result: CheckResult): void {
    this.checks.push(result);
  }
  merge(other: Report): void {
    this.issues.push(...other.issues);
    this.checks.push(...other.checks);
  }

  get errors(): Issue[] {
    return this.issues.filter((i) => i.severity === 'error');
  }
  get warnings(): Issue[] {
    return this.issues.filter((i) => i.severity === 'warning');
  }
  get recommendations(): Issue[] {
    return this.issues.filter((i) => i.severity === 'recommendation');
  }

  /** passed: no errors and no required check skipped/failed. */
  status(requiredChecks: string[] = []): 'passed' | 'failed' | 'incomplete' {
    if (this.errors.length > 0 || this.checks.some((c) => c.status === 'failed')) return 'failed';
    const ran = new Map(this.checks.map((c) => [c.id, c.status]));
    for (const id of requiredChecks) {
      const s = ran.get(id);
      if (s === undefined || s === 'skipped') return 'incomplete';
    }
    return 'passed';
  }

  toJSON(requiredChecks: string[] = []): ReportJSON {
    return {
      status: this.status(requiredChecks),
      summary: {
        errors: this.errors.length,
        warnings: this.warnings.length,
        recommendations: this.recommendations.length,
        checksPassed: this.checks.filter((c) => c.status === 'passed').length,
        checksFailed: this.checks.filter((c) => c.status === 'failed').length,
        checksWarning: this.checks.filter((c) => c.status === 'warning').length,
        checksSkipped: this.checks.filter((c) => c.status === 'skipped').length,
      },
      checks: this.checks,
      errors: this.errors,
      warnings: this.warnings,
      recommendations: this.recommendations,
    };
  }
}

export interface ReportJSON {
  [key: string]: unknown;
  status: 'passed' | 'failed' | 'incomplete';
  summary: Record<string, number>;
  checks: CheckResult[];
  errors: Issue[];
  warnings: Issue[];
  recommendations: Issue[];
}

export class ReelsError extends Error {
  readonly code: string;
  readonly hint?: string;
  constructor(code: string, message: string, hint?: string) {
    super(message);
    this.code = code;
    this.hint = hint;
  }
}
