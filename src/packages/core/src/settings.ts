import { hasAtSignAfterHost, parseOrderHosts, PLATFORMS, resolveRecipe } from '@heron/recipes';
import type { HeronCheckout, HeronConfig, Platform, Recipe } from '@heron/recipes';

/**
 * Settings from one place: the file, one environment variable or one flag.
 * `source` starts every problem the layer causes, so the user knows where to look.
 */
export interface ConfigLayer {
  source: string;
  values: unknown;
}

/** Everything that sets a setting, from lowest to highest priority. */
export interface ConfigSources {
  /** The parsed file, or a config given in code. */
  config: ConfigLayer;
  /** Only the variables that start with HERON_ are read. */
  env?: Readonly<Record<string, string | undefined>>;
  flags?: readonly ConfigLayer[];
}

/** More lines than this would bury the first problems. */
const MAX_PROBLEMS = 20;

/** Timers can't hold more than this, and would fire at once. */
const MAX_MILLISECONDS = 2 ** 31 - 1;

// ─── The settings ────────────────────────────────────────────────────────────

type Check = (value: unknown, name: string) => string | undefined;

/** One entry per key of the type: a key missing here, or one too many, doesn't compile. */
const SETTINGS: { readonly [K in keyof Required<HeronConfig>]: Check } = {
  extends: (v) =>
    typeof v === 'string' && PLATFORMS.includes(v as Platform)
      ? undefined
      : `"extends" must be one of: ${PLATFORMS.join(', ')}.`,
  baseUrl: (v, name) => text(v, name) ?? addressProblem(v as string),
  checkout: () => undefined, // A section: checked key by key.
  scenarios: (v, name) => {
    if (!Array.isArray(v)) return `"${name}" must be a list, for example: [guest_checkout]`;
    if (v.length === 0) return `"${name}" is an empty list. Name a scenario, or remove the key to run all.`;
    const notText = v.findIndex((entry) => typeof entry !== 'string' || entry === '');
    if (notText !== -1) return `The ${ordinal(notText + 1)} entry of "${name}" must be a scenario's name.`;
    const twice = v.findIndex((entry, i) => v.indexOf(entry) !== i);
    if (twice !== -1) return `The ${ordinal(twice + 1)} entry of "${name}" repeats an earlier one.`;
    return undefined;
  },
  selectors: () => undefined, // A section: checked key by key.
  timeout: (v, name) => milliseconds(v, name, 10_000),
  pageTimeout: (v, name) => milliseconds(v, name, 30_000),
  screenshot: (v, name) => (typeof v === 'boolean' ? undefined : `"${name}" must be true or false, without quotes.`),
  productUrl: (v, name) => text(v, name), // Its host is checked once baseUrl is known.
  placeRealOrdersOn: (v) => {
    try {
      parseOrderHosts(v);
      return undefined;
    } catch (err: unknown) {
      return (err as Error).message;
    }
  },
};

const CHECKOUT: { readonly [K in keyof Required<HeronCheckout>]: Check } = {
  paymentMethod: text,
  shippingMethod: text,
  email: (v, name) =>
    text(v, name) ??
    (/^[^\s@]+@[^\s@]+$/.test(v as string) ? undefined : `"${name}" must be an email address, such as heron@example.com.`),
};

const SECTIONS = { checkout: CHECKOUT } as const;

/** Keys that did something once, or will: each says what to do instead. */
const RETIRED: Readonly<Record<string, string>> = {
  continueOnFailure:
    '"continueOnFailure" was removed. A failed step always ends its scenario, and the other ' +
    'scenarios still run. To stop after the first failed scenario, use --bail.',
  environments: '"environments" is not supported yet. Use one file per store, or set HERON_BASE_URL.',
  auth:
    '"auth" is not supported: Heron can\'t sign in to a store yet. ' +
    'For the guest\'s email address, use "email" under "checkout".',
};

const ENVIRONMENT: Readonly<Record<string, keyof HeronConfig>> = {
  HERON_BASE_URL: 'baseUrl',
};

const RETIRED_ENVIRONMENT: Readonly<Record<string, string>> = {
  HERON_AUTH_USERNAME:
    'HERON_AUTH_USERNAME is not read any more: Heron can\'t sign in to a store yet. ' +
    'For the guest\'s email address, use "email" under "checkout" in the file.',
  HERON_AUTH_PASSWORD: 'HERON_AUTH_PASSWORD is not read any more: Heron can\'t sign in to a store yet.',
};

// ─── Checking ────────────────────────────────────────────────────────────────

class Problems {
  readonly lines: string[] = [];
  add(source: string, line: string): void {
    this.lines.push(`${source}: ${line}`);
  }
  /** For a line that names its source itself. */
  addLine(line: string): void {
    this.lines.push(line);
  }
}

/**
 * The one check of the settings: reads every source, merges them and reports every problem at once,
 * as one CONFIG_INVALID error. Values are never printed, because any of them could be a password
 * in the wrong place.
 */
export function checkConfig(sources: ConfigSources): HeronConfig {
  const problems = new Problems();
  const layers = [sources.config, ...environmentLayers(sources.env ?? {}, problems), ...(sources.flags ?? [])];
  const merged: Record<string, unknown> = {};
  const sourceOf: Record<string, string> = {};
  const written = new Set<string>();

  for (const { source, values } of layers) {
    if (!isSection(values)) {
      problems.add(source, 'must contain settings, one per line, such as "baseUrl: https://staging.example.com".');
      continue;
    }
    for (const key of Object.keys(values)) written.add(key);
    for (const [key, value] of Object.entries(checkTopLevel(values, source, problems))) {
      merged[key] = value;
      sourceOf[key] = source;
    }
  }

  // A file that isn't settings at all has said so already.
  const isSettings = isSection(sources.config.values);
  if (isSettings && !written.has('extends')) problems.add(sources.config.source, '"extends" is required.');
  if (isSettings && !written.has('baseUrl')) {
    problems.add(sources.config.source, '"baseUrl" is required. Set it here or in HERON_BASE_URL.');
  }

  const recipe = typeof merged.extends === 'string' ? recipeOf(merged.extends) : undefined;
  if (recipe) checkAgainstRecipe(merged, sourceOf, recipe, problems);
  if (typeof merged.productUrl === 'string' && typeof merged.baseUrl === 'string') {
    const problem = productUrlProblem(merged.productUrl, merged.baseUrl);
    if (problem) problems.add(sourceOf.productUrl!, problem);
  }

  if (problems.lines.length > 0) {
    const shown = problems.lines.slice(0, MAX_PROBLEMS);
    const more = problems.lines.length - shown.length;
    if (more > 0) shown.push(`… and ${more} more.`);
    throw Object.assign(new Error(shown.map((l) => `\n  ${l}`).join('')), {
      code: 'CONFIG_INVALID',
      problems: problems.lines,
    });
  }
  return merged as unknown as HeronConfig;
}

/** Returns the settings that are set and valid. Nothing after the colon of a section or list means "not set". */
function checkTopLevel(values: Record<string, unknown>, source: string, problems: Problems): Record<string, unknown> {
  const valid: Record<string, unknown> = {};
  for (const [i, [key, value]] of Object.entries(values).entries()) {
    const retired = own(RETIRED, key);
    if (retired !== undefined) {
      problems.add(source, retired);
      continue;
    }
    const check = own(SETTINGS, key);
    if (check === undefined) {
      problems.add(source, unknownKey(key, i, undefined, Object.keys(SETTINGS)));
      continue;
    }
    const isSectionKey = key === 'checkout' || key === 'selectors';
    const isList = key === 'scenarios' || key === 'placeRealOrdersOn';
    if (value === null && (isSectionKey || isList)) continue;
    if (value === null || value === undefined) {
      problems.add(source, key === 'extends' ? check(value, key)! : `"${key}" has no value. Give it one, or remove the key.`);
      continue;
    }
    if (isSectionKey) {
      if (!isSection(value)) {
        problems.add(source, `"${key}" must be a section, with its settings indented below it.`);
        continue;
      }
      if (key === 'selectors') {
        // Their names depend on the recipe, so they are checked later. Here only that each is text.
        const selectors = checkSelectorValues(value, source, problems);
        if (selectors) valid[key] = selectors;
      } else {
        const section = checkSection(SECTIONS.checkout, key, value, source, problems);
        if (section) valid[key] = section;
      }
      continue;
    }
    const problem = check(value, key);
    if (problem) problems.add(source, problem);
    else valid[key] = value;
  }
  return valid;
}

function checkSection(
  table: Readonly<Record<string, Check>>,
  name: string,
  values: Record<string, unknown>,
  source: string,
  problems: Problems
): Record<string, unknown> | undefined {
  const valid: Record<string, unknown> = {};
  let ok = true;
  for (const [i, [key, value]] of Object.entries(values).entries()) {
    const check = own(table, key);
    if (check === undefined) {
      problems.add(source, unknownKey(key, i, name, Object.keys(table)));
      ok = false;
      continue;
    }
    const problem =
      value === null || value === undefined
        ? `"${key}" under "${name}" has no value. Give it one, or remove the key.`
        : check(value, key)?.replace(`"${key}"`, `"${key}" under "${name}"`);
    if (problem) {
      problems.add(source, problem);
      ok = false;
    } else {
      valid[key] = value;
    }
  }
  return ok ? valid : undefined;
}

function checkSelectorValues(
  values: Record<string, unknown>,
  source: string,
  problems: Problems
): Record<string, string> | undefined {
  let ok = true;
  for (const [i, [key, value]] of Object.entries(values).entries()) {
    if (key === '<<') {
      problems.add(source, unknownKey(key, i, 'selectors', []));
      ok = false;
    } else if (typeof value !== 'string' || value.trim() === '') {
      problems.add(source, `${keyName(key, i, 'selectors')} must be a CSS selector, as text.`);
      ok = false;
    }
  }
  return ok ? { ...(values as Record<string, string>) } : undefined;
}

function checkAgainstRecipe(
  merged: Record<string, unknown>,
  sourceOf: Record<string, string>,
  recipe: Recipe,
  problems: Problems
): void {
  const selectors = merged.selectors as Record<string, string> | undefined;
  if (selectors) {
    const names = Object.keys(recipe.selectors);
    for (const [i, key] of Object.keys(selectors).entries()) {
      if (!Object.hasOwn(recipe.selectors, key)) {
        problems.add(sourceOf.selectors!, unknownKey(key, i, 'selectors', names, recipe.platform));
      }
    }
  }

  const scenarios = merged.scenarios as string[] | undefined;
  if (scenarios) {
    const names = Object.keys(recipe.scenarios);
    for (const [i, name] of scenarios.entries()) {
      if (Object.hasOwn(recipe.scenarios, name)) continue;
      // The entry isn't printed: it is a value. The scenarios' names are ours.
      const near = closest(name, names);
      problems.add(
        sourceOf.scenarios!,
        `The ${ordinal(i + 1)} entry of "scenarios" is not a scenario of ${recipe.platform}. ` +
          (near ? `Did you mean "${near}"?` : `Available: ${names.join(', ')}.`)
      );
    }
  }
}

/**
 * Checks the HERON_ variables and turns the known ones into layers. A pipeline passes a missing
 * secret as an empty variable: going on without it would check the store from the file instead.
 */
function environmentLayers(env: Readonly<Record<string, string | undefined>>, problems: Problems): ConfigLayer[] {
  const layers: ConfigLayer[] = [];
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('HERON_') || value === undefined) continue;
    const shown = /^HERON_[A-Z0-9_]{1,40}$/.test(name) ? name : 'A variable that starts with HERON_';
    const retired = own(RETIRED_ENVIRONMENT, name);
    const key = own(ENVIRONMENT, name);
    if (retired !== undefined) problems.addLine(retired);
    else if (key === undefined) {
      const near = shown === name ? closest(name, Object.keys(ENVIRONMENT)) : undefined;
      problems.addLine(
        `${shown} is not a setting.` +
          (near ? ` Did you mean ${near}?` : ` Heron reads: ${Object.keys(ENVIRONMENT).join(', ')}.`)
      );
    } else if (value === '') problems.addLine(`${name} is set but empty. Give it a value or remove it.`);
    else layers.push({ source: name, values: { [key]: value } });
  }
  return layers;
}

// ─── Single values ───────────────────────────────────────────────────────────

function text(v: unknown, name: string): string | undefined {
  if (typeof v !== 'string') return `"${name}" must be text.`;
  if (v.trim() === '') return `"${name}" is empty. Give it a value, or remove the key.`;
  return undefined;
}

function milliseconds(v: unknown, name: string, example: number): string | undefined {
  return Number.isInteger(v) && (v as number) > 0 && (v as number) <= MAX_MILLISECONDS
    ? undefined
    : `"${name}" must be a number of milliseconds above 0, such as ${example}.`;
}

/** The value itself isn't printed: it may contain a password. */
function addressProblem(value: string): string | undefined {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (url && /^https?:$/.test(url.protocol) && !hasAtSignAfterHost(url)) return undefined;
  return (
    '"baseUrl" must be a full address, such as https://staging.example.com.' +
    (value.includes('@') ? ' In a user name or password, write / as %2F, ? as %3F, # as %23 and @ as %40.' : '')
  );
}

/** A path, or a full address on the store's own host. Anything that leads elsewhere is refused. */
function productUrlProblem(value: string, baseUrl: string): string | undefined {
  const advice = '"productUrl" must be a path, such as /My-product/SKU123, or a full address on the host of "baseUrl".';
  if (!value.startsWith('/') && !/^https?:\/\//i.test(value)) return advice;
  const base = new URL(baseUrl);
  const url = URL.canParse(value, base.href) ? new URL(value, base) : undefined;
  if (!url || hasAtSignAfterHost(url)) return advice;
  if (url.protocol !== base.protocol || url.host !== base.host) {
    return '"productUrl" leads to another host than "baseUrl". Use a path, such as /My-product/SKU123.';
  }
  return undefined;
}

// ─── Names ───────────────────────────────────────────────────────────────────

function unknownKey(key: string, index: number, section: string | undefined, valid: string[], platform?: string): string {
  const where = platform ? ` of ${platform}` : '';
  const what = section === 'selectors' ? `is not a selector${where}.` : 'is not a setting.';
  if (key === '<<') {
    return `${section ? `Under "${section}", a` : 'A'} YAML merge ("<<") is not supported. Write the settings out in full.`;
  }
  const name = keyName(key, index, section);
  if (!isPrintable(key)) return `${name} ${what}`;
  const near = closest(key, valid);
  return `${name} ${what} ` + (near ? `Did you mean "${near}"?` : `Valid: ${valid.join(', ')}.`);
}

/** A key that could be a password is named by its place instead. */
function keyName(key: string, index: number, section: string | undefined): string {
  if (isPrintable(key)) return section ? `"${key}" under "${section}"` : `"${key}"`;
  return `The ${ordinal(index + 1)} key${section ? ` under "${section}"` : ''}`;
}

function isPrintable(key: string): boolean {
  return /^[A-Za-z_-]{1,30}$/.test(key);
}

/** The valid name meant by a small slip: a typo, the wrong case, or the first part of the name. */
function closest(key: string, valid: string[]): string | undefined {
  const k = key.toLowerCase();
  let best: { name: string; distance: number } | undefined;
  for (const name of valid) {
    const distance = editDistance(k, name.toLowerCase());
    if (!best || distance < best.distance) best = { name, distance };
  }
  if (best && best.distance <= Math.max(1, Math.min(3, Math.floor(key.length / 4)))) return best.name;
  if (k.length >= 4) {
    const starts = valid.filter((name) => name.toLowerCase().startsWith(k));
    if (starts.length === 1) return starts[0];
  }
  return undefined;
}

/** Optimal string alignment distance: insertions, deletions, substitutions, and swaps of two neighbours. */
function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return Infinity;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]!;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Own keys only, so that "constructor" or "__proto__" never find something inherited. */
function own<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

function isSection(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function recipeOf(platform: string): Recipe | undefined {
  return PLATFORMS.includes(platform as Platform) ? resolveRecipe(platform as Platform) : undefined;
}

function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}
