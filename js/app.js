/* App shell: hash routing between Projects and the three tools. */
(function (SC) {
  'use strict';
  const view = document.getElementById('view');
  const bar = document.getElementById('project-bar');

  function route() {
    const r = location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
    return SC.views[r] ? r : 'projects';
  }

  function render() {
    SC.ui.disposeView();
    const r = route();
    document.querySelectorAll('[data-route]').forEach((a) => {
      const active = a.dataset.route === r;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    SC.ui.renderProjectBar(bar, r);
    SC.views[r].render(view);
    document.title = `${SC.views[r].title} · sci comm brand`;
  }

  window.addEventListener('hashchange', () => {
    render();
    window.scrollTo(0, 0);
    view.focus({ preventScroll: true });
  });

  // Switching, creating or deleting projects redraws the current page with the new project.
  let pending = false;
  SC.store.on('projects', () => {
    if (pending) return;
    pending = true;
    queueMicrotask(() => { pending = false; render(); });
  });

  SC.app = { render, route };
  render();
})(window.SC);
