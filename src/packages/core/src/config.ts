import { readFileSync } from 'fs';
import { load, YAMLException } from 'js-yaml';
import { PLATFORMS } from '@heron/recipes';
import type { HeronConfig, Platform } from '@heron/recipes';

function applyEnvOverrides(config: HeronConfig): HeronConfig {
  const result = { ...config };

  if (process.env.HERON_BASE_URL) result.baseUrl = process.env.HERON_BASE_URL;
  if (process.env.HERON_AUTH_USERNAME) {
    result.auth = { ...result.auth, username: process.env.HERON_AUTH_USERNAME };
  }
  if (process.env.HERON_AUTH_PASSWORD) {
    result.auth = { ...result.auth, password: process.env.HERON_AUTH_PASSWORD };
  }

  return result;
}

export function loadConfig(configPath: string): HeronConfig {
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

  validateConfig(raw);
  return applyEnvOverrides(raw as HeronConfig);
}

/**
 * The parser's own message quotes the lines around the problem, and its reason can quote a value,
 * so either could print a password.
 */
function yamlProblem(err: YAMLException): string {
  const reason = err.reason.split(/["!:]/)[0]!.trim();
  // The type says there is always a mark, but a few errors come without one.
  const mark = err.mark as YAMLException['mark'] | undefined;
  const place = mark ? ` at line ${mark.line + 1}, column ${mark.column + 1}` : '';
  const hint = /^(unidentified alias|unknown tag|undeclared tag)/.test(reason)
    ? '. Put a value that starts with * or ! in quotes'
    : '';
  return `${reason}${place}${hint}.`;
}

export function validateConfig(raw: unknown): asserts raw is HeronConfig {
  if (typeof raw !== 'object' || raw === null) {
    throw Object.assign(new Error('heron.yml must be a YAML object'), { code: 'CONFIG_INVALID' });
  }

  const cfg = raw as Record<string, unknown>;

  if (Object.hasOwn(cfg, 'continueOnFailure')) {
    throw Object.assign(
      new Error(
        '"continueOnFailure" was removed. A failed step always ends its scenario, and the other ' +
          'scenarios still run. To stop after the first failed scenario, use --bail.'
      ),
      { code: 'CONFIG_INVALID' }
    );
  }

  if (!cfg.extends || !PLATFORMS.includes(cfg.extends as Platform)) {
    throw Object.assign(
      new Error(
        `"extends" must be one of: ${PLATFORMS.join(', ')}.` +
          // Wrong indentation can put other settings under it, passwords included.
          (typeof cfg.extends === 'string' ? ` Got: ${JSON.stringify(cfg.extends)}` : '')
      ),
      { code: 'CONFIG_INVALID' }
    );
  }

  if (!cfg.baseUrl || typeof cfg.baseUrl !== 'string') {
    throw Object.assign(new Error('"baseUrl" is required and must be a string'), {
      code: 'CONFIG_INVALID',
    });
  }
}
