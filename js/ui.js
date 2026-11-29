/* Reusable interface components shared by the three sections. */
(function (SC) {
  'use strict';
  const { h, uid, getPath, setPath, normaliseUrl, hostOf, formatDate, wordCount, readScriptFile, SCRIPT_FILE_ACCEPT } = SC.util;
  const store = SC.store;
  const S = SC.schema;

  /* ---------- View-scoped subscriptions ---------- */

  const disposers = [];
  function subscribe(topic, fn) { disposers.push(store.on(topic, fn)); }
  function disposeView() { while (disposers.length) disposers.pop()(); }

  /* ---------- Feedback ---------- */

  let toastTimer;
  function toast(message, kind = 'info') {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.className = `toast visible toast-${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, 4000);
  }

  /* ---------- Binding inputs to project data ---------- */

  function bound(el, get, set, { event } = {}) {
    const evt = event || (el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio' ? 'change' : 'input');
    if (el.type === 'checkbox') el.checked = !!get();
    else el.value = get() ?? '';
    el.addEventListener(evt, () => set(el.type === 'checkbox' ? el.checked : el.value));
    return el;
  }

  /** Bind a control to a dotted path on the current project, e.g. 'research.focusText'. */
  function boundPath(el, path, topic = 'edit') {
    return bound(el, () => getPath(store.current(), path), (v) => store.update((p) => setPath(p, path, v), topic));
  }

  /** Bind a control to a field of an item in a project list (claims, segments, …). */
  function boundItem(el, findItem, key, topic = 'edit') {
    return bound(el, () => getPath(findItem(store.current()) || {}, key), (v) => store.update((p) => {
      const item = findItem(p);
      if (item) setPath(item, key, v);
    }, topic));
  }

  function options(list, selected, { placeholder } = {}) {
    const opts = list.map((o) => {
      const value = typeof o === 'string' ? o : o.value;
      const label = typeof o === 'string' ? o : o.label;
      return h('option', { value, selected: value === selected }, label);
    });
    if (placeholder != null) opts.unshift(h('option', { value: '' }, placeholder));
    return opts;
  }

  function datalist(id, list) {
    return h('datalist', { id }, list.map((v) => h('option', { value: v })));
  }

  /* ---------- Layout pieces ---------- */

  function field(label, control, { hint, wide } = {}) {
    if (!control.id) control.id = uid('f');
    const hintEl = hint && h('p', { class: 'hint', id: `${control.id}-hint` }, hint);
    if (hintEl) control.setAttribute('aria-describedby', hintEl.id);
    return h('div', { class: `field${wide ? ' field-wide' : ''}` }, h('label', { for: control.id }, label), control, hintEl);
  }

  function statusBadge(status) {
    if (status === 'planned') return h('span', { class: 'badge badge-planned', title: 'Interface and data structure are ready; the AI behind it is not connected yet.' }, 'Planned · AI');
    if (status === 'works') return h('span', { class: 'badge badge-works', title: 'You can use this now.' }, 'Works now');
    return null;
  }

  function panel(title, body, { status, intro, id, actions, className = '' } = {}) {
    return h('section', { class: `panel ${status === 'planned' ? 'panel-planned' : ''} ${className}`, id },
      h('div', { class: 'panel-head' },
        h('h2', null, title),
        h('div', { class: 'panel-head-right' }, actions, statusBadge(status))),
      intro && h('p', { class: 'panel-intro' }, intro),
      body);
  }

  function emptyState(text, { planned = false } = {}) {
    return h('div', { class: `empty${planned ? ' empty-planned' : ''}` }, text);
  }

  function sectionHeader(key) {
    const s = S.SECTIONS[key];
    const intros = {
      research: 'Gather scientific sources, choose a focus and audience, and prepare an initial video script that you can edit freely.',
      factcheck: 'Check the scientific claims in a script against reliable sources and refine it before filming or publishing.',
      editing: 'Plan visuals and editing scene by scene for a script, footage, or both, with clear usage rights for every visual resource.',
    };
    return h('header', { class: 'section-header' },
      h('p', { class: 'eyebrow' }, `Step ${s.step} of 3 · can also be used on its own`),
      h('h1', null, titleWithHighlight(s.title)),
      h('p', { class: 'subtitle' }, intros[key]));
  }

  /** "Fact-Checking & Script Refinement" -> second half highlighted in yellow. */
  function titleWithHighlight(title) {
    const [a, b] = title.split(' & ');
    if (b) return [a, ' & ', h('span', { class: 'highlight' }, b)];
    const words = title.split(' ');
    return [words[0], ' ', h('span', { class: 'highlight' }, words.slice(1).join(' '))];
  }

  /** Disabled "generate" button plus a preview of the structured request. */
  function plannedAction({ label, buildRequest, readiness = [], run }) {
    const result = h('p', { class: 'hint', role: 'status' });
    const btn = h('button', {
      type: 'button',
      class: 'btn btn-primary',
      onClick: async () => {
        try { await run(); } catch (err) { result.textContent = err.message; }
      },
    }, label);
    const preview = h('details', { class: 'request-preview' },
      h('summary', null, 'Preview the request the AI will receive'),
      h('pre', null));
    preview.addEventListener('toggle', () => {
      if (preview.open) preview.querySelector('pre').textContent = JSON.stringify(buildRequest(store.current()), null, 2);
    });
    // readiness: function returning [[ok, text], …], re-evaluated as the project changes.
    const checklist = h('ul', { class: 'checklist' });
    const drawChecklist = () => {
      const items = typeof readiness === 'function' ? readiness(store.current()) : readiness;
      checklist.hidden = items.length === 0;
      checklist.replaceChildren(...items.map(([ok, text]) => h('li', { class: ok ? 'ok' : 'todo' }, text, h('span', { class: 'visually-hidden' }, ok ? ' (done)' : ' (to do)'))));
    };
    subscribe('edit', drawChecklist);
    drawChecklist();
    return h('div', { class: 'planned-action' },
      checklist,
      h('div', { class: 'row' }, btn, h('span', { class: 'badge badge-planned' }, 'AI not connected yet')),
      result,
      preview);
  }

  function originBadge(origin) {
    return h('span', { class: `tag tag-${origin === 'ai' ? 'ai' : 'user'}` }, S.ORIGINS[origin] || origin);
  }

  function decisionButtons(item, onDecide) {
    const make = (value, label) => h('button', {
      type: 'button',
      class: `btn btn-small ${item.decision === value ? 'btn-on' : 'btn-ghost'}`,
      'aria-pressed': String(item.decision === value),
      onClick: () => onDecide(item.decision === value ? 'pending' : value),
    }, label);
    return h('div', { class: 'decision' }, make('accepted', 'Accept'), make('rejected', 'Reject'));
  }

  function confirmAction(message) {
    return window.confirm(message);
  }

  /* ---------- Scientific resources (shared library) ---------- */

  /** Add/remove/edit the communicator's own URLs. Shared across all sections. */
  function resourceEditor({ addedIn }) {
    const box = h('div', { class: 'resource-editor' });
    const error = h('p', { class: 'error', role: 'alert' });

    function addUrls(rawList) {
      const added = [];
      const invalid = [];
      const existing = new Set(store.current().resources.map((r) => r.url));
      for (const raw of rawList) {
        const url = normaliseUrl(raw);
        if (!url) { invalid.push(raw); continue; }
        if (existing.has(url)) continue;
        existing.add(url);
        added.push(S.createResource({ url, origin: 'user', addedIn, kind: guessKind(url) }));
      }
      if (added.length) store.update((p) => p.resources.push(...added), 'resources');
      error.textContent = invalid.length ? `Not added, not a valid web address: ${invalid.join(', ')}` : '';
      error.classList.toggle('visible', invalid.length > 0);
      return invalid.length === 0;
    }

    const single = h('input', { type: 'url', placeholder: 'https://university.edu/people/jane-doe', 'aria-label': 'Add a source URL' });
    const addBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Add URL');
    const submitSingle = () => {
      if (!single.value.trim()) return;
      if (addUrls([single.value])) single.value = '';
      single.focus();
    };
    addBtn.addEventListener('click', submitSingle);
    single.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitSingle(); } });

    const bulk = h('textarea', { rows: 4, placeholder: 'Paste several URLs: one per line, or separated by spaces or commas', 'aria-label': 'Paste several URLs' });
    const bulkBox = h('details', { class: 'bulk' },
      h('summary', null, 'Paste several URLs at once'),
      bulk,
      h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => { if (addUrls(bulk.value.split(/[\s,]+/).filter(Boolean))) bulk.value = ''; } }, 'Add all'));

    const listBox = h('div', { class: 'resource-list' });
    function draw() {
      const mine = store.current().resources.filter((r) => r.origin === 'user');
      listBox.replaceChildren(
        mine.length === 0
          ? emptyState('No sources yet. Add researcher profiles, publications, research group or project websites, or other scientific resources.')
          : h('ul', { class: 'items' }, mine.map(resourceRow)));
    }
    subscribe('resources', draw);
    draw();

    box.append(h('div', { class: 'row add-row' }, single, addBtn), error, bulkBox, listBox);
    return box;
  }

  function guessKind(url) {
    const u = url.toLowerCase();
    if (/doi\.org|pubmed|ncbi\.nlm|arxiv|biorxiv|medrxiv|nature\.com|science\.org|sciencedirect|springer|wiley|plos|frontiersin|mdpi|cell\.com|ieee|acm\.org|journal/.test(u)) return 'publication';
    if (/\/(people|person|staff|profile|faculty|team\/[^/]+$|~)/.test(u) || /orcid\.org|scholar\.google|researchgate/.test(u)) return 'profile';
    if (/lab|group/.test(u)) return 'group';
    if (/project|cordis\.europa/.test(u)) return 'project';
    return 'other';
  }

  function resourceRow(r) {
    const find = (p) => p.resources.find((x) => x.id === r.id);
    const kind = boundItem(h('select', { 'aria-label': 'Type of source' }, options(S.RESOURCE_KINDS, r.kind)), find, 'kind');
    const title = boundItem(h('input', { type: 'text', placeholder: 'Title or label (optional)', 'aria-label': 'Source title' }), find, 'title');
    return h('li', { class: 'item resource-item' },
      h('div', { class: 'resource-main' },
        h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer', class: 'resource-url' }, r.url),
        h('div', { class: 'resource-meta' }, originBadge(r.origin), h('span', { class: 'tag' }, `added in ${S.SECTIONS[r.addedIn] ? S.SECTIONS[r.addedIn].short : r.addedIn}`))),
      h('div', { class: 'resource-fields' }, title, kind),
      h('button', {
        type: 'button', class: 'btn btn-icon', 'aria-label': `Remove ${r.url}`, title: 'Remove',
        onClick: () => store.update((p) => { p.resources = p.resources.filter((x) => x.id !== r.id); }, 'resources'),
      }, '×'));
  }

  /** Resources discovered by AI (none until the feature is connected). */
  function aiResourceList() {
    const box = h('div');
    function draw() {
      const found = store.current().resources.filter((r) => r.origin === 'ai');
      box.replaceChildren(found.length === 0
        ? emptyState('No AI-discovered sources. When this feature is connected, additional relevant publications and pages will appear here, kept separate from yours, for you to inspect, keep or remove.', { planned: true })
        : h('ul', { class: 'items' }, found.map(resourceRow)));
    }
    subscribe('resources', draw);
    draw();
    return box;
  }

  /** Read-only overview of every resource in the project, split by origin. */
  function resourcesOverview({ countUses } = {}) {
    const box = h('div', { class: 'resources-overview' });
    function group(title, items) {
      return h('div', { class: 'overview-group' },
        h('h3', null, `${title} (${items.length})`),
        items.length === 0 ? h('p', { class: 'hint' }, 'None.') : h('ol', { class: 'ref-list' }, items.map((r) => {
          const uses = countUses ? countUses(r) : 0;
          return h('li', null,
            h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.title || hostOf(r.url)),
            h('span', { class: 'hint' }, ` · ${S.labelOf(S.RESOURCE_KINDS, r.kind)}`),
            countUses && h('span', { class: 'hint' }, ` · cited as evidence ${uses}×`),
            h('div', { class: 'ref-url' }, r.url));
        })));
    }
    function draw() {
      const all = store.current().resources;
      box.replaceChildren(
        group('Provided by you', all.filter((r) => r.origin === 'user')),
        group('Found by AI', all.filter((r) => r.origin === 'ai')));
    }
    subscribe('resources', draw);
    subscribe('claims', draw);
    subscribe('evidence', draw);
    draw();
    return box;
  }

  /* ---------- Script input: import / paste / upload ---------- */

  /**
   * A script textarea with import buttons and file upload.
   * get/set operate on the current project; imports: [{ label, source, read(p) }].
   */
  function scriptInput({ id, label, get, set, getSource, imports = [], rows = 14, placeholder, onReady }) {
    const ta = h('textarea', { id, rows, class: 'script-area', placeholder: placeholder || 'Paste or type the script here…' });
    ta.value = get(store.current()) || '';
    const stats = h('p', { class: 'hint script-stats' });
    const sourceLine = h('p', { class: 'hint source-line' });
    const updateStats = () => {
      const n = wordCount(ta.value);
      stats.textContent = n ? `${n} words · about ${Math.max(1, Math.round(n / 150))} min spoken at ~150 words per minute` : 'No script yet.';
      const src = getSource(store.current());
      sourceLine.textContent = src ? `Source: ${src}` : '';
    };
    ta.addEventListener('input', () => { store.update((p) => set(p, ta.value, null), 'edit'); updateStats(); });

    function replace(text, source, name) {
      const currentText = ta.value.trim();
      if (currentText && currentText !== text.trim() && !confirmAction('Replace the script that is already here? This cannot be undone.')) return;
      ta.value = text;
      store.update((p) => set(p, text, source, name), 'script');
      updateStats();
      toast('Script loaded.');
    }

    const importButtons = imports.map((imp) => {
      const b = h('button', { type: 'button', class: 'btn btn-ghost' }, imp.label);
      b.addEventListener('click', () => {
        const text = imp.read(store.current());
        if (!text || !text.trim()) { toast(`There is no script in ${imp.sectionName} yet.`, 'warn'); return; }
        replace(text, imp.source);
      });
      return b;
    });

    const fileInput = h('input', { type: 'file', accept: SCRIPT_FILE_ACCEPT, class: 'visually-hidden', id: uid('file') });
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      try {
        const text = await readScriptFile(file);
        if (!text.trim()) throw new Error('The file appears to be empty.');
        replace(text, 'upload', file.name);
      } catch (err) {
        toast(err.message, 'error');
      }
    });
    const uploadLabel = h('label', { for: fileInput.id, class: 'btn btn-ghost' }, 'Upload document');

    updateStats();
    if (onReady) onReady(ta);
    return h('div', { class: 'script-input' },
      h('div', { class: 'row wrap' }, importButtons, uploadLabel, fileInput),
      h('p', { class: 'hint' }, 'Upload accepts .docx, .txt, .md, .html, .srt and .vtt. The file is read in your browser and is not sent anywhere.'),
      h('label', { for: id, class: 'visually-hidden' }, label),
      ta, h('div', { class: 'row space' }, stats, sourceLine));
  }

  /* ---------- Project bar & workflow stepper ---------- */

  function sectionProgress(p) {
    return {
      research: p.resources.some((r) => r.origin === 'user') || !!p.research.script.trim() || !!p.research.focusText.trim(),
      factcheck: !!p.factcheck.originalScript.trim() || p.factcheck.claims.length > 0,
      editing: !!p.editing.script.trim() || !!p.editing.video || p.editing.segments.length > 0,
    };
  }

  function renderProjectBar(container, route) {
    if (route === 'projects') { container.replaceChildren(); container.hidden = true; return; }
    container.hidden = false;
    const p = store.ensureCurrent();
    const select = h('select', { 'aria-label': 'Current project' },
      store.list().map((x) => h('option', { value: x.id, selected: x.id === p.id }, x.name)));
    select.addEventListener('change', () => store.open(select.value));

    const saveState = h('span', { class: 'save-state', role: 'status' }, 'Saved in this browser');
    subscribe('edit', () => { saveState.textContent = 'Saving…'; });
    subscribe('saved', () => { saveState.textContent = 'Saved in this browser'; saveState.classList.remove('error'); });
    subscribe('save-error', () => {
      saveState.textContent = 'Not saved: browser storage is full or blocked';
      saveState.classList.add('error');
      toast('Your changes could not be saved in this browser. Export the project to keep a copy.', 'error');
    });

    const stepper = h('ol', { class: 'stepper' });
    const drawStepper = () => {
      const prog = sectionProgress(store.current());
      stepper.replaceChildren(...Object.entries(S.SECTIONS).map(([key, s], i) => h('li', { class: `${key === route ? 'current' : ''} ${prog[key] ? 'done' : ''}` },
        i > 0 && h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
        h('a', { href: `#/${key}`, 'aria-current': key === route ? 'step' : null },
          h('span', { class: 'step-num' }, s.step), s.short,
          h('span', { class: 'visually-hidden' }, prog[key] ? ' (has content)' : ' (empty)')))));
    };
    subscribe('edit', drawStepper);
    drawStepper();

    container.replaceChildren(
      h('div', { class: 'project-bar-inner' },
        h('div', { class: 'row' }, h('span', { class: 'hint' }, 'Project'), select,
          h('a', { href: '#/projects', class: 'link-small' }, 'Manage projects')),
        stepper,
        saveState));
  }

  /** "Continue to …" footer. */
  function nextStep({ text, label, onClick, back }) {
    return h('div', { class: 'next-step' },
      back ? h('a', { href: back.href, class: 'btn btn-ghost' }, `← ${back.label}`) : h('span'),
      h('div', { class: 'next-right' },
        text && h('p', { class: 'hint' }, text),
        label && h('button', { type: 'button', class: 'btn btn-primary', onClick }, `${label} →`)));
  }

  SC.ui = {
    subscribe, disposeView, toast, bound, boundPath, boundItem, options, datalist, field, panel, statusBadge,
    emptyState, sectionHeader, plannedAction, originBadge, decisionButtons, confirmAction,
    resourceEditor, aiResourceList, resourcesOverview, scriptInput, sectionProgress, renderProjectBar, nextStep,
  };
})(window.SC);
