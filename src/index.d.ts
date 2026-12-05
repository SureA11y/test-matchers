// Minimal type declarations -- no @types/jest or vitest import, so this
// package doesn't force a specific version of either on consumers. The scan
// result and engine options come from @surea11y/core's own types (shipped
// since core 1.9.0), so they stay in step with the engine. Both
// augmentation blocks below are verified safe to ship unconditionally,
// regardless of which (if either) testing framework a given consumer
// actually has installed:
//
//   - `declare module '@vitest/expect'` (Vitest's own home for the Assertion/
//     AsymmetricMatchersContaining interfaces as of Vitest 3+) is a no-op if
//     '@vitest/expect' is never resolved -- TypeScript only needs to merge it
//     if some other file in the program actually imports that module.
//   - `declare global { namespace jest { ... } }` likewise only takes effect
//     if something (e.g. @types/jest) already put a `jest` global in scope;
//     otherwise it just introduces an unused ambient namespace.
//
// So a consumer using only one framework -- or neither, e.g. a plain Node
// test runner calling toHaveNoA11yViolations() directly -- never sees an
// error from the other framework's block.

import type {
  Announcement,
  EngineOptions,
  LegacyTagRunOnly,
  RunOnly,
  ScanResult,
  StrictEngineOptions,
  StringList
} from '@surea11y/core';

export type { Announcement, EngineOptions, RunOnly, ScanResult, StrictEngineOptions };

/** core's 4th scan argument: a WCAG target, best practices, rule ids or tags. */
export type A11yRunOnly = RunOnly | LegacyTagRunOnly | StringList;

/**
 * What toHaveNoA11yViolations() reads from a precomputed result. Any
 * @surea11y/core ScanResult fits; so does a hand-built object with just
 * `checksResults`. A result whose `contextMatch.elementCount` is 0, or that
 * lists `skippedCustomRules` (@surea11y/core 1.10.0 and later) or
 * `skippedPacks` (1.11 and later), or a profile it was asked for and did
 * not run (`engine.profilesNotRun`, 1.15 and later), fails the assertion. A
 * custom rule the test excluded itself (`excluded: true`, core 1.12.0)
 * doesn't.
 */
export interface A11yScanResult {
  checksResults: ReadonlyArray<{ ruleId: string; outcome: string; severity?: string; occurrences: readonly unknown[] }>;
  /** How the scan's contextSelector resolved; null without one. */
  contextMatch?: { elementCount: number; unmatchedSelectors: string[] } | null;
  /** Custom rules that did not run, and why; `excluded` when the test's own selection left the rule out. */
  skippedCustomRules?: Array<{ id: string | null; reason: string; excluded?: true }>;
  /** Packs that did not run, and why. */
  skippedPacks?: Array<{ name: string | null; reason: string }>;
  /**
   * `version` is the @surea11y/core release that produced the result;
   * `profilesNotRun`, the profiles a scan of several was asked for and did
   * not run, and why.
   */
  engine?: {
    version?: string;
    profilesNotRun?: Array<{ profile: string; reason: string }>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** A rule result's severity, least to most severe. */
export type A11ySeverity = 'minor' | 'moderate' | 'serious' | 'critical';

/**
 * Which findings fail toHaveNoA11yViolations() and how its message lists
 * them: an assertion's own (its options form, or the third argument after
 * engineOptions and runOnly), or every assertion's default, set with
 * configureA11yMatchers(). Failures gate the assertion, counted by each
 * occurrence's own outcome; questions (cantTell) don't, unless `leanFail`
 * adds those that lean fail.
 */
export interface A11yGateOptions {
  /**
   * Only findings of rules of this severity or above fail the assertion, as
   * `surea11y scan --fail-on-severity` counts them; the message still lists
   * every failure, marking those below the level. null turns a configured
   * default off for one assertion. Needs @surea11y/binding-base 1.6.0.
   */
  failOnSeverity?: A11ySeverity | null;
  /**
   * Also fail on the questions that lean fail (core's leaningFailures(),
   * @surea11y/core 1.14.0 and later), leaving out the rules whose WCAG
   * criteria are all outside the scan's target. Default: false.
   */
  leanFail?: boolean;
  /** With leanFail: only the questions of rules mapped to a WCAG criterion in the target. */
  wcagOnly?: boolean;
  /** List every question in the failure message in full, with the steps that answer it. */
  howToCheck?: boolean;
  /**
   * Leave out of the scan the built-in rules core documents as never failing
   * (@surea11y/core 1.19 and later): the same failures, in less time. Their
   * questions leave the message, so not with leanFail. Default: false.
   */
  failGate?: boolean;
}

/** toHaveNoA11yViolations()'s options form, in place of (engineOptions, runOnly, options). */
export interface A11yMatcherOptions extends A11yGateOptions {
  /** core's third scan argument. Ignored for a precomputed result. */
  engineOptions?: EngineOptions | StrictEngineOptions | null;
  /** core's fourth scan argument. Ignored for a precomputed result. */
  runOnly?: A11yRunOnly | null;
}

export function toHaveNoA11yViolations(
  received: Node | ScanResult | A11yScanResult,
  engineOptions?: EngineOptions | StrictEngineOptions | null,
  runOnly?: A11yRunOnly | null,
  options?: A11yGateOptions | null
): { pass: boolean; message: () => string };
export function toHaveNoA11yViolations(
  received: Node | ScanResult | A11yScanResult,
  options: A11yMatcherOptions
): { pass: boolean; message: () => string };

/**
 * Sets what every toHaveNoA11yViolations() assertion uses unless it says
 * otherwise, from a setup file. An assertion's own options override each one
 * it gives. Called again, it replaces every default; null clears them.
 */
export function configureA11yMatchers(options: A11yGateOptions | null): void;

export interface ToHaveAnnouncedOptions {
  /**
   * Also count a text given to a region behind an open modal dialog, which
   * assistive technology did not get. Default: false.
   */
  includeBehindModal?: boolean;
}

/**
 * Passes when a live region was given `expected` (the whole text, as a
 * string, or a RegExp; anything, when left out), as core's live-region
 * hook recorded it (getAnnouncements(), @surea11y/core 1.14.0 and later).
 * On an element, only the regions it is or contains count. Throws without
 * the hook: call installLiveRegionHook() in a setup file.
 */
export function toHaveAnnounced(
  received: Window | Document | Element,
  expected?: string | RegExp,
  options?: ToHaveAnnouncedOptions
): { pass: boolean; message: () => string };

/**
 * Installs @surea11y/core's internals hook in the test's jsdom window, so a
 * scan reads the names, states and roles web components set through a
 * private ElementInternals. Call it in a setup file, before any component is
 * defined. `win` defaults to the global `window`.
 */
export function installInternalsHook(win?: Window): void;

/**
 * Installs @surea11y/core's listener hook (1.14.0 and later) in the test's
 * jsdom window, so the keyboard rules see the click, key, focus and mouse
 * listeners added from script. Call it in a setup file, before any code
 * under test adds a listener. `win` defaults to the global `window`.
 */
export function installListenerHook(win?: Window): void;

/**
 * Installs @surea11y/core's live-region hook (1.14.0 and later) in the
 * test's jsdom window, so a scan sees what live regions were given and
 * toHaveAnnounced() can read it. Call it in a setup file. `win` defaults
 * to the global `window`. jsdom can't open a modal dialog: a test that
 * stands in for showModal() with `open` and aria-modal="true" passes
 * `{ assumeModal: true }` (@surea11y/core 1.16.0 and later) to have that
 * dialog taken as modal, and scans with `engineOptions.assumeModal: true`.
 */
export function installLiveRegionHook(win?: Window, options?: LiveRegionHookOptions): void;

/** Options of installLiveRegionHook(). */
export interface LiveRegionHookOptions {
  /** Take an open `<dialog aria-modal="true">` as modal, as `engineOptions.assumeModal` does for a scan. Default `false`. */
  assumeModal?: boolean;
}

interface A11yCustomMatchers<R = unknown> {
  toHaveNoA11yViolations(
    engineOptions?: EngineOptions | StrictEngineOptions | null,
    runOnly?: A11yRunOnly | null,
    options?: A11yGateOptions | null
  ): R;
  toHaveNoA11yViolations(options: A11yMatcherOptions): R;
  toHaveAnnounced(expected?: string | RegExp, options?: ToHaveAnnouncedOptions): R;
}

declare global {
  namespace jest {
    interface Matchers<R> extends A11yCustomMatchers<R> {}
  }
}

declare module '@vitest/expect' {
  interface Assertion<T = any> extends A11yCustomMatchers<T> {}
  interface AsymmetricMatchersContaining extends A11yCustomMatchers {}
}
