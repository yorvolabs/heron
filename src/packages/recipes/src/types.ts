// ─── Config ──────────────────────────────────────────────────────────────────

export type Platform = 'shopware' | 'shopware67';

export interface HeronAuth {
  username?: string;
  password?: string;
}

export interface HeronEnvironment {
  baseUrl: string;
}

export interface HeronCheckout {
  /** Payment method label as shown in checkout. Default: Invoice. */
  paymentMethod?: string;
  /** Shipping method label as shown in checkout. Default: the store's preselected method. */
  shippingMethod?: string;
}

export interface HeronConfig {
  /** Recipe to build on. */
  extends: Platform;
  baseUrl: string;
  auth?: HeronAuth;
  checkout?: HeronCheckout;
  environments?: Record<string, HeronEnvironment>;
  scenarios?: string[];
  selectors?: Record<string, string>;
  timeout?: number;
  screenshot?: boolean;
  continueOnFailure?: boolean;
  productUrl?: string;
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
  auth: HeronAuth;
  checkout: HeronCheckout;
  scenarios: Scenario[];
  timeout: number;
  screenshot: boolean;
  continueOnFailure: boolean;
  selectors: Record<string, string>;
  productUrl?: string;
}

// ─── Results ──────────────────────────────────────────────────────────────────

export type StepStatus = 'pass' | 'fail' | 'skip';

export interface StepResult {
  step: Step;
  status: StepStatus;
  duration: number;
  error?: string;
  screenshotPath?: string;
}

export interface ScenarioResult {
  scenario: Scenario;
  status: StepStatus;
  duration: number;
  steps: StepResult[];
}

export interface RunResult {
  baseUrl: string;
  platform: Platform;
  duration: number;
  scenarios: ScenarioResult[];
  passed: number;
  failed: number;
  skipped: number;
}

// ─── Adapter ─────────────────────────────────────────────────────────────────

export interface AdapterContext {
  plan: ExecutionPlan;
  screenshotDir: string;
}

export interface AdapterInterface {
  navigate(url: string): Promise<void>;
  clickProduct(): Promise<void>;
  addToCart(): Promise<void>;
  openCart(): Promise<void>;
  beginCheckout(): Promise<void>;
  fillAddress(auth: HeronAuth): Promise<void>;
  selectShipping(): Promise<void>;
  selectPayment(): Promise<void>;
  placeOrder(): Promise<void>;
  assertOrderConfirmation(): Promise<void>;
  assertVisible(selector: string): Promise<void>;
  assertText(selector: string, text: string): Promise<void>;
  screenshot(name: string): Promise<string>;
}
