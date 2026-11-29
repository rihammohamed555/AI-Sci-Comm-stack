/*
 * Integration layer for future AI features.
 *
 * Nothing here calls an AI model or an external API yet. Each section builds a
 * structured request from the project (shown to the user as a preview), and the
 * matching `run*` function reports that the feature is not connected.
 *
 * To connect a feature later:
 *   1. implement the run* function (e.g. POST the request to a backend),
 *   2. validate the response and write it into the fields documented in schema.js
 *      (resources with origin 'ai', research.output, factcheck.claims, editing.segments,
 *      editing.visualResources),
 *   3. flip the matching flag in `connected`.
 */
(function (SC) {
  'use strict';

  const connected = {
    researchDraft: false,
    resourceDiscovery: false,
    factCheck: false,
    editingPlan: false,
    visualSearch: false,
  };

  class NotConnectedError extends Error {
    constructor(feature) {
      super(`${feature} is not connected yet. This is a planned AI feature.`);
      this.name = 'NotConnectedError';
    }
  }

  const resourceRef = (r) => ({ id: r.id, url: r.url, title: r.title, kind: r.kind, origin: r.origin });

  function buildResearchRequest(p) {
    return {
      task: 'research-and-initial-script',
      projectId: p.id,
      focus: { mode: p.research.focusMode, details: p.research.focusText },
      preferences: { ...p.preferences },
      instructions: p.research.instructions,
      resources: p.resources.filter((r) => r.origin === 'user').map(resourceRef),
      options: { discoverAdditionalResources: true, includeQuotations: true, inlineCitations: true },
      expectedOutput: ['script', 'background', 'angles', 'citations', 'quotations', 'discoveredResources'],
    };
  }

  function buildFactcheckRequest(p) {
    return {
      task: 'fact-check-script',
      projectId: p.id,
      script: p.factcheck.originalScript,
      scriptSource: p.factcheck.source,
      uncertainties: p.factcheck.uncertainties.map(({ text, note }) => ({ text, note })),
      preferences: { ...p.preferences },
      resources: p.resources.map(resourceRef),
      expectedOutput: ['claims[statement, status, issueTypes, explanation, evidence[url, quote, location], suggestion]'],
    };
  }

  function buildEditingRequest(p, video) {
    return {
      task: 'editing-plan',
      projectId: p.id,
      script: p.editing.script,
      video: p.editing.video ? { ...p.editing.video, fileAttached: !!video } : null,
      instructions: p.editing.instructions,
      style: p.editing.style,
      preferences: { ...p.preferences },
      expectedOutput: ['segments[anchor, actionType, action, rationale, instructions, visualResources]'],
      visualResourceRules: { openlyLicensedOnly: true, requireLicenceMetadata: true, flagUnknownRights: true },
    };
  }

  async function notConnected(feature) {
    throw new NotConnectedError(feature);
  }

  SC.services = {
    connected,
    NotConnectedError,
    buildResearchRequest,
    buildFactcheckRequest,
    buildEditingRequest,
    runResearchDraft: () => notConnected('AI research and script drafting'),
    runResourceDiscovery: () => notConnected('AI resource discovery'),
    runFactCheck: () => notConnected('AI fact-checking'),
    runEditingPlan: () => notConnected('AI editing plan generation'),
    runVisualSearch: () => notConnected('Licensed visual resource search'),
  };
})(window.SC);
