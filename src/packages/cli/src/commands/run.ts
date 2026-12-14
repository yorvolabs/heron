import { resolve } from 'path';
import { loadConfig, run } from '@heron/core';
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
  let config;

  try {
    config = loadConfig(resolve(options.config));
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    console.error(`Configuration error: ${e.message}`);
    process.exit(2);
  }

  if (options.timeout !== undefined) {
    config.timeout = Number(options.timeout);
  }
  if (!options.screenshot) {
    config.screenshot = false;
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
      console.error(`Configuration error: ${e.message}`);
      process.exit(2);
    }
    console.error(`Runtime error: ${e.message}`);
    process.exit(3);
  }

  printRunResult(result);
  process.exit(result.failed > 0 ? 1 : 0);
}
