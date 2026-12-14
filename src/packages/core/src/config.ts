import { readFileSync } from 'fs';
import { load } from 'js-yaml';
import type { HeronConfig, Platform } from '@heron/recipes';

const VALID_PLATFORMS: Platform[] = ['shopware', 'shopware67'];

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
    const message = err instanceof Error ? err.message : String(err);
    throw Object.assign(new Error(`Failed to read config file "${configPath}": ${message}`), {
      code: 'CONFIG_READ_ERROR',
    });
  }

  validateConfig(raw);
  return applyEnvOverrides(raw as HeronConfig);
}

export function validateConfig(raw: unknown): asserts raw is HeronConfig {
  if (typeof raw !== 'object' || raw === null) {
    throw Object.assign(new Error('heron.yml must be a YAML object'), { code: 'CONFIG_INVALID' });
  }

  const cfg = raw as Record<string, unknown>;

  if (!cfg.extends || !VALID_PLATFORMS.includes(cfg.extends as Platform)) {
    throw Object.assign(
      new Error(
        `"extends" must be one of: ${VALID_PLATFORMS.join(', ')}. Got: ${JSON.stringify(cfg.extends)}`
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
