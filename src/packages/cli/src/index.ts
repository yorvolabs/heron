import { Command } from 'commander';
import { runInit } from './commands/init.js';
import { runCommand } from './commands/run.js';

declare const HERON_VERSION: string;

const program = new Command();

program
  .name('heron')
  .description("Checks an online store's checkout after a deployment")
  .version(HERON_VERSION);

program
  .command('init')
  .description('Scaffold a heron.yml config file')
  .option('--platform <platform>', 'The store to check, such as shopware6.7')
  .option('--force', 'Overwrite existing heron.yml', false)
  .action((opts) => runInit(opts));

program
  .command('run')
  .description('Run validation scenarios')
  .option('-c, --config <path>', 'Path to config file', './heron.yml')
  .option('--headed', 'Run browser in headed mode', false)
  .option('--bail', 'Stop after the first failed scenario', false)
  .option('--timeout <ms>', 'How long to wait for an element, in milliseconds')
  .option('--no-screenshot', 'Disable screenshots on failure')
  .option('--output <dir>', 'Report output directory', './heron-report')
  .action((opts) => runCommand(opts));

program.parse(process.argv);
