/*
 * Data model for a production project.
 *
 * One project holds everything the three sections share. Sections read from and
 * write to the same object, which is how information carries over without the
 * communicator re-entering it. Fields under `*.output` are reserved for future
 * AI results; today they stay empty unless the communicator fills them by hand.
 *
 * Bump SCHEMA_VERSION and extend migrateProject() when the shape changes.
 */
(function (SC) {
  'use strict';
  const { uid } = SC.util;

  const SCHEMA_VERSION = 1;

  /* ---------- Option lists ---------- */

  const RESOURCE_KINDS = [
    { value: 'profile', label: 'Researcher profile' },
    { value: 'publication', label: 'Scientific publication' },
    { value: 'group', label: 'Research group website' },
    { value: 'project', label: 'Scientific project website' },
    { value: 'other', label: 'Other scientific resource' },
  ];

  const ORIGINS = {
    user: 'Added by you',
    ai: 'Found by AI',
  };

  const SECTIONS = {
    research: { step: 1, short: 'Research', title: 'Research & Script Preparation' },
    factcheck: { step: 2, short: 'Fact-Check', title: 'Fact-Checking & Script Refinement' },
    editing: { step: 3, short: 'Editing', title: 'Editing Companion' },
  };

  const FOCUS_MODES = [
    { value: 'overview', label: "General overview of a researcher's work", desc: 'A broad introduction to the researcher and their main contributions.' },
    { value: 'area', label: 'A specific area of their research', desc: 'Zoom in on one line of work, method or project.' },
    { value: 'topic', label: 'A scientific topic or research question', desc: 'Start from a topic or question rather than from a person.' },
  ];

  const COMPLEXITY = [
    { value: 'introductory', label: 'Introductory: no prior knowledge' },
    { value: 'general', label: 'General: curious non-experts' },
    { value: 'informed', label: 'Informed: some science background' },
    { value: 'specialist', label: 'Specialist: experts in the field' },
  ];

  const DURATIONS = ['Under 1 minute', '1–3 minutes', '3–5 minutes', '5–10 minutes', '10–20 minutes', 'Over 20 minutes'];

  const AUDIENCES = ['General public', 'School students', 'University students', 'Teachers', 'Policy makers', 'Industry professionals', 'Fellow researchers', 'Funders'];

  const LANGUAGES = ['English', 'Arabic', 'Chinese', 'Dutch', 'French', 'German', 'Hindi', 'Italian', 'Japanese', 'Portuguese', 'Spanish', 'Swedish'];

  const CLAIM_STATUSES = [
    { value: 'unchecked', label: 'Not yet checked' },
    { value: 'supported', label: 'Supported by sources' },
    { value: 'partly', label: 'Partly supported' },
    { value: 'needs-context', label: 'Needs more context' },
    { value: 'needs-verification', label: 'Needs further verification' },
    { value: 'unsupported', label: 'Unsupported' },
    { value: 'incorrect', label: 'Incorrect' },
  ];

  const ISSUE_TYPES = [
    { value: 'incorrect', label: 'Scientifically incorrect' },
    { value: 'unsupported', label: 'Unsupported claim' },
    { value: 'oversimplified', label: 'Misleading simplification' },
    { value: 'exaggerated', label: 'Exaggerated conclusion' },
    { value: 'context', label: 'Lacks scientific context' },
    { value: 'verify', label: 'Requires further verification' },
  ];

  const DECISIONS = { pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected' };

  const EDIT_ACTIONS = [
    { value: 'broll', label: 'B-roll' },
    { value: 'visual-explanation', label: 'Visual explanation of a concept' },
    { value: 'illustration', label: 'Scientific illustration / diagram' },
    { value: 'animation', label: 'Animation' },
    { value: 'text-overlay', label: 'Text overlay' },
    { value: 'cut', label: 'Cut / transition' },
    { value: 'camera', label: 'Camera perspective change' },
    { value: 'pacing', label: 'Pacing adjustment' },
    { value: 'storytelling', label: 'Visual storytelling technique' },
    { value: 'accessibility', label: 'Make complex information more accessible' },
    { value: 'other', label: 'Other' },
  ];

  const PERMISSIONS = [
    { value: 'unknown', label: 'Not established' },
    { value: 'yes', label: 'Allowed' },
    { value: 'conditions', label: 'Allowed with conditions' },
    { value: 'no', label: 'Not allowed' },
  ];

  const LICENCES = [
    'Public domain', 'CC0 1.0', 'CC BY 4.0', 'CC BY-SA 4.0', 'CC BY-ND 4.0',
    'CC BY-NC 4.0', 'CC BY-NC-SA 4.0', 'CC BY-NC-ND 4.0',
    'Own material', 'Written permission from rights holder', 'Unknown',
  ];

  /* ---------- Factories ---------- */

  const now = () => new Date().toISOString();

  function createProject(name) {
    const t = now();
    return {
      id: uid('prj'),
      schemaVersion: SCHEMA_VERSION,
      name: name || 'Untitled project',
      createdAt: t,
      updatedAt: t,

      /** Shared preferences: set in Research, reused by Fact-Check and Editing. */
      preferences: {
        audience: '',
        duration: '',
        language: 'English',
        complexity: 'general',
      },

      /** Shared library of scientific resources, used by every section. */
      resources: [], // Resource[]

      research: {
        focusMode: 'overview', // FOCUS_MODES value
        focusText: '',
        instructions: '',
        script: '', // editable initial script (communicator owns it)
        output: {
          status: 'not-generated', // 'not-generated' | 'generated'
          generatedAt: null,
          background: [], // { id, heading, text, citationIds[] }
          angles: [], // { id, title, description }
          citations: [], // { id, marker, claim, resourceId, location, quote }
          quotations: [], // { id, resourceId, text, location }
        },
      },

      factcheck: {
        source: '', // 'research' | 'pasted' | 'upload'
        sourceName: '',
        originalScript: '',
        refinedScript: '',
        uncertainties: [], // { id, text, note }
        claims: [], // Claim[]
        output: { status: 'not-run', checkedAt: null },
      },

      editing: {
        scriptSource: '', // 'research' | 'factcheck' | 'pasted' | 'upload'
        scriptSourceName: '',
        script: '',
        video: null, // { name, size, type, duration } — metadata only; the file stays on the device
        instructions: '',
        style: '',
        segments: [], // Segment[]
        visualResources: [], // VisualResource[]
        output: { status: 'not-generated', generatedAt: null },
      },
    };
  }

  /** A scientific resource (URL) in the shared library. */
  function createResource({ url, title = '', kind = 'other', origin = 'user', addedIn = 'research', notes = '' }) {
    return { id: uid('res'), url, title, kind, origin, addedIn, notes, addedAt: now() };
  }

  /** A scientific claim found in the script, with its assessment. */
  function createClaim({ statement = '', origin = 'user' } = {}) {
    return {
      id: uid('clm'),
      origin,
      statement,
      status: 'unchecked',
      issueTypes: [], // ISSUE_TYPES values
      explanation: '',
      evidence: [], // Evidence[]
      suggestion: '',
      decision: 'pending', // DECISIONS key
      applied: false, // true when an accepted suggestion was written into the refined script
      createdAt: now(),
    };
  }

  /** Evidence linking a claim to a source passage. */
  function createEvidence({ resourceId = '', url = '', quote = '', location = '' } = {}) {
    return { id: uid('evd'), resourceId, url, quote, location };
  }

  /** One scene / segment of the editing plan. */
  function createSegment({ kind = 'script', excerpt = '', start = null, end = null, origin = 'user' } = {}) {
    return {
      id: uid('seg'),
      origin,
      anchor: { kind, excerpt, start, end }, // kind: 'script' | 'timestamp'
      actionType: '',
      action: '',
      rationale: '',
      instructions: '',
      visualResourceIds: [],
      decision: 'pending',
      createdAt: now(),
    };
  }

  /** A visual resource with its usage-rights information. */
  function createVisualResource({ origin = 'user' } = {}) {
    return {
      id: uid('vis'),
      origin,
      title: '',
      previewUrl: '',
      sourceUrl: '',
      creator: '',
      licence: '',
      attribution: '',
      commercialUse: 'unknown',
      modification: 'unknown',
      restrictions: '',
      createdAt: now(),
    };
  }

  /**
   * Checks what is missing before a visual resource can be reused.
   * Returns [{ level: 'block' | 'warn', text }]. Never assumes public = free to reuse.
   */
  function rightsFlags(v) {
    const flags = [];
    const licence = (v.licence || '').trim();
    if (!licence || /^unknown$/i.test(licence)) {
      flags.push({ level: 'block', text: 'Usage rights not established. Do not use until the licence is confirmed.' });
    }
    if (!v.sourceUrl) flags.push({ level: 'warn', text: 'No original source link recorded.' });
    if (!v.creator) flags.push({ level: 'warn', text: 'Creator or copyright holder not recorded.' });
    if (/\bBY\b/i.test(licence) && !v.attribution) flags.push({ level: 'warn', text: 'This licence requires attribution, but no attribution text is recorded.' });
    if (v.commercialUse === 'unknown') flags.push({ level: 'warn', text: 'Commercial use not established.' });
    if (v.modification === 'unknown') flags.push({ level: 'warn', text: 'Permission to modify not established.' });
    if (/\bNC\b/i.test(licence) && v.commercialUse === 'yes') flags.push({ level: 'warn', text: 'NC licences do not allow commercial use. Check this entry.' });
    if (/\bND\b/i.test(licence) && v.modification === 'yes') flags.push({ level: 'warn', text: 'ND licences do not allow modification. Check this entry.' });
    return flags;
  }

  /* ---------- Migration / validation ---------- */

  function isPlainObject(x) {
    return x && typeof x === 'object' && !Array.isArray(x);
  }

  /** Fill in any fields missing from older or imported projects. */
  function withDefaults(defaults, value) {
    if (!isPlainObject(defaults)) return value === undefined ? defaults : value;
    const out = {};
    const src = isPlainObject(value) ? value : {};
    for (const key of Object.keys(defaults)) {
      const d = defaults[key];
      const v = src[key];
      if (Array.isArray(d)) out[key] = Array.isArray(v) ? v : d;
      else if (isPlainObject(d)) out[key] = withDefaults(d, v);
      else out[key] = v === undefined ? d : v;
    }
    for (const key of Object.keys(src)) if (!(key in out)) out[key] = src[key];
    return out;
  }

  function migrateProject(raw) {
    const base = createProject();
    const p = withDefaults(base, raw);
    if (!raw || !raw.id) p.id = base.id;
    p.schemaVersion = SCHEMA_VERSION;
    p.editing.segments = p.editing.segments.map((s) => withDefaults(createSegment(), s));
    p.editing.visualResources = p.editing.visualResources.map((v) => withDefaults(createVisualResource(), v));
    p.factcheck.claims = p.factcheck.claims.map((c) => withDefaults(createClaim(), c));
    return p;
  }

  function labelOf(list, value) {
    const found = list.find((o) => o.value === value);
    return found ? found.label : value;
  }

  SC.schema = {
    SCHEMA_VERSION, RESOURCE_KINDS, ORIGINS, SECTIONS, FOCUS_MODES, COMPLEXITY, DURATIONS,
    AUDIENCES, LANGUAGES, CLAIM_STATUSES, ISSUE_TYPES, DECISIONS, EDIT_ACTIONS, PERMISSIONS, LICENCES,
    createProject, createResource, createClaim, createEvidence, createSegment, createVisualResource,
    rightsFlags, migrateProject, labelOf,
  };
})(window.SC);
