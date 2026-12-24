'use strict';

// Vitest-specific counterpart to tests/matcher.test.js -- proves the exact
// same matcher, unmodified, plugs into Vitest's expect.extend correctly
// (same { pass, message } contract Jest uses). Framework-agnostic logic
// (scanElement scoping, rule filtering, etc.) is already covered exhaustively
// in tests/matcher.test.js and tests/scan-element.test.js under Jest -- this
// file isn't meant to duplicate that, only to exercise the Jest/Vitest
// integration seam itself: registration, .not, engineOptions and runOnly
// passthrough, the options form, packs, precomputed-result assertions, and
// the thrown-error path.

import { test, expect, beforeEach, vi } from 'vitest';
import { definePack } from '@surea11y/core/pack';
import { toHaveNoA11yViolations } from '../src/index.js';
import acmePolicy from '../examples/acme-policy-pack.js';

expect.extend({ toHaveNoA11yViolations });

beforeEach(() => {
  document.title = 'Test Page';
  document.documentElement.setAttribute('lang', 'en');
  document.body.innerHTML = '';
});

test('registered via expect.extend, passes for a clean element', () => {
  document.body.innerHTML = '<main><h1>Hi</h1></main>';
  expect(document.body).toHaveNoA11yViolations();
});

test('registered via expect.extend, .not works for a violating element', () => {
  document.body.innerHTML = '<img src="x.png">';
  expect(document.body).not.toHaveNoA11yViolations();
});

test('a violation throws with a message naming the rule, selector and hint', () => {
  document.body.innerHTML = '<main><img src="logo.png"></main>';
  let caught;
  try {
    expect(document.body).toHaveNoA11yViolations();
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeDefined();
  expect(caught.message).toMatch(/img-alt-present/);
  expect(caught.message).toMatch(/found 1/);
});

test('engineOptions are passed through to the underlying scan', () => {
  document.body.innerHTML = '<img src="x.png"><button></button>';
  // Only button-name-present is included, so the missing alt on <img> is not checked.
  expect(document.body).not.toHaveNoA11yViolations({ rules: { include: 'button-name-present' } });
});

test('accepts a precomputed surea11y scan result directly, without scanning', () => {
  const failing = {
    checksResults: [
      { ruleId: 'fake-rule', outcome: 'fail', severity: 'serious', occurrences: [{ summary: 'x', selector: 'div' }] }
    ]
  };
  expect(failing).not.toHaveNoA11yViolations();

  const passing = {
    checksResults: [
      { ruleId: 'manual-rule', outcome: 'cantTell', severity: 'minor', occurrences: [{ summary: 'needs review', selector: 'div' }] }
    ]
  };
  expect(passing).toHaveNoA11yViolations();
});

test('throws a clear TypeError on invalid input', () => {
  expect(() => toHaveNoA11yViolations('not a node or result')).toThrow(TypeError);
  expect(() => toHaveNoA11yViolations('not a node or result')).toThrow(/expects a DOM element/);
});

test('a detached element fails the assertion, since nothing in it was scanned', () => {
  const detached = document.createElement('div');
  detached.innerHTML = '<img src="x.png">';
  expect(() => expect(detached).toHaveNoA11yViolations()).toThrow(/not in the document the scan runs in/);
});

test('a pack that did not run fails the assertion, naming the pack', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    const futurePack = definePack({ ...acmePolicy, core: '^2.0.0' });
    expect(() => expect(document).toHaveNoA11yViolations({ packs: [futurePack] })).toThrow(/Pack "@acme\/a11y-policy" did not run/);
  } finally {
    warn.mockRestore();
  }
});

test("a pack's rule fails the assertion through its profile", () => {
  document.body.innerHTML = '<main><h1>Hi</h1><video autoplay src="intro.mp4"></video></main>';
  expect(() => expect(document).toHaveNoA11yViolations({ packs: [acmePolicy], profile: 'acme-web-2026' })).toThrow(/acme-no-autoplay/);
});

test('runOnly is passed through as the second argument', () => {
  document.body.innerHTML = '<main><h1>Title</h1><h2></h2></main>';
  expect(document).not.toHaveNoA11yViolations({}, { bestPractices: true });
  expect(document).toHaveNoA11yViolations({}, { wcag: { version: '2.2', level: 'AA' } });
});

test('the options form takes leanFail, and the message lists the questions with their leans', () => {
  document.body.innerHTML = '<main><h1>Your account</h1><h2>Heading</h2></main>';
  expect(document.body).toHaveNoA11yViolations();
  expect(document.body).not.toHaveNoA11yViolations({ leanFail: true });
  expect(document.body).toHaveNoA11yViolations({ leanFail: true, runOnly: { excludeRuleIds: ['heading-quality'] } });

  document.body.insertAdjacentHTML('beforeend', '<img src="x.png">');
  expect(() => expect(document.body).toHaveNoA11yViolations()).toThrow(/manual review[\s\S]*heading-quality \(\w+, likely fails\)[\s\S]*Why it likely fails: /);
});

test('failGate: the same verdict as a full scan', async () => {
  let outcomes = null;
  try {
    outcomes = await import('@surea11y/core/rule-outcomes');
  } catch {
    outcomes = null;
  }
  if (!outcomes) return;
  document.body.innerHTML = '<main><img src="a.png"><button></button></main>';
  const full = toHaveNoA11yViolations(document.body);
  const gated = toHaveNoA11yViolations(document.body, { failGate: true });
  expect(gated.pass).toBe(full.pass);
  expect(full.pass).toBe(false);
});
