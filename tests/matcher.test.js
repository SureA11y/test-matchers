'use strict';

const { toHaveNoA11yViolations } = require('../src/matcher');
const { scanElement } = require('../src/scan-element');

beforeEach(() => {
  document.title = 'Test Page';
  document.documentElement.setAttribute('lang', 'en');
  document.body.innerHTML = '';
});

test('passes when the element has no accessibility violations', () => {
  document.body.innerHTML = '<main><h1>Hi</h1></main>';
  const { pass } = toHaveNoA11yViolations(document.body, { tags: { include: 'wcag2a' } });
  expect(pass).toBe(true);
});

test('fails with a descriptive message when the element has a violation', () => {
  document.body.innerHTML = '<main><img src="x.png"></main>';
  const { pass, message } = toHaveNoA11yViolations(document.body, { rules: { include: 'img-alt-present' } });
  expect(pass).toBe(false);
  expect(message()).toMatch(/img-alt-present/);
  expect(message()).toMatch(/found 1/);
});

test('document-wide rules are notApplicable (not fail) when scanning a scoped element, since a subtree is not the whole page', () => {
  document.title = ''; // would break page-title-present if it applied here
  document.body.innerHTML = '<div id="widget"><main><h1>Hi</h1></main></div>';
  const widget = document.getElementById('widget');

  const { pass } = toHaveNoA11yViolations(widget, { rules: { include: 'page-title-present' } });

  expect(pass).toBe(true);
});

test('document-wide rules still fail when scanning the whole document directly', () => {
  document.title = ''; // no <title> text -- deliberately breaks page-title-present
  document.body.innerHTML = '<main><h1>Hi</h1></main>';

  const { pass, message } = toHaveNoA11yViolations(document, { rules: { include: 'page-title-present' } });

  expect(pass).toBe(false);
  expect(message()).toMatch(/page-title-present/);
});

test('accepts a precomputed surea11y result directly, without scanning', () => {
  const fakeResult = {
    checksResults: [
      { ruleId: 'fake-rule', outcome: 'fail', severity: 'serious', occurrences: [{ summary: 'x', selector: 'div' }] }
    ]
  };
  const { pass } = toHaveNoA11yViolations(fakeResult);
  expect(pass).toBe(false);
});

test('cantTell-only results pass (do not gate the assertion)', () => {
  const fakeResult = {
    checksResults: [
      { ruleId: 'manual-rule', outcome: 'cantTell', severity: 'minor', occurrences: [{ summary: 'needs review', selector: 'div' }] }
    ]
  };
  const { pass } = toHaveNoA11yViolations(fakeResult);
  expect(pass).toBe(true);
});

test('a failing result also surfaces cantTell rules for visibility, without them counting as failures', () => {
  const fakeResult = {
    checksResults: [
      { ruleId: 'fail-rule', outcome: 'fail', severity: 'serious', occurrences: [{ summary: 'broken', selector: 'div' }] },
      { ruleId: 'manual-rule', outcome: 'cantTell', severity: 'minor', occurrences: [{ summary: 'needs review', selector: 'span' }] }
    ]
  };
  const { pass, message } = toHaveNoA11yViolations(fakeResult);
  expect(pass).toBe(false);
  expect(message()).toMatch(/manual-rule/);
  expect(message()).toMatch(/cantTell/);
});

test('passes engineOptions through to the underlying scan', () => {
  document.body.innerHTML = '<img src="x.png"><button></button>';
  const { pass } = toHaveNoA11yViolations(document.body, { rules: { include: 'button-name-present' } });
  expect(pass).toBe(false); // button-name-present fails; img-alt-present is excluded by rules.include
});

test('throws a clear TypeError on invalid input', () => {
  expect(() => toHaveNoA11yViolations('not a node or result')).toThrow(TypeError);
  expect(() => toHaveNoA11yViolations('not a node or result')).toThrow(/expects a DOM element/);
});

test('registered via expect.extend, works as a real Jest matcher', () => {
  expect.extend({ toHaveNoA11yViolations });
  document.body.innerHTML = '<main><h1>Hi</h1></main>';
  expect(document.body).toHaveNoA11yViolations();
});

test('registered via expect.extend, .not. works for a violating element', () => {
  expect.extend({ toHaveNoA11yViolations });
  document.body.innerHTML = '<img src="x.png">';
  expect(document.body).not.toHaveNoA11yViolations();
});

test('fails when the element is not in the document, since nothing in it was scanned', () => {
  const detached = document.createElement('div');
  detached.innerHTML = '<img src="x.png">';

  const { pass, message } = toHaveNoA11yViolations(detached);

  expect(pass).toBe(false);
  expect(message()).toMatch(/left out what it was asked to check/);
  expect(message()).toMatch(/not in the document the scan runs in/);
  expect(message()).toMatch(/Nothing was scanned/);
  expect(message()).not.toMatch(/No accessibility violations found/);
});

test('fails when a custom rule did not run, naming the rule and the reason', () => {
  document.body.innerHTML = '<main><h1>Hi</h1></main>';
  const brokenRule = { id: 'team-broken-rule', meta: {}, runInPage: 'not a function' };

  const { pass, message } = toHaveNoA11yViolations(document.body, { customRules: [brokenRule] });

  expect(pass).toBe(false);
  expect(message()).toMatch(/Custom rule "team-broken-rule" did not run: runInPage/);
});

test('a custom rule the test excluded does not fail the assertion; one the scan skipped still does', () => {
  document.body.innerHTML = '<main><h1>Hi</h1></main>';
  const rule = (id) => ({
    id,
    meta: { title: id, description: id, tags: ['org'], wcagSc: [], type: 'automatic' },
    runInPage: "function (ctx) { return { ruleId: ctx.rule.ruleId, outcome: 'pass', occurrences: [] }; }"
  });
  const engineOptions = { customRules: [rule('org-a'), rule('org-b')] };

  const excluded = toHaveNoA11yViolations(document.body, engineOptions, { includeRuleIds: ['org-a', 'org-b'], excludeRuleIds: ['org-b'] });
  expect(excluded.pass).toBe(true);

  const skipped = toHaveNoA11yViolations(document.body, { customRules: [rule('org-a'), { id: 'org-c', runInPage: 'not a function' }] });
  expect(skipped.pass).toBe(false);
  expect(skipped.message()).toMatch(/Custom rule "org-c" did not run/);
});

test('a precomputed result whose scope matched nothing fails; one whose scope partly matched does not', () => {
  const noMatch = { checksResults: [], contextMatch: { elementCount: 0, unmatchedSelectors: ['#app'] } };
  expect(toHaveNoA11yViolations(noMatch).pass).toBe(false);
  expect(toHaveNoA11yViolations(noMatch).message()).toMatch(/"#app"/);

  const partMatch = { checksResults: [], contextMatch: { elementCount: 1, unmatchedSelectors: ['#gone'] } };
  expect(toHaveNoA11yViolations(partMatch).pass).toBe(true);
});

test('the failure message ends with the core release that produced the result', () => {
  document.body.innerHTML = '<main><img src="x.png"></main>';
  const { message } = toHaveNoA11yViolations(document.body, { rules: { include: 'img-alt-present' } });
  expect(message()).toMatch(/Scanned with @surea11y\/core \d+\.\d+\.\d+\.$/);
});

test('locates a finding inside a shadow root through its host', () => {
  document.body.innerHTML = '<main><div id="host"></div></main>';
  document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML = '<img src="x.png">';

  const { pass, message } = toHaveNoA11yViolations(document.body, {
    includeShadowDom: true,
    rules: { include: 'img-alt-present' }
  });

  expect(pass).toBe(false);
  expect(message()).toMatch(/at .*#host >>> .*img/);
});

test('an engineOptions rule or tag list that names nothing throws INVALID_RUN_ONLY instead of passing', () => {
  document.body.innerHTML = '<main><img src="x.png"></main>';
  let caught;
  try {
    toHaveNoA11yViolations(document.body, { rules: { include: 'img-alt-presnt' } });
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeDefined();
  expect(caught.code).toBe('INVALID_RUN_ONLY');
  expect(caught.message).toMatch(/img-alt-presnt/);
});

describe('packs', () => {
  const { definePack } = require('@surea11y/core/pack');
  const acmePolicy = require('../examples/acme-policy-pack');

  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    console.warn.mockRestore();
  });

  test('fails when a pack did not run, naming the pack and the reason', () => {
    document.body.innerHTML = '<main><h1>Hi</h1><video autoplay src="intro.mp4"></video></main>';
    const futurePack = definePack({ ...acmePolicy, core: '^2.0.0' });

    const { pass, message } = toHaveNoA11yViolations(document, { packs: [futurePack] });

    expect(pass).toBe(false);
    expect(message()).toMatch(/left out what it was asked to check/);
    expect(message()).toMatch(/Pack "@acme\/a11y-policy" did not run: it supports core \^2\.0\.0/);
  });

  test("a pack that runs fails the assertion on the pack's finding", () => {
    document.body.innerHTML = '<main><h1>Hi</h1><video autoplay src="intro.mp4"></video></main>';

    const { pass, message } = toHaveNoA11yViolations(document, { packs: [acmePolicy], profile: 'acme-web-2026' });

    expect(pass).toBe(false);
    expect(message()).toMatch(/found 1:/);
    expect(message()).toMatch(/acme-no-autoplay \(serious\): This video plays with sound as the page opens\./);
  });

  test("a pack's profile passes a page that meets it", () => {
    document.body.innerHTML = '<main><h1>Hi</h1><video autoplay src="intro.mp4"></video></main>';
    document.querySelector('video').muted = true;
    expect(toHaveNoA11yViolations(document, { packs: [acmePolicy], profile: 'acme-web-2026' }).pass).toBe(true);
  });
});

describe('core 1.12', () => {
  test('without the internals hook, an unnamed custom element is a question, and a failure message says how to read it', () => {
    customElements.define('x-unhooked-button', class extends HTMLElement {});
    document.body.innerHTML = '<main><h1>Hi</h1><x-unhooked-button role="button"></x-unhooked-button></main>';
    expect(toHaveNoA11yViolations(document.body).pass).toBe(true);

    document.body.insertAdjacentHTML('beforeend', '<img src="x.png">');
    const { pass, message } = toHaveNoA11yViolations(document.body);
    expect(pass).toBe(false);
    expect(message()).toMatch(/1 custom element was asked about .*installInternalsHook\(\)/);
  });

  test('an empty heading fails a call with the best practices, and not a WCAG-only one', () => {
    document.body.innerHTML = '<main><h1>Title</h1><h2></h2></main>';

    const practices = toHaveNoA11yViolations(document.body, {}, { bestPractices: true });
    expect(practices.pass).toBe(false);
    expect(practices.message()).toMatch(/empty-heading/);

    expect(toHaveNoA11yViolations(document.body, {}, { wcag: { version: '2.2', level: 'AA' } }).pass).toBe(true);
    expect(toHaveNoA11yViolations(document.body, {}, { bestPractices: true, excludeRuleIds: ['empty-heading'] }).pass).toBe(true);
  });

  test('engineOptions.wcagLevel reaches the scan', () => {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    const result = scanElement(document.body, { wcagLevel: 'AA' }, { includeRuleIds: ['contrast-computable'] });
    expect(result.engine.wcagLevel).toBe('AA');
    expect(result.rulesResults.map((r) => r.ruleId)).toEqual(['wcag-1.4.3-contrast-minimum']);
    expect(toHaveNoA11yViolations(result).pass).toBe(true);
  });
});

describe('core 1.14', () => {
  const vagueHeading = '<main><h1>Your account</h1><h2>Heading</h2></main>';
  // image-redundant-alt is a best practice; heading-quality is WCAG 2.4.6's.
  const repeatedAlt = '<main><h1>Your account</h1><a href="/"><img src="home.png" alt="Home">Home</a></main>';

  test('failures are counted by each occurrence, so a failing rule\'s questions do not fail the assertion', () => {
    const result = {
      checksResults: [
        {
          ruleId: 'mixed-rule',
          outcome: 'fail',
          severity: 'serious',
          occurrences: [
            { summary: 'broken', selector: '#a', occurrenceOutcome: 'fail' },
            { summary: 'unsure', selector: '#b', occurrenceOutcome: 'cantTell' }
          ]
        },
        {
          ruleId: 'asking-rule',
          outcome: 'fail',
          severity: 'minor',
          occurrences: [{ summary: 'only asks', selector: '#c', occurrenceOutcome: 'cantTell' }]
        }
      ]
    };
    const { pass, message } = toHaveNoA11yViolations(result);
    expect(pass).toBe(false);
    expect(message()).toMatch(/found 1:\n\n1\) mixed-rule \(serious\): broken\n {3}at #a\n\n2 findings need manual review/);
    expect(message()).toMatch(/Questions, which only a person can answer: mixed-rule, asking-rule\.$/);

    const onlyQuestions = { checksResults: [result.checksResults[1]] };
    expect(toHaveNoA11yViolations(onlyQuestions).pass).toBe(true);
  });

  test('the message lists the questions that lean, with their leans, likely failures first, and the open ones by rule', () => {
    document.body.innerHTML = vagueHeading + '<div id="a"></div><div id="a"></div><img src="x.png">';
    const { message } = toHaveNoA11yViolations(document, {}, { wcag: { version: '2.1', level: 'AA' }, bestPractices: true });
    const text = message();
    expect(text).toMatch(/\d\) heading-quality \(\w+, likely fails\): .*\n {3}at .*h2\n.*\n(?: {3}Severity \w+: .*\n)? {3}Why it likely fails: /);
    expect(text).toMatch(/\d\) duplicate-id \(\w+, likely passes\): [\s\S]*Why it likely passes: [\s\S]*Caution: /);
    expect(text.indexOf('likely fails')).toBeLessThan(text.indexOf('likely passes'));
    expect(text).toMatch(/Open questions, which only a person can answer: .*manual-review/);
    expect(text).not.toMatch(/How to check:/);
  });

  test('howToCheck: true lists every question in full, with its steps', () => {
    document.body.innerHTML = vagueHeading + '<img src="x.png">';
    const { message } = toHaveNoA11yViolations(document.body, { howToCheck: true });
    expect(message()).toMatch(/heading-quality \(\w+, likely fails\)[\s\S]*How to check:\n {5}1\. [\s\S]*Passes when: [\s\S]*Fails when: /);
    expect(message()).toMatch(/manual-review \(\w+, needs review\)/);
    expect(message()).not.toMatch(/Open questions/);
    expect(message()).not.toMatch(/data-surea11y-jest-scope/); // manual-review, about the element itself
  });

  test('a question that leans fail passes by default, and fails with leanFail: true', () => {
    document.body.innerHTML = vagueHeading;
    expect(toHaveNoA11yViolations(document.body).pass).toBe(true);

    const { pass, message } = toHaveNoA11yViolations(document.body, { leanFail: true });
    expect(pass).toBe(false);
    expect(message()).toMatch(/^expected no accessibility violations or likely failures, but found 1 likely failure:\n\n1\) heading-quality \(\w+, likely fails\)/);
    expect(message()).toMatch(/Why it likely fails: /);
  });

  test('leanFail counts failures and likely failures apart, and wcagOnly leaves out the best-practice rules', () => {
    document.body.innerHTML = vagueHeading + '<img src="x.png">';
    const both = toHaveNoA11yViolations(document.body, { leanFail: true });
    expect(both.message()).toMatch(/found 1 failure and 1 likely failure:\n\n1\) img-alt-present [\s\S]*\n2\) heading-quality \(\w+, likely fails\)/);

    document.body.innerHTML = repeatedAlt;
    const runOnly = { includeRuleIds: ['image-redundant-alt'] };
    expect(toHaveNoA11yViolations(document.body, { runOnly, leanFail: true }).pass).toBe(false);
    expect(toHaveNoA11yViolations(document.body, { runOnly, leanFail: true, wcagOnly: true }).pass).toBe(true);
  });

  test('the options form carries engineOptions and runOnly', () => {
    document.body.innerHTML = vagueHeading + '<img src="x.png">';
    expect(toHaveNoA11yViolations(document.body, { engineOptions: { rules: { include: 'heading-quality' } }, leanFail: true }).pass).toBe(false);
    expect(toHaveNoA11yViolations(document.body, { engineOptions: { rules: { include: 'heading-quality' } } }).pass).toBe(true);
    expect(toHaveNoA11yViolations(document.body, { runOnly: { includeRuleIds: ['heading-quality'] }, leanFail: true }).pass).toBe(false);
    expect(toHaveNoA11yViolations(document.body, { runOnly: { wcag: { version: '2.2', level: 'AA' } } }).pass).toBe(false); // the <img>
  });

  test('registered via expect.extend, takes the options form', () => {
    expect.extend({ toHaveNoA11yViolations });
    document.body.innerHTML = vagueHeading;
    expect(document.body).toHaveNoA11yViolations();
    expect(document.body).not.toHaveNoA11yViolations({ leanFail: true });
    expect(() => expect(document.body).toHaveNoA11yViolations({ leanFail: true })).toThrow(/heading-quality \(\w+, likely fails\)/);
  });

  test('an options form it cannot read throws a TypeError', () => {
    document.body.innerHTML = vagueHeading;
    expect(() => toHaveNoA11yViolations(document.body, { leanFail: true, rules: { include: 'heading-quality' } })).toThrow(
      /no option named "rules".*Put engine options under engineOptions/
    );
    expect(() => toHaveNoA11yViolations(document.body, { leanFail: true }, { bestPractices: true })).toThrow(/give runOnly inside the options object/);
    expect(() => toHaveNoA11yViolations(document.body, { leanFail: 'yes' })).toThrow(/leanFail must be true or false/);
    expect(() => toHaveNoA11yViolations(document.body, { wcagOnly: true })).toThrow(/pass leanFail: true with it/);
  });

  test('a click handler set without the listener hook makes the message say how to have it judged', () => {
    document.body.innerHTML = '<main><h1>Hi</h1><div role="button" tabindex="0" onclick="save()">Save</div><img src="x.png"></main>';
    const { pass, message } = toHaveNoA11yViolations(document.body);
    expect(pass).toBe(false);
    expect(message()).toMatch(/judged without seeing the listeners the page adds from script\. Install the listener hook .*installListenerHook\(\)/);
  });

  test('toHaveAnnounced() throws, rather than passes or fails, without the live-region hook', () => {
    const { toHaveAnnounced } = require('../src/index');
    expect(() => toHaveAnnounced(document, 'Saved')).toThrow(/the live-region hook is not installed in this window[\s\S]*installLiveRegionHook\(\)/);
  });
});

describe('runOnly', () => {
  const duplicateIds = '<main><h1>Hi</h1><div id="a"></div><div id="a"></div></main>';

  test('a WCAG 2.1 target asks about 4.1.1 Parsing, which the errata count as met; EN 301 549 V3.2.1 still fails it', () => {
    document.body.innerHTML = duplicateIds + '<img src="x.png">';

    const wcag21 = toHaveNoA11yViolations(document, {}, { wcag: { version: '2.1', level: 'A' } });
    expect(wcag21.pass).toBe(false); // the <img>
    expect(wcag21.message()).toMatch(/manual review[\s\S]*\d\) duplicate-id \(\w+, likely passes\)/);

    document.querySelector('img').alt = 'Logo';
    expect(toHaveNoA11yViolations(document, {}, { wcag: { version: '2.1', level: 'A' } }).pass).toBe(true);
    expect(toHaveNoA11yViolations(document, {}, { wcag: { version: '2.2', level: 'AA' } }).pass).toBe(true);

    const en = toHaveNoA11yViolations(document, { profile: 'en301549-v3.2.1' });
    expect(en.pass).toBe(false);
    expect(en.message()).toMatch(/found \d+:\n\n1\) duplicate-id/);
  });

  test('bestPractices adds the best-practice rules to a WCAG target', () => {
    document.body.innerHTML = '<main><img src="x.png"></main><p>Outside any landmark</p>';

    const target = toHaveNoA11yViolations(document, {}, { wcag: { version: '2.2', level: 'AA' } });
    const withBestPractices = toHaveNoA11yViolations(document, {}, { wcag: { version: '2.2', level: 'AA' }, bestPractices: true });

    expect(target.message()).not.toMatch(/\bregion\b/);
    expect(withBestPractices.message()).toMatch(/\d\) region \(minor(?:, likely fails)?\)/);
  });

  test('a WCAG target the engine does not know throws INVALID_RUN_ONLY', () => {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    expect(() => toHaveNoA11yViolations(document.body, {}, { wcag: { version: '3.0', level: 'AA' } })).toThrow(
      expect.objectContaining({ code: 'INVALID_RUN_ONLY' })
    );
  });

  test('registered via expect.extend, takes runOnly as the second argument', () => {
    expect.extend({ toHaveNoA11yViolations });
    document.body.innerHTML = '<main><h1>Title</h1><h2></h2></main>';
    expect(document).not.toHaveNoA11yViolations({}, { bestPractices: true });
    expect(document).toHaveNoA11yViolations({}, { wcag: { version: '2.2', level: 'AA' } });
  });
});

test('strictOptions throws INVALID_ENGINE_OPTIONS on an option the engine does not read', () => {
  document.body.innerHTML = '<main><h1>Hi</h1></main>';
  expect(() => toHaveNoA11yViolations(document.body, { strictOptions: true, lcoale: 'fr' })).toThrow(
    expect.objectContaining({ code: 'INVALID_ENGINE_OPTIONS', message: expect.stringMatching(/did you mean "locale"/) })
  );
});

// A scan of several profiles (core 1.15): a profile it was asked for and
// didn't run fails the assertion, as a skipped pack does. Needs a core that
// takes a list and a binding-base that reports the gap.
const profileLists = (() => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    const result = scanElement(document, { profile: ['wcag22-aa', 'nowhere-1.0'] });
    const { getScanGaps } = require('@surea11y/binding-base');
    return getScanGaps(result).some((g) => g.kind === 'profile-not-run');
  } catch {
    return false;
  } finally {
    console.warn = warn;
  }
})();

(profileLists ? describe : describe.skip)('several profiles', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    console.warn.mockRestore();
  });

  test('a profile the scan did not run fails the assertion, naming it', () => {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    const { pass, message } = toHaveNoA11yViolations(document, { profile: ['wcag22-aa', 'nowhere-1.0'] });
    expect(pass).toBe(false);
    expect(message()).toMatch(/left out what it was asked to check/);
    expect(message()).toMatch(/Profile "nowhere-1\.0" was asked for and did not run/);
  });

  test('every profile run, and nothing found, passes', () => {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    const { pass } = toHaveNoA11yViolations(document, { profile: ['wcag22-aa', 'section508'] });
    expect(pass).toBe(true);
  });
});

// A scan its time budget cut short (core 1.18.0) fails the assertion, as a
// skipped pack does: the rules it didn't start checked nothing. Needs a core
// with the budget and a binding-base that reports the gap.
const timeBudget = (() => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    const result = scanElement(document, { timeBudgetMs: 1 });
    const { getScanGaps } = require('@surea11y/binding-base');
    return getScanGaps(result).some((g) => g.kind === 'scan-incomplete');
  } catch {
    return false;
  } finally {
    console.warn = warn;
  }
})();

(timeBudget ? describe : describe.skip)('a time budget', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    console.warn.mockRestore();
  });

  test('a scan the budget cut short fails the assertion, saying so', () => {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    const { pass, message } = toHaveNoA11yViolations(document, { timeBudgetMs: 1 });
    expect(pass).toBe(false);
    expect(message()).toMatch(/left out what it was asked to check/);
    expect(message()).toMatch(/The scan was cut short: its time budget of 1 ms ran out/);
  });

  test('a budget the scan stays within, and nothing found, passes', () => {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    const { pass } = toHaveNoA11yViolations(document, { timeBudgetMs: 60000 });
    expect(pass).toBe(true);
  });
});

// One profile, or a list of one, that the scan didn't apply fails the
// assertion as a list's does: core scans it by the default rules and lists
// no profile not run for it. Needs a binding-base that reports the gap.
const profileGaps = (() => {
  const { getScanGaps } = require('@surea11y/binding-base');
  const result = { checksResults: [], engine: { profilesNotRun: [{ profile: 'x', reason: 'unknown-profile' }] } };
  return getScanGaps(result).some((g) => g.kind === 'profile-not-run');
})();

(profileGaps ? describe : describe.skip)('one profile', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    console.warn.mockRestore();
  });

  test.each([['nowhere-1.0'], [['nowhere-1.0']], [['nowhere-1.0', 'NOWHERE-1.0']]])(
    'a profile no one has (%j) fails the assertion, naming it',
    (profile) => {
      document.body.innerHTML = '<main><h1>Hi</h1></main>';
      const { pass, message } = toHaveNoA11yViolations(document, { profile });
      expect(pass).toBe(false);
      expect(message()).toMatch(/Profile "nowhere-1\.0" was asked for and did not run: no such profile/);
    }
  );

  test('a profile a runOnly selection overrides fails the assertion, saying so', () => {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    const { pass, message } = toHaveNoA11yViolations(document, { profile: 'section508' }, { type: 'tag', values: ['wcag2a'] });
    expect(pass).toBe(false);
    expect(message()).toMatch(/Profile "section508" was asked for and did not run: the rules chosen/);
  });

  test('a profile applied, in any case, passes', () => {
    document.body.innerHTML = '<main><h1>Hi</h1></main>';
    expect(toHaveNoA11yViolations(document, { profile: 'WCAG22-AA' }).pass).toBe(true);
    expect(toHaveNoA11yViolations(document, { profile: ['wcag22-aa'] }).pass).toBe(true);
  });
});

describe('failGate', () => {
  const { configureA11yMatchers } = require('../src/matcher');
  let ruleOutcomes = null;
  try {
    ruleOutcomes = require('@surea11y/core/rule-outcomes');
  } catch {
    ruleOutcomes = null;
  }
  const withOutcomes = ruleOutcomes ? test : test.skip;
  const PAGE = '<main><img src="a.png"><button></button><input type="text"><a href="#"></a><div role="button">x</div><h3>h</h3><p style="color:#aaa;background:#fff">grey</p></main>';
  const failures = (message) => message.split('\n').filter((line) => / \((critical|serious|moderate|minor)\)/.test(line) && !/needs review|likely/.test(line)).sort();

  afterEach(() => configureA11yMatchers(null));

  withOutcomes('the same verdict and failures as a full scan, with fewer rules run', () => {
    document.body.innerHTML = PAGE;
    const full = toHaveNoA11yViolations(document.body);
    const gated = toHaveNoA11yViolations(document.body, { failGate: true });
    expect(gated.pass).toBe(full.pass);
    expect(full.pass).toBe(false);
    expect(failures(gated.message())).toEqual(failures(full.message()));

    const fullScan = scanElement(document.body);
    const listed = ruleOutcomes.rulesWithoutFailOutcome({});
    const gatedScan = scanElement(document.body, { rules: { exclude: listed } });
    expect(gatedScan.checksResults.length).toBeLessThan(fullScan.checksResults.length);
  });

  withOutcomes('a rule a runOnly object names still runs, and a runOnly list runs every rule', () => {
    document.body.innerHTML = PAGE;
    const listed = ruleOutcomes.rulesWithoutFailOutcome({})[0];
    configureA11yMatchers({ failGate: true });
    const named = toHaveNoA11yViolations(document.body, { runOnly: { includeRuleIds: [listed, 'img-alt-present'] } });
    expect(named.pass).toBe(false);
    const asList = toHaveNoA11yViolations(document.body, { runOnly: ['img-alt-present'] });
    expect(asList.pass).toBe(false);
  });

  test('refuses leanFail, in an assertion and in configureA11yMatchers()', () => {
    document.body.innerHTML = PAGE;
    expect(() => toHaveNoA11yViolations(document.body, { failGate: true, leanFail: true })).toThrow(/failGate leaves out the rules whose questions leanFail reads/);
    expect(() => configureA11yMatchers({ failGate: true, leanFail: true })).toThrow(TypeError);
    configureA11yMatchers({ leanFail: true });
    expect(() => toHaveNoA11yViolations(document.body, { failGate: true })).toThrow(TypeError);
    expect(() => toHaveNoA11yViolations(document.body, { failGate: 'yes' })).toThrow(/failGate must be true or false/);
  });
});
