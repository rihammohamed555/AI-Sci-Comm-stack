/* 2 · Fact-Checking & Script Refinement */
(function (SC) {
  'use strict';
  const { h, hostOf, downloadText, slug, debounce } = SC.util;
  const ui = SC.ui;
  const store = SC.store;
  const S = SC.schema;

  let scriptArea = null; // the original-script textarea, for "flag selected text"

  function render(root) {
    store.ensureCurrent();
    root.replaceChildren(
      ui.sectionHeader('factcheck'),
      h('div', { class: 'notice' },
        h('strong', null, 'An assistant, not a guarantee. '),
        'This tool helps you check scientific claims, but it cannot guarantee that a script is accurate. Every final editorial decision is yours.'),

      h('h2', { class: 'group-title' }, 'Inputs'),
      scriptPanel(),
      uncertaintiesPanel(),
      ui.panel('Sources for verification', ui.resourceEditor({ addedIn: 'factcheck' }), {
        status: 'works',
        intro: 'Sources from Research appear here automatically. Add any further publications or pages you want the script checked against.',
      }),
      ui.panel('Check the script', ui.plannedAction({
        label: 'Fact-check the script',
        readiness: (p) => [
          [!!p.factcheck.originalScript.trim(), 'Script provided'],
          [p.resources.length > 0, 'Sources provided (optional: the AI will also search for its own)'],
        ],
        buildRequest: SC.services.buildFactcheckRequest,
        run: SC.services.runFactCheck,
      }), {
        status: 'planned',
        intro: 'When connected, the AI will pick out each scientific claim and assess it against reliable sources. It will flag incorrect, unsupported, oversimplified, exaggerated or context-poor statements, and claims that need more verification.',
      }),

      h('h2', { class: 'group-title' }, 'Review workspace'),
      claimsPanel(),
      comparePanel(),
      ui.panel('Resources used in fact-checking', ui.resourcesOverview({ countUses: countEvidenceUses }), { status: 'works' }),

      ui.nextStep({
        back: { href: '#/research', label: 'Research' },
        text: 'The refined script, sources and preferences carry over.',
        label: 'Continue to Editing Companion',
        onClick: continueToEditing,
      }));
  }

  /* ---------- Script ---------- */

  function sourceText(p) {
    const fc = p.factcheck;
    if (fc.source === 'research') return 'imported from Research (step 1)';
    if (fc.source === 'upload') return `uploaded file ${fc.sourceName}`;
    if (fc.originalScript.trim()) return 'pasted or typed';
    return '';
  }

  function scriptPanel() {
    const flagBtn = h('button', { type: 'button', class: 'btn btn-small btn-ghost' }, 'Flag selected text as uncertain');
    flagBtn.addEventListener('click', () => {
      if (!scriptArea) return;
      const text = scriptArea.value.slice(scriptArea.selectionStart, scriptArea.selectionEnd).trim();
      if (!text) { ui.toast('Select a statement in the script first.', 'warn'); return; }
      store.update((p) => p.factcheck.uncertainties.push({ id: SC.util.uid('unc'), text, note: '' }), 'uncertainties');
      ui.toast('Added to "Statements you are unsure about".');
    });

    return ui.panel('Script to check', ui.scriptInput({
      id: 'factcheck-script',
      label: 'Script to check',
      rows: 14,
      placeholder: 'Paste the script you want to check, import it from Research, or upload a document.',
      imports: [{ label: 'Import script from Research', sectionName: 'Research', source: 'research', read: (p) => p.research.script }],
      get: (p) => p.factcheck.originalScript,
      getSource: sourceText,
      set: (p, text, source, name) => {
        const fc = p.factcheck;
        const inSync = !fc.refinedScript.trim() || fc.refinedScript === fc.originalScript;
        fc.originalScript = text;
        if (source) {
          fc.source = source;
          fc.sourceName = name || '';
          fc.refinedScript = text;
        } else {
          if (!fc.source) fc.source = 'pasted';
          if (inSync) fc.refinedScript = text;
        }
      },
      onReady: (ta) => { scriptArea = ta; },
    }), { status: 'works', actions: flagBtn, intro: 'This is the original version. Your corrections go into the refined version further down, so the two can be compared.' });
  }

  /* ---------- Uncertain statements ---------- */

  function uncertaintiesPanel() {
    const box = h('div');
    const input = h('textarea', { rows: 2, placeholder: 'Paste a statement or describe a section you are unsure about', 'aria-label': 'Statement you are unsure about' });
    const add = () => {
      const text = input.value.trim();
      if (!text) return;
      store.update((p) => p.factcheck.uncertainties.push({ id: SC.util.uid('unc'), text, note: '' }), 'uncertainties');
      input.value = '';
    };
    const listBox = h('div');
    const draw = () => {
      const items = store.current().factcheck.uncertainties;
      listBox.replaceChildren(items.length === 0
        ? ui.emptyState('Nothing flagged. Optional: point out statements or sections you want checked with extra care.')
        : h('ul', { class: 'items' }, items.map((u) => {
          const find = (p) => p.factcheck.uncertainties.find((x) => x.id === u.id);
          return h('li', { class: 'item' },
            h('div', { class: 'grow' },
              ui.boundItem(h('textarea', { rows: 2, 'aria-label': 'Uncertain statement' }), find, 'text'),
              ui.boundItem(h('input', { type: 'text', placeholder: 'Why are you unsure? (optional)', 'aria-label': 'Note' }), find, 'note')),
            h('div', { class: 'stack-small' },
              h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => {
                store.update((p) => p.factcheck.claims.push(S.createClaim({ statement: find(p).text })), 'claims');
                ui.toast('Added to the claims review.');
              } }, 'Review as claim'),
              h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Remove', title: 'Remove', onClick: () => store.update((p) => {
                p.factcheck.uncertainties = p.factcheck.uncertainties.filter((x) => x.id !== u.id);
              }, 'uncertainties') }, '×')));
        })));
    };
    ui.subscribe('uncertainties', draw);
    draw();
    box.append(h('div', { class: 'row add-row' }, input, h('button', { type: 'button', class: 'btn btn-primary', onClick: add }, 'Add')), listBox);
    return ui.panel('Statements you are unsure about', box, { status: 'works' });
  }

  /* ---------- Claims review ---------- */

  function claimsPanel() {
    const box = h('div');
    const draw = () => {
      const claims = store.current().factcheck.claims;
      const counts = {};
      claims.forEach((c) => { counts[c.status] = (counts[c.status] || 0) + 1; });
      box.replaceChildren(
        claims.length > 0 && h('div', { class: 'row wrap chips' },
          S.CLAIM_STATUSES.filter((s) => counts[s.value]).map((s) => h('span', { class: `chip status-${s.value}` }, `${s.label}: ${counts[s.value]}`))),
        claims.length === 0
          ? ui.emptyState('No claims yet. When AI fact-checking is connected, each scientific claim in the script will appear here with its status, explanation, evidence and a suggested correction. Until then you can add claims yourself.', { planned: true })
          : h('div', { class: 'stack' }, claims.map(claimCard)),
        h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => store.update((p) => p.factcheck.claims.push(S.createClaim()), 'claims') }, '+ Add a claim manually'));
    };
    ui.subscribe('claims', draw);
    ui.subscribe('resources', draw);
    draw();
    return ui.panel('Claims review', box, {
      status: 'planned',
      intro: 'The AI results will appear here. You can inspect the evidence, accept or reject each suggested correction, and keep editing the refined script yourself.',
    });
  }

  function claimCard(c, index) {
    const find = (p) => p.factcheck.claims.find((x) => x.id === c.id);
    const statusSel = ui.boundItem(h('select', null, ui.options(S.CLAIM_STATUSES, c.status)), find, 'status');
    statusSel.addEventListener('change', () => { card.dataset.status = statusSel.value; });

    const issues = h('fieldset', { class: 'issue-types' }, h('legend', null, 'Issues found'),
      S.ISSUE_TYPES.map((t) => {
        const cb = h('input', { type: 'checkbox', checked: c.issueTypes.includes(t.value) });
        cb.addEventListener('change', () => store.update((p) => {
          const item = find(p);
          item.issueTypes = cb.checked ? [...new Set([...item.issueTypes, t.value])] : item.issueTypes.filter((x) => x !== t.value);
        }));
        return h('label', { class: 'check' }, cb, t.label);
      }));

    const card = h('article', { class: `claim decision-${c.decision}`, 'data-status': c.status },
      h('div', { class: 'claim-head' },
        h('span', { class: 'claim-num' }, `Claim ${index + 1}`),
        ui.originBadge(c.origin),
        c.decision !== 'pending' && h('span', { class: `tag tag-${c.decision}` }, S.DECISIONS[c.decision]),
        h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Delete claim', title: 'Delete claim', onClick: () => {
          if (ui.confirmAction('Delete this claim?')) store.update((p) => { p.factcheck.claims = p.factcheck.claims.filter((x) => x.id !== c.id); }, 'claims');
        } }, '×')),
      ui.field('Original statement', ui.boundItem(h('textarea', { rows: 2 }), find, 'statement'), { wide: true }),
      h('div', { class: 'grid-2' },
        ui.field('Verification status', statusSel),
        h('div')),
      issues,
      ui.field('Explanation of the assessment', ui.boundItem(h('textarea', { rows: 3 }), find, 'explanation'), { wide: true }),
      evidenceList(c, find),
      ui.field('Suggested correction or refinement', ui.boundItem(h('textarea', { rows: 2, placeholder: 'The text that should replace the original statement' }), find, 'suggestion'), {
        wide: true, hint: 'Accepting puts this text in place of the original statement in the refined script.',
      }),
      ui.decisionButtons(c, (decision) => decide(c.id, decision)));
    return card;
  }

  function evidenceList(c, find) {
    const resources = store.current().resources;
    const rows = c.evidence.map((ev) => {
      const findEv = (p) => (find(p) || { evidence: [] }).evidence.find((x) => x.id === ev.id);
      const sel = h('select', { 'aria-label': 'Source' },
        h('option', { value: '' }, 'Other URL…'),
        resources.map((r) => h('option', { value: r.id, selected: r.id === ev.resourceId }, `${r.title || hostOf(r.url)}${r.origin === 'ai' ? ' (AI)' : ''}`)));
      const url = ui.boundItem(h('input', { type: 'url', placeholder: 'https://…', 'aria-label': 'Evidence URL' }), findEv, 'url');
      const openLink = h('a', { target: '_blank', rel: 'noopener noreferrer', class: 'link-small' }, 'Open source ↗');
      const sync = () => {
        const r = resources.find((x) => x.id === sel.value);
        url.hidden = !!r;
        const href = r ? r.url : SC.util.normaliseUrl(url.value);
        openLink.hidden = !href;
        if (href) openLink.href = href;
      };
      sel.addEventListener('change', () => { store.update((p) => { findEv(p).resourceId = sel.value; }, 'evidence'); sync(); });
      url.addEventListener('input', sync);
      sync();
      return h('li', { class: 'evidence' },
        h('div', { class: 'row' }, sel, url, openLink,
          h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Remove evidence', title: 'Remove evidence', onClick: () => store.update((p) => {
            const item = find(p);
            item.evidence = item.evidence.filter((x) => x.id !== ev.id);
          }, 'claims') }, '×')),
        ui.boundItem(h('textarea', { rows: 2, placeholder: 'Quotation from the original publication', 'aria-label': 'Supporting quotation' }), findEv, 'quote'),
        ui.boundItem(h('input', { type: 'text', placeholder: 'Page or section, e.g. p. 4, Results §2', 'aria-label': 'Page or section reference' }), findEv, 'location'));
    });
    return h('div', { class: 'evidence-box' },
      h('h3', null, 'Evidence'),
      rows.length ? h('ul', { class: 'items' }, rows) : h('p', { class: 'hint' }, 'No evidence recorded.'),
      h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => store.update((p) => find(p).evidence.push(S.createEvidence()), 'claims') }, '+ Add evidence'));
  }

  function decide(id, decision) {
    const p = store.current();
    const c = p.factcheck.claims.find((x) => x.id === id);
    if (decision === 'accepted' && !c.suggestion.trim()) {
      ui.toast('There is no suggested correction to accept yet.', 'warn');
      return;
    }
    let message = '';
    store.update((x) => {
      const claim = x.factcheck.claims.find((y) => y.id === id);
      const fc = x.factcheck;
      // Undo a previously applied correction when leaving "accepted".
      if (claim.decision === 'accepted' && decision !== 'accepted' && claim.applied && fc.refinedScript.includes(claim.suggestion)) {
        fc.refinedScript = fc.refinedScript.replace(claim.suggestion, claim.statement);
        claim.applied = false;
        message = 'Correction undone in the refined script.';
      }
      if (decision === 'accepted') {
        if (claim.statement.trim() && fc.refinedScript.includes(claim.statement)) {
          fc.refinedScript = fc.refinedScript.replace(claim.statement, claim.suggestion);
          claim.applied = true;
          message = 'Correction applied to the refined script.';
        } else {
          claim.applied = false;
          message = 'Accepted, but the exact statement was not found in the refined script. Please edit it there by hand.';
        }
      }
      claim.decision = decision;
    }, 'claims');
    store.emit('script');
    if (message) ui.toast(message, message.startsWith('Accepted, but') ? 'warn' : 'info');
  }

  function countEvidenceUses(r) {
    return store.current().factcheck.claims.reduce((n, c) => n + c.evidence.filter((e) => e.resourceId === r.id).length, 0);
  }

  /* ---------- Original vs refined ---------- */

  function comparePanel() {
    const original = h('div', { class: 'script-view', 'aria-label': 'Original script (read only)', tabindex: '0' });
    const refined = h('textarea', { id: 'refined-script', rows: 16, class: 'script-area' });
    refined.value = store.current().factcheck.refinedScript;
    const changes = h('p', { class: 'hint', role: 'status' });

    const drawOriginal = () => {
      const fc = store.current().factcheck;
      if (document.activeElement !== refined && refined.value !== fc.refinedScript) refined.value = fc.refinedScript;
      const refinedParas = new Set(paragraphs(fc.refinedScript));
      const paras = paragraphs(fc.originalScript);
      let changed = 0;
      original.replaceChildren(...(paras.length ? paras.map((t) => {
        const isChanged = !refinedParas.has(t);
        if (isChanged) changed++;
        return h('p', { class: isChanged ? 'changed' : '' }, t);
      }) : [h('p', { class: 'hint' }, 'No original script yet.')]));
      changes.textContent = paras.length ? (changed ? `${changed} paragraph${changed > 1 ? 's' : ''} of the original changed in the refined version (highlighted).` : 'The refined version is identical to the original.') : '';
    };
    const drawOriginalSoon = debounce(drawOriginal, 250);

    refined.addEventListener('input', () => {
      store.update((p) => { p.factcheck.refinedScript = refined.value; });
      drawOriginalSoon();
    });
    ui.subscribe('script', () => {
      const v = store.current().factcheck.refinedScript;
      if (refined.value !== v) refined.value = v;
      drawOriginal();
    });
    if (scriptArea) scriptArea.addEventListener('input', drawOriginalSoon);
    drawOriginal();

    const actions = h('div', { class: 'row wrap' },
      h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => {
        if (!ui.confirmAction('Reset the refined script to the original? Your refinements will be lost.')) return;
        store.update((p) => { p.factcheck.refinedScript = p.factcheck.originalScript; p.factcheck.claims.forEach((c) => { c.applied = false; }); }, 'script');
      } }, 'Reset to original'),
      h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => {
        const p = store.current();
        if (!p.factcheck.refinedScript.trim()) { ui.toast('The refined script is empty.', 'warn'); return; }
        downloadText(`${slug(p.name)}-refined-script.txt`, p.factcheck.refinedScript);
      } }, 'Download refined .txt'));

    return ui.panel('Original and refined script', h('div', null,
      h('div', { class: 'compare' },
        h('div', null, h('h3', null, 'Original'), original),
        h('div', null, h('label', { for: 'refined-script' }, h('h3', null, 'Refined (editable)')), refined)),
      changes, actions), { status: 'works' });
  }

  function paragraphs(text) {
    return String(text || '').split(/\n\s*\n|\n/).map((t) => t.trim()).filter(Boolean);
  }

  /* ---------- Hand-off ---------- */

  function continueToEditing() {
    const p = store.current();
    const script = p.factcheck.refinedScript.trim() ? p.factcheck.refinedScript : p.factcheck.originalScript;
    if (script.trim()) {
      const ed = p.editing;
      const hasOther = ed.script.trim() && ed.script !== script;
      if (!hasOther || ui.confirmAction('The Editing Companion already holds a different script. Replace it with the refined script?')) {
        store.update((x) => { x.editing.script = script; x.editing.scriptSource = 'factcheck'; x.editing.scriptSourceName = ''; }, 'script');
      }
    }
    location.hash = '#/editing';
  }

  SC.views = SC.views || {};
  SC.views.factcheck = { title: 'Fact-Checking & Script Refinement', render };
})(window.SC);
