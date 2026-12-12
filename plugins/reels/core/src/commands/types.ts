import { ReelsError } from '../report.ts';

/** Parsed command line shared by all commands. */
export class Cli {
  readonly command: string;
  readonly positionals: string[];
  readonly options: Record<string, string | boolean>;
  readonly cwd: string;
  readonly json: boolean;
  exitCode = 0;

  constructor(argv: string[], cwd: string) {
    this.cwd = cwd;
    const positionals: string[] = [];
    const options: Record<string, string | boolean> = {};
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i]!;
      if (a.startsWith('--')) {
        const eq = a.indexOf('=');
        if (eq !== -1) options[a.slice(2, eq)] = a.slice(eq + 1);
        else {
          const next = argv[i + 1];
          if (next !== undefined && !next.startsWith('--')) {
            options[a.slice(2)] = next;
            i++;
          } else options[a.slice(2)] = true;
        }
      } else positionals.push(a);
    }
    this.command = positionals.shift() ?? 'help';
    this.positionals = positionals;
    this.options = options;
    this.json = options.json === true;
  }

  str(name: string): string | undefined {
    const v = this.options[name];
    return typeof v === 'string' ? v : undefined;
  }
  num(name: string): number | undefined {
    const v = this.str(name);
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new ReelsError('cli.number', `--${name} must be a number`);
    return n;
  }
  flag(name: string): boolean {
    return this.options[name] === true || this.options[name] === 'true';
  }
  need(index: number, what: string): string {
    const v = this.positionals[index];
    if (!v) throw new ReelsError('cli.usage', `Missing <${what}> argument for "reels ${this.command}"`);
    return v;
  }
  /** Prints JSON with --json, otherwise human-readable text. */
  out(data: unknown, text: string): void {
    process.stdout.write(this.json ? JSON.stringify(data, null, 2) + '\n' : text + '\n');
  }
  log = (msg: string): void => {
    process.stderr.write(msg + '\n');
  };
}
