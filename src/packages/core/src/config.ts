import { readFileSync } from 'fs';
import { load, YAMLException } from 'js-yaml';
import type { HeronConfig } from '@heron/recipes';
import { checkConfig, type ConfigLayer } from './settings.js';

export interface LoadConfigOptions {
  /** How problems name the file. Default: the path. */
  label?: string;
  /** Default: the process's environment. */
  env?: Readonly<Record<string, string | undefined>>;
  /** Settings from the command line, which override the file and the environment. */
  flags?: readonly ConfigLayer[];
}

/** Reads heron.yml, applies the environment and the flags, then checks everything at once. */
export function loadConfig(configPath: string, options: LoadConfigOptions = {}): HeronConfig {
  let raw: unknown;
  try {
    raw = load(readFileSync(configPath, 'utf8'));
  } catch (err: unknown) {
    const message =
      err instanceof YAMLException ? yamlProblem(err) : err instanceof Error ? err.message : String(err);
    throw Object.assign(new Error(`Failed to read config file "${configPath}": ${message}`), {
      code: 'CONFIG_READ_ERROR',
    });
  }

  return checkConfig({
    config: { source: options.label ?? configPath, values: raw },
    env: options.env ?? process.env,
    flags: options.flags ?? [],
  });
}

/**
 * The parser's own message quotes the lines around the problem, and its reason can quote a value,
 * so either could print a password.
 */
function yamlProblem(err: YAMLException): string {
  const reason = err.reason.split(/["!:]/)[0]!.trim();
  const place = err.mark ? ` at line ${err.mark.line + 1}, column ${err.mark.column + 1}` : '';
  const hint = /^(unidentified alias|unknown (scalar |mapping |sequence )?tag|undeclared tag)/.test(reason)
    ? '. Put a value that starts with * or ! in quotes'
    : '';
  return `${reason}${place}${hint}.`;
}
