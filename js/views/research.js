/* 1 · Research & Script Preparation */
(function (SC) {
  'use strict';
  const { h, hostOf, downloadText, slug } = SC.util;
  const ui = SC.ui;
  const store = SC.store;
  const S = SC.schema;

  function render(root) {
    store.ensureCurrent();
    root.replaceChildren(
      ui.sectionHeader('research'),

      h('h2', { class: 'group-title' }, 'Inputs'),
      ui.panel('Your sources', ui.resourceEditor({ addedIn: 'research' }), {
        status: 'works',
        intro: 'Add as many web addresses as you like: researcher profiles, publications, research group or project websites, or other scientific resources. These sources are shared with the other two tools.',
      }),
      focusPanel(),
      formatPanel(),
      generatePanel(),

      h('h2', { class: 'group-title' }, 'Output workspace'),
      scriptPanel(),
      ui.panel('Scientific background', listOutput('background', (b) => h('div', null, h('h3', null, b.heading), h('p', null, b.text))),
        { status: 'planned', intro: 'Background information relevant to the script, with citations.' }),
      ui.panel('Storytelling angles', listOutput('angles', (a) => h('div', null, h('h3', null, a.title), h('p', null, a.description))),
        { status: 'planned', intro: 'Different ways to frame the story for your audience.' }),
      ui.panel('Citations', citationsOutput(),
        { status: 'planned', intro: 'Every scientific claim in the draft will carry an inline marker such as [1] linked to the source below.' }),
      ui.panel('Supporting quotations', quotationsOutput(),
        { status: 'planned', intro: 'Passages from the original sources, so you can check the wording yourself.' }),
      ui.panel('AI-discovered sources', ui.aiResourceList(), {
        status: 'planned',
        intro: 'Additional sources the AI finds beyond the ones you added. They are always labelled "Found by AI" and kept apart from your own.',
      }),
      ui.panel('All resources used', ui.resourcesOverview(), { status: 'works' }),

      ui.nextStep({
        back: { href: '#/projects', label: 'Projects' },
        text: 'Your script, sources and preferences carry over.',
        label: 'Continue to Fact-Checking',
        onClick: continueToFactcheck,
      }));
  }

  function focusPanel() {
    const p = store.current();
    const detailsLabel = h('label', { for: 'focus-text' });
    const details = ui.boundPath(h('textarea', { id: 'focus-text', rows: 3 }), 'research.focusText');
    const detailsWrap = h('div', { class: 'field' }, detailsLabel, details,
      h('p', { class: 'hint' }, 'Keywords, questions or detailed instructions all work.'));

    const copy = {
      overview: ['Anything to emphasise? (optional)', 'e.g. focus on recent work and its real-world impact'],
      area: ['Which area of their research?', 'e.g. self-healing artificial muscles for soft robots'],
      topic: ['Topic or research question', 'e.g. How do biohybrid robots combine living cells with machines?'],
    };
    const sync = (mode) => {
      detailsLabel.textContent = copy[mode][0];
      details.placeholder = copy[mode][1];
    };

    const radios = S.FOCUS_MODES.map((m) => {
      const input = h('input', { type: 'radio', name: 'focus-mode', value: m.value, checked: p.research.focusMode === m.value });
      input.addEventListener('change', () => {
        if (!input.checked) return;
        store.update((x) => { x.research.focusMode = m.value; });
        sync(m.value);
      });
      return h('label', { class: 'choice' }, input,
        h('span', { class: 'choice-body' }, h('span', { class: 'choice-title' }, m.label), h('span', { class: 'choice-desc' }, m.desc)));
    });
    sync(p.research.focusMode);

    return ui.panel('Focus of the research', h('div', null,
      h('fieldset', { class: 'choices' }, h('legend', { class: 'visually-hidden' }, 'Focus of the research'), radios),
      detailsWrap), { status: 'works' });
  }

  function formatPanel() {
    const audience = ui.boundPath(h('input', { type: 'text', list: 'audiences', placeholder: 'e.g. General public' }), 'preferences.audience');
    const duration = ui.boundPath(h('select', null, ui.options(S.DURATIONS, store.current().preferences.duration, { placeholder: 'Choose…' })), 'preferences.duration');
    const language = ui.boundPath(h('input', { type: 'text', list: 'languages' }), 'preferences.language');
    const complexity = ui.boundPath(h('select', null, ui.options(S.COMPLEXITY, store.current().preferences.complexity)), 'preferences.complexity');
    const instructions = ui.boundPath(h('textarea', { rows: 3, placeholder: 'e.g. Avoid jargon, include one everyday analogy, end with an open question.' }), 'research.instructions');

    return ui.panel('Audience and format', h('div', null,
      h('div', { class: 'grid-2' },
        ui.field('Intended audience', audience),
        ui.field('Approximate video duration', duration),
        ui.field('Language', language),
        ui.field('Scientific complexity', complexity)),
      ui.field('Additional instructions', instructions, { wide: true }),
      ui.datalist('audiences', S.AUDIENCES),
      ui.datalist('languages', S.LANGUAGES),
      h('p', { class: 'hint' }, 'Audience, duration, language and complexity are reused by Fact-Checking and the Editing Companion.')),
    { status: 'works' });
  }

  function generatePanel() {
    return ui.panel('Generate', ui.plannedAction({
      label: 'Research and draft the script',
      readiness: (x) => [
        [x.resources.some((r) => r.origin === 'user'), 'At least one source added'],
        [x.research.focusMode === 'overview' || !!x.research.focusText.trim(), 'Focus described'],
        [!!x.preferences.audience.trim(), 'Audience set'],
      ],
      buildRequest: SC.services.buildResearchRequest,
      run: SC.services.runResearchDraft,
    }), {
      status: 'planned',
      intro: 'When connected, the AI will read your sources (and look for more), then draft the script, background, storytelling angles, citations and quotations below. You keep full editorial control.',
    });
  }

  function scriptPanel() {
    const downloadBtn = h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => {
      const p = store.current();
      if (!p.research.script.trim()) { ui.toast('The script is empty.', 'warn'); return; }
      downloadText(`${slug(p.name)}-script.txt`, p.research.script);
    } }, 'Download .txt');

    return ui.panel('Initial script', ui.scriptInput({
      id: 'research-script',
      label: 'Initial script',
      rows: 16,
      placeholder: 'Write or paste your script here. When AI drafting is connected, the draft will appear here and stay fully editable.',
      get: (p) => p.research.script,
      set: (p, text) => { p.research.script = text; },
      getSource: () => '',
    }), { status: 'works', actions: downloadBtn, intro: 'This is your working script. It is saved automatically, and it is what Fact-Checking and the Editing Companion import.' });
  }

  /* ---------- Output renderers (filled by future AI results) ---------- */

  function listOutput(key, renderItem) {
    const items = store.current().research.output[key];
    if (!items.length) return ui.emptyState('Nothing generated yet. This section will fill in when AI drafting is connected.', { planned: true });
    return h('div', { class: 'stack' }, items.map(renderItem));
  }

  function resourceLink(resourceId) {
    const r = store.current().resources.find((x) => x.id === resourceId);
    if (!r) return h('span', { class: 'hint' }, 'source not found');
    return h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.title || hostOf(r.url));
  }

  function citationsOutput() {
    const items = store.current().research.output.citations;
    if (!items.length) return ui.emptyState('No citations yet.', { planned: true });
    return h('ol', { class: 'ref-list' }, items.map((c) => h('li', null,
      h('strong', null, c.marker || ''), ' ', c.claim, ' (', resourceLink(c.resourceId), c.location ? `, ${c.location}` : '', ')')));
  }

  function quotationsOutput() {
    const items = store.current().research.output.quotations;
    if (!items.length) return ui.emptyState('No quotations yet.', { planned: true });
    return h('div', { class: 'stack' }, items.map((q) => h('blockquote', null, q.text,
      h('footer', null, resourceLink(q.resourceId), q.location ? ` · ${q.location}` : ''))));
  }

  /* ---------- Hand-off ---------- */

  function continueToFactcheck() {
    const p = store.current();
    const script = p.research.script;
    const fc = p.factcheck;
    if (script.trim()) {
      const hasOther = fc.originalScript.trim() && fc.originalScript !== script;
      if (!hasOther || ui.confirmAction('Fact-Checking already holds a different script. Replace it with this one? The refined version there will also be reset.')) {
        store.update((x) => {
          x.factcheck.originalScript = script;
          x.factcheck.refinedScript = script;
          x.factcheck.source = 'research';
          x.factcheck.sourceName = '';
        }, 'script');
      }
    }
    location.hash = '#/factcheck';
  }

  SC.views = SC.views || {};
  SC.views.research = { title: 'Research & Script Preparation', render };
})(window.SC);
