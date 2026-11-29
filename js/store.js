/*
 * Project store: keeps every project in the browser's localStorage and notifies
 * the interface when something changes.
 *
 * Topics emitted by update():
 *   'edit'      – text typed into a field (no re-render needed)
 *   'resources' – resources added/removed/changed
 *   'claims', 'uncertainties', 'segments', 'visuals', 'script' – list or script changes
 *   'projects'  – project created, renamed, deleted or switched
 *   'saved' / 'save-error'
 */
(function (SC) {
  'use strict';
  const S = SC.schema;
  const KEY = 'scicomm-assistant:v1';

  const listeners = new Map();
  let state = load();
  let dirty = false;

  function emptyState() {
    return { version: 1, currentProjectId: null, projects: {} };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return emptyState();
      const parsed = JSON.parse(raw);
      const s = { ...emptyState(), ...parsed, projects: {} };
      for (const [id, p] of Object.entries(parsed.projects || {})) s.projects[id] = S.migrateProject(p);
      if (s.currentProjectId && !s.projects[s.currentProjectId]) s.currentProjectId = null;
      return s;
    } catch (err) {
      console.warn('Could not read saved projects', err);
      return emptyState();
    }
  }

  function persist() {
    if (!dirty) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      dirty = false;
      emit('saved');
    } catch (err) {
      console.error('Saving failed', err);
      emit('save-error', err);
    }
  }

  const scheduleSave = SC.util.debounce(persist, 400);

  function markDirty() {
    dirty = true;
    scheduleSave();
  }

  window.addEventListener('beforeunload', persist);
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

  // Keep several open tabs consistent.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    state = load();
    emit('projects');
  });

  function on(topic, fn) {
    if (!listeners.has(topic)) listeners.set(topic, new Set());
    listeners.get(topic).add(fn);
    return () => listeners.get(topic).delete(fn);
  }

  function emit(topic, data) {
    for (const t of [topic, '*']) {
      const set = listeners.get(t);
      if (set) [...set].forEach((fn) => fn(data, topic));
    }
  }

  /* ---------- Projects ---------- */

  function list() {
    return Object.values(state.projects).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  function get(id) {
    return state.projects[id] || null;
  }

  function current() {
    return get(state.currentProjectId);
  }

  /** Sections can be opened directly: if no project is open, start one silently. */
  function ensureCurrent() {
    return current() || create('Untitled project', { silent: true });
  }

  function create(name, { silent = false } = {}) {
    const p = S.createProject((name || '').trim() || 'Untitled project');
    state.projects[p.id] = p;
    state.currentProjectId = p.id;
    markDirty();
    if (!silent) emit('projects');
    return p;
  }

  function open(id) {
    if (!state.projects[id]) return null;
    state.currentProjectId = id;
    markDirty();
    emit('projects');
    return state.projects[id];
  }

  function rename(id, name) {
    const p = get(id);
    if (!p) return;
    p.name = (name || '').trim() || 'Untitled project';
    p.updatedAt = new Date().toISOString();
    markDirty();
    emit('projects');
  }

  function remove(id) {
    delete state.projects[id];
    if (state.currentProjectId === id) state.currentProjectId = null;
    markDirty();
    persist();
    emit('projects');
  }

  /** Mutate the current project. `topic` tells listeners what kind of change happened. */
  function update(mutator, topic = 'edit') {
    const p = ensureCurrent();
    mutator(p);
    p.updatedAt = new Date().toISOString();
    markDirty();
    emit(topic, p);
    if (topic !== 'edit') emit('edit', p);
    return p;
  }

  function exportJSON(id) {
    const p = get(id);
    return JSON.stringify({ format: 'scicomm-project', version: S.SCHEMA_VERSION, exportedAt: new Date().toISOString(), project: p }, null, 2);
  }

  function importJSON(text) {
    const data = JSON.parse(text);
    const raw = data && data.format === 'scicomm-project' ? data.project : data;
    if (!raw || typeof raw !== 'object' || !raw.research) throw new Error('This file is not a sci comm brand project export.');
    const p = S.migrateProject(raw);
    p.id = S.createProject().id; // never overwrite an existing project
    p.name = `${p.name} (imported)`;
    p.updatedAt = new Date().toISOString();
    state.projects[p.id] = p;
    state.currentProjectId = p.id;
    markDirty();
    persist();
    emit('projects');
    return p;
  }

  function flush() {
    persist();
  }

  SC.store = { on, emit, list, get, current, ensureCurrent, create, open, rename, remove, update, exportJSON, importJSON, flush, STORAGE_KEY: KEY };
})(window.SC);
