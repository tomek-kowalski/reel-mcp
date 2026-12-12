import { checkDependencies } from './doctor.ts';
import { cmdBrand } from './commands/brand.ts';
import { cmdAudio, cmdBuildCheck, cmdPreview, cmdRecord, cmdRender, cmdStills, cmdTts, cmdValidate } from './commands/media.ts';
import { cmdInfo, cmdInit, cmdMigrate, cmdRevise, cmdStoryboard, cmdUndo, cmdValidateConfig, listTemplates } from './commands/project.ts';
import { Cli } from './commands/types.ts';
import { dataDir, ENGINE_ROOT, projectsDir, reelsHome } from './paths.ts';
import { ReelsError } from './report.ts';

const HELP = `reels — create, preview, render and validate Facebook/Instagram Reels

Project
  init <id> [--template t] [--lang pl] [--languages pl,en,de] [--brand id] [--title ".."]
  info <project>                       scenes, timing, recordings, outputs
  storyboard <project>                 validate storyboard.json
  validate-config <project>            schema, timing, assets, translations, platform rules
  revise <project> --ops '<json>'      structured edits (ops: see skills/revise/SKILL.md)
  undo <project>                       restore the previous project.json
  migrate <project>                    upgrade project.json to the current schema
  templates                            list project templates

Media
  record <project> [--only id] [--force]          record websites/apps with Playwright
  preview <project> [--lang pl] [--scene id]      Remotion Studio (timeline, scrubbing)
  stills <project> [--frames 0,45] [--scene id]   render PNG frames
  draft <project> [--lang pl]                     fast low-resolution render into previews/
  render <project> [--lang pl|all] [--quality draft|standard|high]
  validate <project> [--lang pl] [--file x.mp4]   FFprobe/frame/audio checks of rendered MP4s
  audio analyze|normalize <project>               loudness analysis and gain
  tts <project> [--lang pl]                       synthesize voice-over with a configured provider

Brand
  brand list | show <id> | create --file f.json [--scope user|project] | copy <id>
  brand select <id> [--scope] | set <id> <path> <value> | validate [id]

Environment
  doctor                                check Node, npm, FFmpeg, browsers
  paths                                 show data, projects and brand directories
  build-check                           bundle the compositions (CI)

Add --json for machine-readable output.`;

export async function main(argv: string[]): Promise<number> {
  const cli = new Cli(argv, process.env.REELS_CWD ?? process.cwd());
  try {
    switch (cli.command) {
      case 'help':
      case '--help':
      case '-h':
        cli.out({ help: HELP }, HELP);
        break;
      case 'doctor': {
        const deps = await checkDependencies();
        const failed = deps.filter((d) => d.required && !d.ok);
        cli.out(deps, deps.map((d) => `${d.ok ? 'OK  ' : d.required ? 'FAIL' : 'WARN'} ${d.label.padEnd(36)} ${d.version ?? ''} ${d.detail}${d.fix && !d.ok ? `\n     → ${d.fix}` : ''}`).join('\n'));
        if (failed.length) cli.exitCode = 1;
        break;
      }
      case 'paths':
        cli.out({ engine: ENGINE_ROOT, data: dataDir(), home: reelsHome(), projects: projectsDir(cli.cwd) }, `engine   ${ENGINE_ROOT}\ndata     ${dataDir()}\nhome     ${reelsHome()} (user brands, preferences)\nprojects ${projectsDir(cli.cwd)}`);
        break;
      case 'templates':
        cli.out(listTemplates(), listTemplates().map((t) => `${t.id.padEnd(20)} ${t.description}`).join('\n'));
        break;
      case 'init':
        await cmdInit(cli);
        break;
      case 'info':
        await cmdInfo(cli);
        break;
      case 'storyboard':
        await cmdStoryboard(cli);
        break;
      case 'validate-config':
      case 'check':
        await cmdValidateConfig(cli);
        break;
      case 'revise':
        await cmdRevise(cli);
        break;
      case 'undo':
        await cmdUndo(cli);
        break;
      case 'migrate':
        await cmdMigrate(cli);
        break;
      case 'record':
        await cmdRecord(cli);
        break;
      case 'preview':
      case 'studio':
        await cmdPreview(cli);
        break;
      case 'stills':
        await cmdStills(cli);
        break;
      case 'draft':
        await cmdRender(cli, true);
        break;
      case 'render':
        await cmdRender(cli, false);
        break;
      case 'validate':
        await cmdValidate(cli);
        break;
      case 'audio':
        await cmdAudio(cli);
        break;
      case 'tts':
        await cmdTts(cli);
        break;
      case 'brand':
        await cmdBrand(cli);
        break;
      case 'build-check':
        await cmdBuildCheck(cli);
        break;
      default:
        throw new ReelsError('cli.unknown', `Unknown command "${cli.command}"`, 'Run "reels help".');
    }
    return cli.exitCode;
  } catch (e) {
    if (e instanceof ReelsError) {
      if (cli.json) process.stdout.write(JSON.stringify({ error: { code: e.code, message: e.message, hint: e.hint } }, null, 2) + '\n');
      process.stderr.write(`Error [${e.code}]: ${e.message}\n${e.hint ? `Hint: ${e.hint}\n` : ''}`);
      return 2;
    }
    process.stderr.write(`Unexpected error: ${(e as Error).stack ?? String(e)}\n`);
    return 3;
  }
}

