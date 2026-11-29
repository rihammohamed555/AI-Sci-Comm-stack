/* 3 · Editing Companion */
(function (SC) {
  'use strict';
  const { h, formatBytes, formatTime, parseTime, downloadText, slug, hostOf, normaliseUrl } = SC.util;
  const ui = SC.ui;
  const store = SC.store;
  const S = SC.schema;

  // The video file stays in memory for this browser session only (never saved or uploaded).
  const media = { file: null, url: null, projectId: null };
  let player = null;

  function render(root) {
    const p = store.ensureCurrent();
    if (media.projectId && media.projectId !== p.id) releaseVideo();
    player = null;

    root.replaceChildren(
      ui.sectionHeader('editing'),

      h('h2', { class: 'group-title' }, 'Inputs'),
      h('p', { class: 'hint group-hint' }, 'Provide a script, video footage, or both. Neither is required to start.'),
      scriptPanel(),
      videoPanel(),
      instructionsPanel(),
      ui.panel('Generate an editing plan', ui.plannedAction({
        label: 'Create editing plan',
        readiness: (x) => [
          [!!x.editing.script.trim() || !!x.editing.video, 'Script or video provided'],
        ],
        buildRequest: (x) => SC.services.buildEditingRequest(x, media.file),
        run: SC.services.runEditingPlan,
      }), {
        status: 'planned',
        intro: 'When connected, the AI will go through your script segments or video timestamps and suggest specific visuals and edits for each one, not generic tips.',
      }),

      h('h2', { class: 'group-title' }, 'Editing plan'),
      segmentsPanel(),
      visualsPanel(),

      ui.nextStep({ back: { href: '#/factcheck', label: 'Fact-Checking' }, text: 'This plan is a guide for your own video editor. It does not produce a finished video.' }));
  }

  /* ---------- Script ---------- */

  function sourceText(p) {
    const e = p.editing;
    if (e.scriptSource === 'research') return 'imported from Research (step 1)';
    if (e.scriptSource === 'factcheck') return 'imported from Fact-Checking (step 2, refined)';
    if (e.scriptSource === 'upload') return `uploaded file ${e.scriptSourceName}`;
    return e.script.trim() ? 'pasted or typed' : '';
  }

  function scriptPanel() {
    return ui.panel('Script', ui.scriptInput({
      id: 'editing-script',
      label: 'Script for the editing plan',
      rows: 12,
      placeholder: 'Paste your script, import it from an earlier step, or upload a document. Optional if you only have footage.',
      imports: [
        { label: 'Import refined script from Fact-Checking', sectionName: 'Fact-Checking', source: 'factcheck', read: (p) => p.factcheck.refinedScript || p.factcheck.originalScript },
        { label: 'Import script from Research', sectionName: 'Research', source: 'research', read: (p) => p.research.script },
      ],
      get: (p) => p.editing.script,
      getSource: sourceText,
      set: (p, text, source, name) => {
        p.editing.script = text;
        if (source) { p.editing.scriptSource = source; p.editing.scriptSourceName = name || ''; }
        else if (!p.editing.scriptSource) p.editing.scriptSource = 'pasted';
      },
    }), { status: 'works' });
  }

  /* ---------- Video ---------- */

  function releaseVideo() {
    if (media.url) URL.revokeObjectURL(media.url);
    media.file = null; media.url = null; media.projectId = null;
  }

  function videoPanel() {
    const box = h('div');
    const fileInput = h('input', { type: 'file', accept: 'video/*', id: 'video-file', class: 'visually-hidden' });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      releaseVideo();
      media.file = file;
      media.url = URL.createObjectURL(file);
      media.projectId = store.current().id;
      store.update((p) => { p.editing.video = { name: file.name, size: file.size, type: file.type, duration: null }; }, 'video');
    });

    const draw = () => {
      const v = store.current().editing.video;
      const hasFile = media.file && v && media.file.name === v.name;
      const chooser = h('label', { for: 'video-file', class: 'btn btn-ghost' }, v ? 'Choose a different video' : 'Choose video file');
      if (!v) {
        player = null;
        box.replaceChildren(h('div', { class: 'row wrap' }, chooser, fileInput),
          ui.emptyState('No video added. Add raw or partly edited footage to plan edits against timestamps.'));
        return;
      }
      const meta = h('p', { class: 'hint' }, `${v.name} · ${formatBytes(v.size)}${v.duration ? ` · ${formatTime(v.duration)}` : ''}`);
      let videoEl = null;
      if (hasFile) {
        videoEl = h('video', { src: media.url, controls: true, preload: 'metadata', class: 'video' });
        videoEl.addEventListener('loadedmetadata', () => {
          if (isFinite(videoEl.duration) && store.current().editing.video) {
            store.update((p) => { p.editing.video.duration = videoEl.duration; });
            meta.textContent = `${v.name} · ${formatBytes(v.size)} · ${formatTime(videoEl.duration)}`;
          }
        });
        videoEl.addEventListener('error', () => ui.toast('This browser cannot play this video format. Timestamps can still be typed by hand.', 'warn'));
      }
      player = videoEl;
      box.replaceChildren(
        hasFile ? videoEl : h('div', { class: 'notice' }, 'The video file is not kept between visits. Choose the same file again to preview it; your plan and timestamps are saved.'),
        meta,
        h('div', { class: 'row wrap' },
          hasFile && h('button', { type: 'button', class: 'btn btn-primary', onClick: () => addSegmentAt(player ? player.currentTime : 0) }, 'Add plan segment at current time'),
          chooser, fileInput,
          h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => {
            releaseVideo();
            store.update((p) => { p.editing.video = null; }, 'video');
          } }, 'Remove video')));
    };
    ui.subscribe('video', draw);
    draw();
    return ui.panel('Video footage', box, {
      status: 'works',
      intro: 'The video plays in your browser only. It is not uploaded or stored; only the file name, size and length are saved with the project.',
    });
  }

  /* ---------- Instructions ---------- */

  function instructionsPanel() {
    const pref = store.current().preferences;
    const summary = [pref.audience && `Audience: ${pref.audience}`, pref.duration && `Length: ${pref.duration}`, pref.language && `Language: ${pref.language}`,
      pref.complexity && `Complexity: ${S.labelOf(S.COMPLEXITY, pref.complexity)}`].filter(Boolean).join(' · ');
    return ui.panel('Editing instructions and style', h('div', null,
      ui.field('Editing instructions', ui.boundPath(h('textarea', { rows: 3, placeholder: 'e.g. Keep the intro under 15 seconds; I only have a phone and screen recordings for B-roll.' }), 'editing.instructions'), { wide: true }),
      ui.field('Style preferences', ui.boundPath(h('textarea', { rows: 2, placeholder: 'e.g. Calm, documentary feel; minimal text; warm colour grade; hand-drawn diagrams.' }), 'editing.style'), { wide: true }),
      h('p', { class: 'hint' }, summary ? `Project preferences used: ${summary}. ` : 'No audience or format preferences set yet. ', h('a', { href: '#/research' }, 'Change them in Research'))),
    { status: 'works' });
  }

  /* ---------- Segments ---------- */

  function addSegmentAt(seconds) {
    store.update((p) => p.editing.segments.push(S.createSegment({ kind: 'timestamp', start: Math.floor(seconds) })), 'segments');
    ui.toast(`Segment added at ${formatTime(seconds)}.`);
  }

  function splitScript() {
    const p = store.current();
    const paras = p.editing.script.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
    if (!paras.length) { ui.toast('Add a script first.', 'warn'); return; }
    if (p.editing.segments.length && !ui.confirmAction(`Add ${paras.length} segments, one per paragraph, after the existing ones?`)) return;
    store.update((x) => paras.forEach((t) => x.editing.segments.push(S.createSegment({ kind: 'script', excerpt: t }))), 'segments');
  }

  function segmentsPanel() {
    const box = h('div');
    const draw = () => {
      const segs = store.current().editing.segments;
      box.replaceChildren(
        segs.length === 0
          ? ui.emptyState('No segments yet. When AI planning is connected, suggestions will appear here scene by scene. You can already build the plan yourself: split the script into segments, or add segments from the video.', { planned: true })
          : h('div', { class: 'stack' }, segs.map((s, i) => segmentCard(s, i, segs.length))),
        h('div', { class: 'row wrap' },
          h('button', { type: 'button', class: 'btn btn-ghost', onClick: splitScript }, 'Split script into segments (one per paragraph)'),
          h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => store.update((p) => p.editing.segments.push(S.createSegment()), 'segments') }, '+ Add segment')));
    };
    ui.subscribe('segments', draw);
    ui.subscribe('visuals', draw);
    draw();

    const exportBtn = h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: exportPlan }, 'Download plan (.md)');
    return ui.panel('Scene-by-scene plan', box, {
      status: 'planned', actions: exportBtn,
      intro: 'Each segment links a script excerpt or video timestamp to an editing action, the reason for it, matching visual resources and extra instructions. Edit, accept or reject each one. Changes save automatically. Splitting the script only creates empty segments; it does not generate suggestions.',
    });
  }

  function segmentCard(s, index, total) {
    const find = (p) => p.editing.segments.find((x) => x.id === s.id);
    const anchorKind = h('select', { 'aria-label': 'Segment anchor' }, ui.options([{ value: 'script', label: 'Script excerpt' }, { value: 'timestamp', label: 'Video timestamp' }], s.anchor.kind));
    const excerpt = ui.boundItem(h('textarea', { rows: 3, placeholder: 'The script lines this segment covers' }), find, 'anchor.excerpt');
    const timeInput = (key, label) => {
      const input = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'm:ss', class: 'time', 'aria-label': label, value: formatTime(s.anchor[key]) });
      input.addEventListener('change', () => {
        const t = parseTime(input.value);
        input.classList.toggle('invalid', input.value.trim() !== '' && t == null);
        if (t != null || !input.value.trim()) store.update((p) => { find(p).anchor[key] = t; });
      });
      return input;
    };
    const jump = h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => {
      const t = store.current().editing.segments.find((x) => x.id === s.id).anchor.start;
      if (player && t != null) { player.currentTime = t; player.play(); } else ui.toast('Load the video above to jump to this time.', 'warn');
    } }, '▶ Play from here');
    const setNow = h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => {
      if (!player) { ui.toast('Load the video above first.', 'warn'); return; }
      store.update((p) => { find(p).anchor.end = Math.floor(player.currentTime); }, 'segments');
    } }, 'Set end to current time');
    const timeRow = h('div', { class: 'row wrap' }, h('span', { class: 'hint' }, 'From'), timeInput('start', 'Start time'), h('span', { class: 'hint' }, 'to'), timeInput('end', 'End time'), jump, setNow);
    const syncAnchor = () => {
      const kind = anchorKind.value;
      timeRow.hidden = kind !== 'timestamp';
    };
    anchorKind.addEventListener('change', () => { store.update((p) => { find(p).anchor.kind = anchorKind.value; }); syncAnchor(); });
    syncAnchor();

    const visuals = store.current().editing.visualResources;
    const visualPicker = h('fieldset', { class: 'issue-types' }, h('legend', null, 'Visual resources for this segment'),
      visuals.length === 0
        ? h('p', { class: 'hint' }, 'No visual resources recorded yet (see below).')
        : visuals.map((v) => {
          const cb = h('input', { type: 'checkbox', checked: s.visualResourceIds.includes(v.id) });
          cb.addEventListener('change', () => store.update((p) => {
            const seg = find(p);
            seg.visualResourceIds = cb.checked ? [...new Set([...seg.visualResourceIds, v.id])] : seg.visualResourceIds.filter((x) => x !== v.id);
          }));
          const blocked = S.rightsFlags(v).some((f) => f.level === 'block');
          return h('label', { class: 'check' }, cb, v.title || (v.sourceUrl ? hostOf(v.sourceUrl) : 'Untitled resource'), blocked && h('span', { class: 'tag tag-warn' }, 'rights unknown'));
        }));

    const move = (dir) => store.update((p) => {
      const arr = p.editing.segments;
      const i = arr.findIndex((x) => x.id === s.id);
      const j = i + dir;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }, 'segments');

    return h('article', { class: `claim segment decision-${s.decision}` },
      h('div', { class: 'claim-head' },
        h('span', { class: 'claim-num' }, `Segment ${index + 1}`),
        ui.originBadge(s.origin),
        s.decision !== 'pending' && h('span', { class: `tag tag-${s.decision}` }, S.DECISIONS[s.decision]),
        h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Move up', title: 'Move up', disabled: index === 0, onClick: () => move(-1) }, '↑'),
        h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Move down', title: 'Move down', disabled: index === total - 1, onClick: () => move(1) }, '↓'),
        h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Delete segment', title: 'Delete segment', onClick: () => {
          if (ui.confirmAction('Delete this segment?')) store.update((p) => { p.editing.segments = p.editing.segments.filter((x) => x.id !== s.id); }, 'segments');
        } }, '×')),
      h('div', { class: 'row' }, h('span', { class: 'hint' }, 'Anchored to'), anchorKind),
      ui.field('Script excerpt', excerpt, { wide: true }),
      timeRow,
      h('div', { class: 'grid-2' },
        ui.field('Type of action', ui.boundItem(h('select', null, ui.options(S.EDIT_ACTIONS, s.actionType, { placeholder: 'Choose…' })), find, 'actionType')),
        h('div')),
      ui.field('Suggested visual or editing action', ui.boundItem(h('textarea', { rows: 2 }), find, 'action'), { wide: true }),
      ui.field('Why this helps', ui.boundItem(h('textarea', { rows: 2 }), find, 'rationale'), { wide: true }),
      visualPicker,
      ui.field('Additional editing instructions', ui.boundItem(h('textarea', { rows: 2 }), find, 'instructions'), { wide: true }),
      ui.decisionButtons(s, (decision) => store.update((p) => { find(p).decision = decision; }, 'segments')));
  }

  /* ---------- Visual resources ---------- */

  function visualsPanel() {
    const box = h('div');
    const draw = () => {
      const items = store.current().editing.visualResources;
      box.replaceChildren(
        h('div', { class: 'subpanel panel-planned' },
          h('div', { class: 'panel-head' }, h('h3', null, 'Search openly licensed visuals'), ui.statusBadge('planned')),
          h('p', { class: 'hint' }, 'When connected, this will look for public domain images, Creative Commons media, openly licensed illustrations, diagrams, animations and stock footage that match specific segments. Every result will show its licence details, and anything whose rights cannot be established will be flagged.'),
          ui.plannedAction({ label: 'Find visuals for my segments', buildRequest: SC.services.buildEditingRequest, run: SC.services.runVisualSearch })),
        items.length === 0
          ? ui.emptyState('No visual resources recorded. Add ones you have found yourself to keep their licence details next to your plan.')
          : h('div', { class: 'stack' }, items.map(visualCard)),
        h('button', { type: 'button', class: 'btn btn-ghost', onClick: () => store.update((p) => p.editing.visualResources.push(S.createVisualResource()), 'visuals') }, '+ Add a visual resource'));
    };
    ui.subscribe('visuals', draw);
    draw();
    return ui.panel('Visual resources and usage rights', box, {
      status: 'works',
      intro: 'Being publicly accessible does not make content free to reuse. Record the licence for every visual before you use it.',
    });
  }

  function visualCard(v) {
    const find = (p) => p.editing.visualResources.find((x) => x.id === v.id);
    const flagsBox = h('ul', { class: 'flags' });
    const preview = h('div', { class: 'preview' });
    const usedIn = store.current().editing.segments
      .map((s, i) => (s.visualResourceIds.includes(v.id) ? i + 1 : null)).filter(Boolean);

    const refresh = () => {
      const cur = find(store.current());
      if (!cur) return;
      const flags = S.rightsFlags(cur);
      flagsBox.replaceChildren(...(flags.length
        ? flags.map((f) => h('li', { class: `flag flag-${f.level}` }, f.text))
        : [h('li', { class: 'flag flag-ok' }, 'Licence details recorded. Still double-check the terms on the original source.')]));
      const src = normaliseUrl(cur.previewUrl);
      if (src) {
        const img = h('img', { src, alt: cur.title ? `Preview of ${cur.title}` : 'Preview', loading: 'lazy', referrerpolicy: 'no-referrer' });
        img.addEventListener('error', () => preview.replaceChildren(h('span', { class: 'hint' }, 'Preview could not be loaded.')));
        preview.replaceChildren(img);
      } else preview.replaceChildren(h('span', { class: 'hint' }, 'No preview'));
    };

    const input = (key, attrs = {}) => {
      const el = ui.boundItem(h(attrs.rows ? 'textarea' : 'input', { type: attrs.rows ? null : (attrs.type || 'text'), ...attrs }), find, key);
      el.addEventListener('input', refresh);
      return el;
    };
    const select = (key) => {
      const el = ui.boundItem(h('select', null, ui.options(S.PERMISSIONS, v[key])), find, key);
      el.addEventListener('change', refresh);
      return el;
    };
    const sourceLink = h('a', { target: '_blank', rel: 'noopener noreferrer', class: 'link-small' }, 'Open original ↗');
    const sourceInput = input('sourceUrl', { type: 'url', placeholder: 'https://…' });
    const syncLink = () => { const u = normaliseUrl(sourceInput.value); sourceLink.hidden = !u; if (u) sourceLink.href = u; };
    sourceInput.addEventListener('input', syncLink);
    syncLink();

    const card = h('article', { class: 'claim visual' },
      h('div', { class: 'claim-head' },
        h('span', { class: 'claim-num' }, v.title || 'Visual resource'),
        ui.originBadge(v.origin),
        usedIn.length > 0 && h('span', { class: 'tag' }, `used in segment ${usedIn.join(', ')}`),
        h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': 'Delete visual resource', title: 'Delete', onClick: () => {
          if (!ui.confirmAction('Delete this visual resource?')) return;
          store.update((p) => {
            p.editing.visualResources = p.editing.visualResources.filter((x) => x.id !== v.id);
            p.editing.segments.forEach((s) => { s.visualResourceIds = s.visualResourceIds.filter((x) => x !== v.id); });
          }, 'visuals');
        } }, '×')),
      h('div', { class: 'visual-body' },
        preview,
        h('div', { class: 'grow' },
          h('div', { class: 'grid-2' },
            ui.field('Title / description', input('title')),
            ui.field('Original source link', h('div', { class: 'stack-small' }, sourceInput, sourceLink)),
            ui.field('Preview image URL', input('previewUrl', { type: 'url', placeholder: 'Direct link to an image (optional)' })),
            ui.field('Creator or copyright holder', input('creator')),
            ui.field('Licence type', input('licence', { list: 'licences', placeholder: 'e.g. CC BY 4.0' })),
            ui.field('Attribution requirements', input('attribution', { placeholder: 'e.g. “Image: J. Doe / CC BY 4.0”' })),
            ui.field('Commercial use', select('commercialUse')),
            ui.field('Modification', select('modification'))),
          ui.field('Other usage restrictions', input('restrictions', { rows: 2 }), { wide: true }))),
      ui.datalist('licences', S.LICENCES),
      flagsBox);
    refresh();
    return card;
  }

  /* ---------- Export ---------- */

  function exportPlan() {
    const p = store.current();
    const e = p.editing;
    if (!e.segments.length && !e.visualResources.length) { ui.toast('The plan is empty.', 'warn'); return; }
    const vById = Object.fromEntries(e.visualResources.map((v) => [v.id, v]));
    const lines = [`# Editing plan: ${p.name}`, ''];
    if (e.video) lines.push(`Video: ${e.video.name}${e.video.duration ? ` (${formatTime(e.video.duration)})` : ''}`, '');
    if (e.instructions) lines.push(`Instructions: ${e.instructions}`, '');
    if (e.style) lines.push(`Style: ${e.style}`, '');
    e.segments.forEach((s, i) => {
      const where = s.anchor.kind === 'timestamp'
        ? `${formatTime(s.anchor.start) || '?'}${s.anchor.end != null ? `–${formatTime(s.anchor.end)}` : ''}`
        : 'Script excerpt';
      lines.push(`## Segment ${i + 1} · ${where} · ${S.DECISIONS[s.decision]}`, '');
      if (s.anchor.excerpt) lines.push(...s.anchor.excerpt.split('\n').map((l) => `> ${l}`), '');
      if (s.actionType) lines.push(`- **Action type:** ${S.labelOf(S.EDIT_ACTIONS, s.actionType)}`);
      if (s.action) lines.push(`- **Action:** ${s.action}`);
      if (s.rationale) lines.push(`- **Why:** ${s.rationale}`);
      if (s.instructions) lines.push(`- **Instructions:** ${s.instructions}`);
      s.visualResourceIds.map((id) => vById[id]).filter(Boolean).forEach((v) => lines.push(`- **Visual:** ${v.title || v.sourceUrl} (${v.licence || 'licence unknown'})`));
      lines.push('');
    });
    if (e.visualResources.length) {
      lines.push('## Visual resources', '');
      e.visualResources.forEach((v) => {
        lines.push(`### ${v.title || 'Untitled'}`,
          `- Source: ${v.sourceUrl || 'not recorded'}`,
          `- Creator / rights holder: ${v.creator || 'not recorded'}`,
          `- Licence: ${v.licence || 'not established'}`,
          `- Attribution: ${v.attribution || 'not recorded'}`,
          `- Commercial use: ${S.labelOf(S.PERMISSIONS, v.commercialUse)}`,
          `- Modification: ${S.labelOf(S.PERMISSIONS, v.modification)}`);
        if (v.restrictions) lines.push(`- Restrictions: ${v.restrictions}`);
        S.rightsFlags(v).forEach((f) => lines.push(`- ⚠ ${f.text}`));
        lines.push('');
      });
    }
    downloadText(`${slug(p.name)}-editing-plan.md`, lines.join('\n'), 'text/markdown');
  }

  SC.views = SC.views || {};
  SC.views.editing = { title: 'Editing Companion', render };
})(window.SC);
