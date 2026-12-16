// ─── Config ──────────────────────────────────────────────────────────────────

/** The values `extends` accepts. Each names its version, so none looks like a default. */
export const PLATFORMS = ['shopware6.6', 'shopware6.7'] as const;
export type Platform = (typeof PLATFORMS)[number];

export interface HeronCheckout {
  /** Payment method label as shown in checkout. Default: Invoice. */
  paymentMethod?: string;
  /** Shipping method label as shown in checkout. Default: the store's preselected method. */
  shippingMethod?: string;
  /** The guest's email address. Default: heron@example.com. */
  email?: string;
}

/** Used when `checkout.email` isn't set. */
export const DEFAULT_GUEST_EMAIL = 'heron@example.com';

export interface HeronConfig {
  /** Recipe to build on. */
  extends: Platform;
  baseUrl: string;
  checkout?: HeronCheckout;
  scenarios?: string[];
  selectors?: Record<string, string>;
  /** Milliseconds to wait for an element. Default: 10000. */
  timeout?: number;
  /** Milliseconds a page may take to load. Default: 30000. */
  pageTimeout?: number;
  screenshot?: boolean;
  productUrl?: string;
  /** Exact hosts where Heron may place real orders. Default: none. */
  placeRealOrdersOn?: string[];
}

// ─── Recipe ───────────────────────────────────────────────────────────────────

export type StepType =
  | 'navigate'
  | 'clickProduct'
  | 'addToCart'
  | 'openCart'
  | 'beginCheckout'
  | 'fillAddress'
  | 'selectShipping'
  | 'selectPayment'
  | 'placeOrder'
  | 'assertOrderConfirmation'
  | 'assertVisible'
  | 'assertText';

export interface RecipeStep {
  type: StepType;
  /** Only set on steps that are safe to repeat. Default: false. */
  retryable?: boolean;
  selector?: string;
  value?: string;
  url?: string;
}

export interface RecipeScenario {
  name: string;
  tags: string[];
  steps: RecipeStep[];
}

export interface Recipe {
  platform: string;
  /** How the platform is named to the user, such as "Shopware 6.7". */
  name: string;
  selectors: Record<string, string>;
  scenarios: Record<string, RecipeScenario>;
}

// ─── Execution Plan ───────────────────────────────────────────────────────────

export interface Step {
  type: StepType;
  retryable?: boolean;
  selector?: string;
  value?: string;
  url?: string;
}

export interface Scenario {
  name: string;
  tags: string[];
  steps: Step[];
}

export interface ExecutionPlan {
  baseUrl: string;
  checkout: HeronCheckout & { email: string };
  scenarios: Scenario[];
  timeout: number;
  pageTimeout: number;
  screenshot: boolean;
  selectors: Record<string, string>;
  /** Names of the selectors set in heron.yml. */
  customSelectors: string[];
  productUrl?: string;
  /** Parsed by `parseOrderHosts`. */
  placeRealOrdersOn: string[];
}

// ─── Results ──────────────────────────────────────────────────────────────────

export type StepStatus = 'pass' | 'fail' | 'skip';

/**
 * - `store`: the store answered 5xx
 * - `slow`: a page, or a request the step waits for, was still loading when time ran out
 * - `environment`: the first page couldn't be reached, so nothing was checked
 * - `unclear`: nothing proves which side is at fault
 */
export type FailureCause = 'store' | 'slow' | 'environment' | 'unclear';

export interface SlowestPage {
  address: string;
  /** Milliseconds until the page could be used. */
  duration: number;
}

export interface StepResult {
  step: Step;
  status: StepStatus;
  duration: number;
  error?: string;
  /** Set on every failed step. */
  cause?: FailureCause;
  /** What to do about the failure. */
  advice?: string;
  /** Facts that narrow the failure down. */
  evidence?: string[];
  /** Background problems during the step. Never the cause. */
  alsoSeen?: string[];
  /** Errors of earlier attempts. With status 'pass', the step is flaky. */
  earlierErrors?: string[];
  screenshotPath?: string;
}

export interface ScenarioResult {
  scenario: Scenario;
  status: StepStatus;
  duration: number;
  steps: StepResult[];
  /** 'sent' without 'confirmed' means an order may exist in the store. */
  order: 'not-sent' | 'sent' | 'confirmed';
  /** The confirmed order's number, as the store shows it. */
  orderNumber?: string;
  /** Set when the run stopped before the order because this host isn't in `placeRealOrdersOn`. */
  orderWithheldOn?: string;
  /** A guest customer in the store. 'possible' means the address step failed on the way. */
  customer: 'not-created' | 'possible' | 'created';
  /** The cause of the first failed step. */
  cause?: FailureCause;
  slowestPage?: SlowestPage;
}

export interface RunResult {
  baseUrl: string;
  platform: Platform;
  /** The platform as the user knows it, such as "Shopware 6.7". */
  platformName: string;
  duration: number;
  scenarios: ScenarioResult[];
  passed: number;
  failed: number;
  skipped: number;
  exitCode: 0 | 1 | 3;
}

// ─── Adapter ─────────────────────────────────────────────────────────────────

export interface AdapterContext {
  plan: ExecutionPlan;
  screenshotDir: string;
}

export interface AdapterInterface {
  currentUrl(): string;
  /** Called before each attempt at a step: what was seen earlier no longer counts. */
  beginAttempt(): void;
  /** Background problems since the attempt began. */
  alsoSeen(failed: boolean): string[];
  slowestPage(): SlowestPage | undefined;
  /** Facts about the page that help to explain why a step failed on it. */
  inspect(step: Step): Promise<string[]>;
  /** Checks that an order could be placed, without placing it. */
  checkOrderReady(): Promise<void>;
  navigate(url: string): Promise<void>;
  clickProduct(): Promise<void>;
  addToCart(): Promise<void>;
  openCart(): Promise<void>;
  beginCheckout(): Promise<void>;
  fillAddress(): Promise<void>;
  selectShipping(): Promise<void>;
  selectPayment(): Promise<void>;
  placeOrder(): Promise<void>;
  /** Returns the order number the confirmation page shows. */
  assertOrderConfirmation(): Promise<string>;
  assertVisible(selector: string): Promise<void>;
  assertText(selector: string, text: string): Promise<void>;
  screenshot(name: string): Promise<string>;
}
