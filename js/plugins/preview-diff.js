(function (global) {
  'use strict';

  const App = (global.CsvBatchReplacer = global.CsvBatchReplacer || {});
  App.plugins = App.plugins || {};

  function buildSrcdoc(html) {
    return `<!DOCTYPE html><html lang="ja"><head><meta charset="UTF-8"><style>
      body { margin: 14px; font-family: -apple-system, BlinkMacSystemFont, "Yu Gothic UI", sans-serif; font-size: 13px; line-height: 1.65; color: #222; word-break: break-word; }
      img { max-width: 100%; height: auto; }
      table { max-width: 100%; border-collapse: collapse; }
    </style></head><body>${html || ''}</body></html>`;
  }

  function inlineCharDiff(a, b, esc) {
    let prefix = 0;
    const minLen = Math.min(a.length, b.length);
    while (prefix < minLen && a[prefix] === b[prefix]) prefix++;

    let suffix = 0;
    while (suffix < minLen - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) {
      suffix++;
    }

    const aMid = a.slice(prefix, a.length - suffix);
    const bMid = b.slice(prefix, b.length - suffix);

    return {
      delHtml:
        esc(a.slice(0, prefix)) +
        (aMid ? `<span class="diff-inline-del">${esc(aMid)}</span>` : '') +
        esc(a.slice(a.length - suffix)),
      addHtml:
        esc(b.slice(0, prefix)) +
        (bMid ? `<span class="diff-inline-add">${esc(bMid)}</span>` : '') +
        esc(b.slice(b.length - suffix))
    };
  }

  function computeLineDiff(beforeText, afterText) {
    const a = beforeText.split(/\r\n|\n/);
    const b = afterText.split(/\r\n|\n/);

    if (a.length * b.length > 160000) {
      const ops = [];
      const max = Math.max(a.length, b.length);
      for (let i = 0; i < max; i++) {
        if (i < a.length && i < b.length && a[i] === b[i]) {
          ops.push({ type: 'eq', aLn: i + 1, bLn: i + 1, text: a[i] });
        } else {
          if (i < a.length) ops.push({ type: 'del', aLn: i + 1, text: a[i] });
          if (i < b.length) ops.push({ type: 'add', bLn: i + 1, text: b[i] });
        }
      }
      return ops;
    }

    const n = a.length;
    const m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));

    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
        else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }

    const ops = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        ops.push({ type: 'eq', aLn: i + 1, bLn: j + 1, text: a[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: 'del', aLn: i + 1, text: a[i] });
        i++;
      } else {
        ops.push({ type: 'add', bLn: j + 1, text: b[j] });
        j++;
      }
    }
    while (i < n) {
      ops.push({ type: 'del', aLn: i + 1, text: a[i] });
      i++;
    }
    while (j < m) {
      ops.push({ type: 'add', bLn: j + 1, text: b[j] });
      j++;
    }
    return ops;
  }

  App.plugins.PreviewDiffPlugin = {
    name: 'PreviewDiffPlugin',

    init(core) {
      const slot = document.getElementById('slot-preview');
      let mode = 'visual';      // 'visual' | 'diff'
      let visualLayout = 'split'; // 'split' | 'after'
      let viewport = 'pc';      // 'pc' | 'mobile'
      let contextOnly = true;

      slot.innerHTML = `
        <div class="pane-head">
          <div class="row">
            <span class="pane-title">${core.icon('eye', 14)}<span>3. プレビュー / コード差分</span></span>
            <div class="chip-group" id="pv-mode-tabs">
              <button class="chip is-active" data-mode="visual">${core.icon('eye', 12)}<span>見た目プレビュー</span></button>
              <button class="chip" data-mode="diff">${core.icon('code', 12)}<span>コード差分 (Diff)</span></button>
            </div>
          </div>
          <div class="row">
            <button class="btn btn-sm btn-subtle" id="pv-prev-changed" title="ショートカット: [">${core.icon('chevronLeft', 12)}<span>前の変更商品</span></button>
            <button class="btn btn-sm btn-subtle" id="pv-next-changed" title="ショートカット: ]"><span>次の変更商品</span>${core.icon('chevronRight', 12)}</button>
          </div>
        </div>
        <div class="preview-toolbar" id="pv-toolbar"></div>
        <div class="preview-body" id="pv-body"></div>
      `;

      const tabsEl = slot.querySelector('#pv-mode-tabs');
      const toolbarEl = slot.querySelector('#pv-toolbar');
      const bodyEl = slot.querySelector('#pv-body');

      const jumpChanged = (dir) => {
        const s = core.state;
        const changedIds = s.items
          .filter((it) => {
            const ev = s.evalMap.get(it.id);
            return ev && ev.changed;
          })
          .map((it) => it.id);
        if (changedIds.length === 0) return;
        const curIdx = changedIds.indexOf(s.activeItemId);
        let nextIdx = 0;
        if (curIdx === -1) nextIdx = dir > 0 ? 0 : changedIds.length - 1;
        else nextIdx = (curIdx + dir + changedIds.length) % changedIds.length;
        s.activeItemId = changedIds[nextIdx];
        core.emit('active:changed', { fromJump: true });
      };

      core.services.jumpChanged = jumpChanged;

      slot.querySelector('#pv-prev-changed').addEventListener('click', () => jumpChanged(-1));
      slot.querySelector('#pv-next-changed').addEventListener('click', () => jumpChanged(1));

      tabsEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.chip');
        if (!btn) return;
        mode = btn.dataset.mode;
        tabsEl.querySelectorAll('.chip').forEach((c) => c.classList.remove('is-active'));
        btn.classList.add('is-active');
        render();
      });

      const render = () => {
        const s = core.state;
        const esc = core.utils.escapeHtml;
        const item = s.activeItemId ? s.itemsById.get(s.activeItemId) : null;

        if (!item) {
          toolbarEl.innerHTML = '<span class="app-sub">左の一覧から商品を選択するとプレビューが表示されます。</span>';
          bodyEl.innerHTML = '<div class="empty-state">表示対象の商品が選択されていません。</div>';
          return;
        }

        const ev = s.evalMap.get(item.id) || {
          before: item.row[s.targetCol] || '',
          after: item.row[s.targetCol] || '',
          changed: false,
          hitCount: 0,
          beforeBytes: 0,
          afterBytes: 0,
          limit: null,
          overLimit: false,
          unmappable: []
        };

        const limitText = ev.limit ? ` / ${ev.limit.toLocaleString()}B` : '';
        const byteBadgeClass = ev.overLimit ? 'badge-err' : ev.changed ? 'badge-ok' : '';

        toolbarEl.innerHTML = `
          <div class="row">
            <strong style="font-family:var(--font-mono);">${esc(item.id)}</strong>
            <span class="badge ${byteBadgeClass}">${ev.beforeBytes.toLocaleString()}B → ${ev.afterBytes.toLocaleString()}B${limitText}</span>
            ${ev.changed ? `<span class="badge badge-ok">置換 ${ev.hitCount}箇所</span>` : '<span class="badge">変更なし</span>'}
            ${ev.unmappable.length > 0 ? `<span class="badge badge-err">${core.icon('alert', 11)}CP932変換不可: ${esc(ev.unmappable.join(' '))}</span>` : ''}
          </div>
          <div class="row">
            ${
              mode === 'visual'
                ? `
                  <div class="chip-group">
                    <button class="chip ${visualLayout === 'split' ? 'is-active' : ''}" id="pv-layout-split">${core.icon('columns', 12)}<span>前後比較</span></button>
                    <button class="chip ${visualLayout === 'after' ? 'is-active' : ''}" id="pv-layout-after">${core.icon('maximize', 12)}<span>変更後のみ</span></button>
                  </div>
                  <div class="chip-group">
                    <button class="chip ${viewport === 'pc' ? 'is-active' : ''}" id="pv-vp-pc">${core.icon('monitor', 12)}<span>PC幅</span></button>
                    <button class="chip ${viewport === 'mobile' ? 'is-active' : ''}" id="pv-vp-mobile">${core.icon('smartphone', 12)}<span>375px</span></button>
                  </div>
                `
                : `
                  <label style="font-size:11px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
                    <input type="checkbox" id="pv-context-only" ${contextOnly ? 'checked' : ''}> 変更箇所の前後のみ表示
                  </label>
                `
            }
            <button class="btn btn-sm btn-subtle" id="pv-copy-after" title="変更後のテキスト・HTMLをコピー">${core.icon('copy', 12)}<span>変更後をコピー</span></button>
          </div>
        `;

        const copyBtn = toolbarEl.querySelector('#pv-copy-after');
        copyBtn.addEventListener('click', () => {
          navigator.clipboard.writeText(ev.after).then(() => {
            copyBtn.innerHTML = `${core.icon('check', 12)}<span>コピー済</span>`;
            setTimeout(() => {
              copyBtn.innerHTML = `${core.icon('copy', 12)}<span>変更後をコピー</span>`;
            }, 1400);
          });
        });

        if (mode === 'visual') {
          toolbarEl.querySelector('#pv-layout-split').addEventListener('click', () => {
            visualLayout = 'split';
            render();
          });
          toolbarEl.querySelector('#pv-layout-after').addEventListener('click', () => {
            visualLayout = 'after';
            render();
          });
          toolbarEl.querySelector('#pv-vp-pc').addEventListener('click', () => {
            viewport = 'pc';
            render();
          });
          toolbarEl.querySelector('#pv-vp-mobile').addEventListener('click', () => {
            viewport = 'mobile';
            render();
          });

          const frameClass = viewport === 'mobile' ? 'preview-frame is-mobile' : 'preview-frame';
          if (visualLayout === 'split') {
            bodyEl.innerHTML = `
              <div class="visual-grid">
                <div class="visual-col">
                  <div class="visual-col-head"><span>変更前 (Before)</span><span style="font-family:var(--font-mono);">${ev.beforeBytes.toLocaleString()} B</span></div>
                  <div class="iframe-wrap"><iframe class="${frameClass}" sandbox="" id="frame-before"></iframe></div>
                </div>
                <div class="visual-col">
                  <div class="visual-col-head"><span>変更後 (After)</span><span style="font-family:var(--font-mono);">${ev.afterBytes.toLocaleString()} B</span></div>
                  <div class="iframe-wrap"><iframe class="${frameClass}" sandbox="" id="frame-after"></iframe></div>
                </div>
              </div>
            `;
            bodyEl.querySelector('#frame-before').srcdoc = buildSrcdoc(ev.before);
            bodyEl.querySelector('#frame-after').srcdoc = buildSrcdoc(ev.after);
          } else {
            bodyEl.innerHTML = `
              <div class="visual-grid is-single">
                <div class="visual-col">
                  <div class="visual-col-head"><span>変更後プレビュー (After)</span><span style="font-family:var(--font-mono);">${ev.afterBytes.toLocaleString()} B</span></div>
                  <div class="iframe-wrap"><iframe class="${frameClass}" sandbox="" id="frame-after"></iframe></div>
                </div>
              </div>
            `;
            bodyEl.querySelector('#frame-after').srcdoc = buildSrcdoc(ev.after);
          }
        } else {
          toolbarEl.querySelector('#pv-context-only').addEventListener('change', (e) => {
            contextOnly = e.target.checked;
            render();
          });

          const ops = computeLineDiff(ev.before, ev.after);
          const hasAnyChange = ops.some((o) => o.type !== 'eq');

          // Context filter (show +/- 2 lines around changes)
          const visibleFlags = new Array(ops.length).fill(!contextOnly || !hasAnyChange);
          if (contextOnly && hasAnyChange) {
            for (let i = 0; i < ops.length; i++) {
              if (ops[i].type !== 'eq') {
                for (let k = Math.max(0, i - 2); k <= Math.min(ops.length - 1, i + 2); k++) {
                  visibleFlags[k] = true;
                }
              }
            }
          }

          const rowsHtml = [];
          let skipped = 0;
          const flushSkip = () => {
            if (skipped > 0) {
              rowsHtml.push(`<tr class="diff-skip"><td colspan="3">... ${skipped} 行省略 ...</td></tr>`);
              skipped = 0;
            }
          };

          for (let i = 0; i < ops.length; i++) {
            if (!visibleFlags[i]) {
              skipped++;
              continue;
            }
            flushSkip();
            const op = ops[i];
            if (op.type === 'eq') {
              rowsHtml.push(
                `<tr><td class="diff-ln">${op.aLn}</td><td class="diff-sign"></td><td>${esc(op.text)}</td></tr>`
              );
            } else if (op.type === 'del' && i + 1 < ops.length && ops[i + 1].type === 'add') {
              const nextOp = ops[i + 1];
              const hl = inlineCharDiff(op.text, nextOp.text, esc);
              rowsHtml.push(
                `<tr class="diff-del"><td class="diff-ln">${op.aLn}</td><td class="diff-sign">-</td><td>${hl.delHtml}</td></tr>`
              );
              rowsHtml.push(
                `<tr class="diff-add"><td class="diff-ln">${nextOp.bLn}</td><td class="diff-sign">+</td><td>${hl.addHtml}</td></tr>`
              );
              i++;
            } else if (op.type === 'del') {
              rowsHtml.push(
                `<tr class="diff-del"><td class="diff-ln">${op.aLn}</td><td class="diff-sign">-</td><td>${esc(op.text)}</td></tr>`
              );
            } else {
              rowsHtml.push(
                `<tr class="diff-add"><td class="diff-ln">${op.bLn}</td><td class="diff-sign">+</td><td>${esc(op.text)}</td></tr>`
              );
            }
          }
          flushSkip();

          bodyEl.innerHTML =
            rowsHtml.length > 0
              ? `<table class="diff-table">${rowsHtml.join('')}</table>`
              : '<div class="empty-state">差分はありません。</div>';
        }
      };

      core.on('app:ready', render);
      core.on('eval:completed', render);
      core.on('active:changed', render);
    }
  };
})(window);
