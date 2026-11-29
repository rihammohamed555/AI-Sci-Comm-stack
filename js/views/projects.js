/* Projects: start, open, rename, export/import and delete projects; explains both ways of working. */
(function (SC) {
  'use strict';
  const { h, formatDate, downloadText, slug } = SC.util;
  const ui = SC.ui;
  const store = SC.store;
  const S = SC.schema;

  function render(root) {
    root.replaceChildren(
      h('header', { class: 'section-header' },
        h('h1', null, 'Your Science Communication ', h('span', { class: 'highlight' }, 'Team')),
        h('p', { class: 'subtitle' }, 'A production assistant for science communicators. Use the three tools in order for a full production, or open any one of them on its own.')),
      workflowPanel(),
      projectsPanel(),
      statusPanel());
  }

  function workflowPanel() {
    const card = (key, text) => {
      const s = S.SECTIONS[key];
      return h('a', { href: `#/${key}`, class: 'tool-card' },
        h('span', { class: 'step-num' }, s.step),
        h('strong', null, s.title),
        h('span', { class: 'hint' }, text),
        h('span', { class: 'tool-open' }, 'Open →'));
    };
    return ui.panel('Three tools, one project', h('div', null,
      h('div', { class: 'tool-grid' },
        card('research', 'Collect sources, set the focus and audience, and prepare an initial script.'),
        card('factcheck', 'Check scientific claims in your own script or one from step 1, and refine it.'),
        card('editing', 'Get a scene-by-scene editing plan for a script, footage, or both.')),
      h('div', { class: 'two-col' },
        h('div', null,
          h('h3', null, 'Full production workflow'),
          h('p', { class: 'hint' }, 'Work through steps 1 → 2 → 3 in one project. Sources, topic, preferences, the script, its corrections and supporting evidence carry over automatically, so you never enter them twice.')),
        h('div', null,
          h('h3', null, 'Use a single tool'),
          h('p', { class: 'hint' }, 'No step is required before another. Already have a script? Go straight to Fact-Checking. Already filmed? Open the Editing Companion and add your footage.')))));
  }

  function projectsPanel() {
    const body = h('div');
    const nameInput = h('input', { type: 'text', placeholder: 'e.g. Artificial muscles explainer', 'aria-label': 'New project name' });
    const createBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Create project');
    const create = () => {
      const p = store.create(nameInput.value);
      ui.toast(`Project "${p.name}" created.`);
      location.hash = '#/research';
    };
    createBtn.addEventListener('click', create);
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });

    const importInput = h('input', { type: 'file', accept: '.json,application/json', id: 'import-project', class: 'visually-hidden' });
    importInput.addEventListener('change', async () => {
      const file = importInput.files[0];
      importInput.value = '';
      if (!file) return;
      try {
        const p = store.importJSON(await file.text());
        ui.toast(`Imported "${p.name}".`);
      } catch (err) {
        ui.toast(`Import failed: ${err.message}`, 'error');
      }
    });

    const listBox = h('div');
    function draw() {
      const projects = store.list();
      const current = store.current();
      listBox.replaceChildren(projects.length === 0
        ? ui.emptyState('No projects yet. Create one above, or open any tool and a project will be started for you.')
        : h('ul', { class: 'items' }, projects.map((p) => projectRow(p, current && current.id === p.id))));
    }
    ui.subscribe('projects', draw);
    draw();

    body.append(
      h('div', { class: 'row add-row' }, nameInput, createBtn),
      listBox,
      h('div', { class: 'row wrap' },
        h('label', { for: 'import-project', class: 'btn btn-ghost' }, 'Import project file (.json)'), importInput),
      h('p', { class: 'hint' }, 'Projects are stored in this browser only (localStorage). Export a project to back it up or move it to another device. Uploaded videos are never stored; only their file details are.'));
    return ui.panel('Projects', body, { status: 'works' });
  }

  function projectRow(p, isCurrent) {
    const prog = ui.sectionProgress(p);
    const steps = Object.entries(S.SECTIONS).map(([key, s]) => h('a', {
      href: `#/${key}`, class: `chip ${prog[key] ? 'chip-done' : ''}`,
      onClick: () => store.open(p.id),
    }, `${s.step} ${s.short}${prog[key] ? ' ✓' : ''}`));

    return h('li', { class: `item project-item ${isCurrent ? 'is-current' : ''}` },
      h('div', { class: 'project-main' },
        h('strong', null, p.name), isCurrent && h('span', { class: 'tag tag-user' }, 'open'),
        h('div', { class: 'hint' }, `${p.resources.length} sources · updated ${formatDate(p.updatedAt)}`),
        h('div', { class: 'row wrap chips' }, steps)),
      h('div', { class: 'row wrap project-actions' },
        h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => {
          const name = window.prompt('Rename project', p.name);
          if (name != null) store.rename(p.id, name);
        } }, 'Rename'),
        h('button', { type: 'button', class: 'btn btn-small btn-ghost', onClick: () => {
          downloadText(`${slug(p.name)}.scicomm.json`, store.exportJSON(p.id), 'application/json');
        } }, 'Export'),
        h('button', { type: 'button', class: 'btn btn-small btn-danger', onClick: () => {
          if (ui.confirmAction(`Delete "${p.name}" from this browser? This cannot be undone. Export it first if you want a copy.`)) store.remove(p.id);
        } }, 'Delete')));
  }

  function statusPanel() {
    const works = [
      'Projects saved in your browser, with export and import',
      'Adding, labelling and removing source URLs',
      'Focus, audience, duration, language and complexity settings',
      'Writing and editing scripts; importing them between tools; uploading .docx/.txt files',
      'Flagging uncertain statements; recording claims, evidence and corrections by hand',
      'Accept or reject a correction; compare the original and refined scripts side by side',
      'Local video preview with timestamps; a scene-by-scene plan you can edit',
      'Recording visual resources with licence details and automatic rights warnings',
      'Downloading scripts and editing plans',
    ];
    const planned = [
      'AI research summary, initial script draft, storytelling angles, citations and quotations',
      'AI discovery of additional scientific sources',
      'AI claim extraction and verification against scientific sources',
      'AI analysis of scripts and video for editing suggestions',
      'Search for openly licensed visual resources',
    ];
    return ui.panel('What works today', h('div', { class: 'two-col' },
      h('div', null, h('h3', null, ui.statusBadge('works')), h('ul', { class: 'checklist' }, works.map((t) => h('li', { class: 'ok' }, t)))),
      h('div', null, h('h3', null, ui.statusBadge('planned')), h('ul', { class: 'checklist' }, planned.map((t) => h('li', { class: 'todo' }, t))),
        h('p', { class: 'hint' }, 'Planned features already have their place in the interface, but they show no content until they are connected. The site never makes up findings, citations, verification results or editing advice.'))));
  }

  SC.views = SC.views || {};
  SC.views.projects = { title: 'Projects', render };
})(window.SC);
