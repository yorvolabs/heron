import { resolve } from 'path';
import { loadConfig, run, type ConfigLayer } from '@heron/core';
import { printRunResult } from '@heron/reporter';

export interface RunCommandOptions {
  config: string;
  headed: boolean;
  bail: boolean;
  timeout?: string;
  screenshot: boolean;
  output: string;
}

export async function runCommand(options: RunCommandOptions): Promise<void> {
  const flags: ConfigLayer[] = [];
  if (options.timeout !== undefined) {
    // Anything but digits stays text, so that the check refuses it.
    const timeout = /^\d+$/.test(options.timeout) ? Number(options.timeout) : options.timeout;
    flags.push({ source: '--timeout', values: { timeout } });
  }
  if (!options.screenshot) flags.push({ source: '--no-screenshot', values: { screenshot: false } });

  let config;
  try {
    config = loadConfig(resolve(options.config), { label: options.config, flags });
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    console.error(configurationError(e.message));
    process.exit(2);
  }

  let result;
  try {
    result = await run({
      config,
      outputDir: options.output,
      headed: options.headed,
      bail: options.bail,
    });
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    if (e.code === 'CONFIG_INVALID' || e.code === 'CONFIG_READ_ERROR') {
      console.error(configurationError(e.message));
      process.exit(2);
    }
    console.error(`Runtime error: ${e.message}`);
    process.exit(3);
  }

  printRunResult(result);
  process.exit(result.exitCode);
}

/** A list of problems starts on its own line. */
function configurationError(message = ''): string {
  return `Configuration error:${message.startsWith('\n') ? '' : ' '}${message}`;
}
