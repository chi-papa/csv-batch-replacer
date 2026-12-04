(function (global) {
  'use strict';

  const App = global.CsvBatchReplacer;
  const core = new App.Core();

  /* =========================
   * Desktop Splitters
   * ========================= */
  function initSplitters() {
    const root = document.documentElement;
    const spV = document.getElementById('splitter-v');
    const spH = document.getElementById('splitter-h');
    const ws = document.getElementById('workspace');
    const stack = document.getElementById('right-stack');
    const topPane = document.getElementById('slot-replace');

    const savedW = localStorage.getItem('cbr_left_w');
    const savedH = localStorage.getItem('cbr_top_h');
    if (savedW) root.style.setProperty('--left-width', savedW + 'px');
    if (savedH) root.style.setProperty('--top-height', savedH + 'px');

    spV.addEventListener('dblclick', () => {
      root.style.setProperty('--left-width', '390px');
      localStorage.removeItem('cbr_left_w');
    });
    spH.addEventListener('dblclick', () => {
      root.style.setProperty('--top-height', '240px');
      localStorage.removeItem('cbr_top_h');
    });

    spV.addEventListener('mousedown', (e) => {
      e.preventDefault();
      document.body.classList.add('is-resizing');
      spV.classList.add('is-active');
      const wsRect = ws.getBoundingClientRect();

      const onMove = (ev) => {
        const w = Math.max(280, Math.min(wsRect.width * 0.6, ev.clientX - wsRect.left));
        root.style.setProperty('--left-width', Math.round(w) + 'px');
        localStorage.setItem('cbr_left_w', String(Math.round(w)));
      };
      const onUp = () => {
        document.body.classList.remove('is-resizing');
        spV.classList.remove('is-active');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    spH.addEventListener('mousedown', (e) => {
      if (topPane.classList.contains('is-collapsed')) return;
      e.preventDefault();
      document.body.classList.add('is-resizing');
      spH.classList.add('is-active');
      const stackRect = stack.getBoundingClientRect();

      const onMove = (ev) => {
        const h = Math.max(110, Math.min(stackRect.height - 160, ev.clientY - stackRect.top));
        root.style.setProperty('--top-height', Math.round(h) + 'px');
        localStorage.setItem('cbr_top_h', String(Math.round(h)));
      };
      const onUp = () => {
        document.body.classList.remove('is-resizing');
        spH.classList.remove('is-active');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  /* =========================
   * Desktop Keyboard Shortcuts
   * ========================= */
  function initShortcuts(coreInstance) {
    window.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'k') {
        if (coreInstance.utils.hasOpenModal()) return;
        e.preventDefault();
        coreInstance.services.focusSearch && coreInstance.services.focusSearch();
        return;
      }

      if (mod && e.key.toLowerCase() === 'e') {
        if (coreInstance.utils.hasOpenModal()) return;
        e.preventDefault();
        coreInstance.services.openExportModal && coreInstance.services.openExportModal();
        return;
      }

      if (coreInstance.utils.hasOpenModal() || coreInstance.utils.isTypingTarget(document.activeElement)) {
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        coreInstance.services.moveActiveItem && coreInstance.services.moveActiveItem(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        coreInstance.services.moveActiveItem && coreInstance.services.moveActiveItem(-1);
      } else if (e.key === ' ') {
        e.preventDefault();
        coreInstance.services.toggleActiveSelection && coreInstance.services.toggleActiveSelection();
      } else if (e.key === '[') {
        e.preventDefault();
        coreInstance.services.jumpChanged && coreInstance.services.jumpChanged(-1);
      } else if (e.key === ']') {
        e.preventDefault();
        coreInstance.services.jumpChanged && coreInstance.services.jumpChanged(1);
      }
    });
  }

  core
    .register(App.plugins.ByteCheckerPlugin)
    .register(App.plugins.CsvLoaderPlugin)
    .register(App.plugins.ItemSelectorPlugin)
    .register(App.plugins.ReplaceEnginePlugin)
    .register(App.plugins.PreviewDiffPlugin)
    .register(App.plugins.CsvExporterPlugin)
    .start();

  initSplitters();
  initShortcuts(core);

  App.instance = core;
})(window);
