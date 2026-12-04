(function (global) {
  'use strict';

  const App = (global.CsvBatchReplacer = global.CsvBatchReplacer || {});
  App.plugins = App.plugins || {};

  const PAGE_SIZE = 100;

  App.plugins.ItemSelectorPlugin = {
    name: 'ItemSelectorPlugin',

    init(core) {
      const slot = document.getElementById('slot-selector');
      const modalRoot = document.getElementById('slot-modals');

      slot.innerHTML = `
        <div class="pane-head">
          <span class="pane-title">${core.icon('listChecks', 14)}<span>1. 対象商品を選択</span></span>
          <button class="btn btn-sm" id="btn-id-modal">${core.icon('clipboardList', 13)}<span>ID一括指定</span></button>
        </div>
        <div class="selector-controls">
          <div class="row">
            <div class="search-box">
              ${core.icon('search', 14)}
              <input type="text" class="input" id="sel-search" placeholder="管理番号・商品名・本文を検索 (Ctrl+K)">
              <button class="search-clear" id="sel-search-clear" title="検索をクリア" hidden>${core.icon('x', 12)}</button>
            </div>
            <select class="select" id="sel-warehouse" title="倉庫指定フィルタ">
              <option value="all">倉庫:すべて</option>
              <option value="0">販売中 (0)</option>
              <option value="1">倉庫 (1)</option>
            </select>
          </div>
          <div class="chip-group" id="sel-status-chips">
            <button class="chip is-active" data-status="all">すべて</button>
            <button class="chip" data-status="selected">選択中</button>
            <button class="chip" data-status="changed">ヒットあり</button>
            <button class="chip" data-status="unchanged">ヒットなし</button>
            <button class="chip" data-status="error">超過/エラー</button>
          </div>
          <div class="row">
            <button class="btn btn-sm btn-subtle" id="btn-sel-filtered">絞込結果を全選択</button>
            <button class="btn btn-sm btn-subtle" id="btn-sel-changed">ヒット分を選択</button>
            <button class="btn btn-sm btn-subtle" id="btn-sel-clear">選択解除</button>
          </div>
        </div>
        <div class="item-list" id="sel-list"></div>
        <div class="pager" id="sel-pager"></div>
      `;

      const modal = document.createElement('div');
      modal.className = 'modal-backdrop';
      modal.hidden = true;
      modal.innerHTML = `
        <div class="modal-box">
          <div class="modal-head">
            <span class="row">${core.icon('clipboardList', 15)}<span>商品管理番号 / 商品番号 で一括選択</span></span>
            <button class="btn btn-sm btn-subtle" id="id-modal-close">${core.icon('x', 13)}<span>閉じる</span></button>
          </div>
          <div class="modal-body">
            <div class="row">
              <label><input type="radio" name="id-col-mode" value="both" checked> 両方で照合</label>
              <label><input type="radio" name="id-col-mode" value="key"> 管理番号のみ</label>
              <label><input type="radio" name="id-col-mode" value="itemNum"> 商品番号のみ</label>
            </div>
            <div class="row">
              <label><input type="radio" name="id-apply-mode" value="replace" checked> 選択を置き換え</label>
              <label><input type="radio" name="id-apply-mode" value="add"> 現在の選択に追加</label>
            </div>
            <textarea class="textarea" id="id-modal-input" rows="8" placeholder="改行・カンマ・タブ区切りで番号を貼り付けてください&#10;item-001&#10;item-002"></textarea>
            <div id="id-modal-result"></div>
          </div>
          <div class="modal-foot">
            <button class="btn btn-subtle" id="id-modal-copy-unmatched" hidden>${core.icon('copy', 13)}<span>未一致IDをコピー</span></button>
            <button class="btn btn-primary" id="id-modal-apply">${core.icon('check', 14)}<span>照合して選択</span></button>
          </div>
        </div>
      `;
      modalRoot.appendChild(modal);

      const searchEl = slot.querySelector('#sel-search');
      const searchClearEl = slot.querySelector('#sel-search-clear');
      const whEl = slot.querySelector('#sel-warehouse');
      const chipsEl = slot.querySelector('#sel-status-chips');
      const listEl = slot.querySelector('#sel-list');
      const pagerEl = slot.querySelector('#sel-pager');

      let filteredItems = [];
      let lastUnmatched = [];
      let lastCheckedIndex = -1;

      const computeFiltered = () => {
        const s = core.state;
        const q = s.filters.query.trim().toLowerCase();
        const st = s.filters.status;
        const wh = s.filters.warehouse;

        filteredItems = s.items.filter((item) => {
          const ev = s.evalMap.get(item.id);
          if (wh !== 'all' && item.warehouse !== wh) return false;
          if (st === 'selected' && !s.selectedIds.has(item.id)) return false;
          if (st === 'changed' && (!ev || !ev.changed)) return false;
          if (st === 'unchanged' && ev && ev.changed) return false;
          if (st === 'error' && (!ev || (!ev.overLimit && ev.unmappable.length === 0))) return false;

          if (q) {
            const targetVal = ev ? ev.before : (item.row[s.targetCol] || '');
            const hay = `${item.id}\n${item.itemNum}\n${item.name}\n${targetVal}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        core.services.getFilteredItems = () => filteredItems;
      };

      const ensureActivePageVisible = () => {
        const s = core.state;
        if (!s.activeItemId) return;
        const idx = filteredItems.findIndex((it) => it.id === s.activeItemId);
        if (idx !== -1) {
          s.page = Math.floor(idx / PAGE_SIZE) + 1;
        }
      };

      const render = (scrollToActive) => {
        const s = core.state;
        const esc = core.utils.escapeHtml;
        computeFiltered();
        if (scrollToActive) ensureActivePageVisible();

        whEl.disabled = !s.cols.warehouse;
        searchClearEl.hidden = !searchEl.value;

        if (s.items.length === 0) {
          listEl.innerHTML = '<div class="empty-state">CSVを読み込むと商品一覧が表示されます。</div>';
          pagerEl.innerHTML = '<span>0 件</span>';
          return;
        }

        const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
        if (s.page > totalPages) s.page = totalPages;
        const start = (s.page - 1) * PAGE_SIZE;
        const slice = filteredItems.slice(start, start + PAGE_SIZE);

        if (slice.length === 0) {
          listEl.innerHTML = '<div class="empty-state">条件に一致する商品がありません。</div>';
        } else {
          listEl.innerHTML = slice
            .map((item, localIdx) => {
              const globalIdx = start + localIdx;
              const ev = s.evalMap.get(item.id);
              const checked = s.selectedIds.has(item.id) ? 'checked' : '';
              const active = s.activeItemId === item.id ? 'is-active' : '';
              const badges = [];
              if (ev && ev.changed) badges.push(`<span class="badge badge-ok">置換:${ev.hitCount}</span>`);
              if (ev && ev.overLimit) badges.push('<span class="badge badge-err">超過</span>');
              if (ev && ev.unmappable.length > 0) badges.push('<span class="badge badge-err">変換不可</span>');
              if (item.warehouse === '1') badges.push('<span class="badge badge-warn">倉庫</span>');
              if (item.skuCount > 0) badges.push(`<span class="badge">SKU:${item.skuCount}</span>`);

              return `
                <div class="item-row ${active}" data-id="${esc(item.id)}" data-idx="${globalIdx}">
                  <input type="checkbox" class="item-cb" data-id="${esc(item.id)}" data-idx="${globalIdx}" ${checked}>
                  <div>
                    <div class="item-meta">
                      <span class="item-id">${esc(item.id)}</span>
                      ${item.itemNum && item.itemNum !== item.id ? `<span class="item-subid">(${esc(item.itemNum)})</span>` : ''}
                      ${badges.join('')}
                    </div>
                    <div class="item-name" title="${esc(item.name)}">${esc(item.name || '(商品名なし)')}</div>
                  </div>
                </div>
              `;
            })
            .join('');
        }

        pagerEl.innerHTML = `
          <span>表示 ${filteredItems.length.toLocaleString()} 件（${s.page} / ${totalPages}）</span>
          <div class="row">
            <button class="btn btn-sm btn-subtle" id="pg-prev" ${s.page <= 1 ? 'disabled' : ''}>${core.icon('chevronLeft', 12)}<span>前へ</span></button>
            <button class="btn btn-sm btn-subtle" id="pg-next" ${s.page >= totalPages ? 'disabled' : ''}><span>次へ</span>${core.icon('chevronRight', 12)}</button>
          </div>
        `;

        if (scrollToActive && s.activeItemId) {
          const activeEl = listEl.querySelector('.item-row.is-active');
          if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
        }
      };

      const applySearch = core.utils.debounce(() => {
        core.state.filters.query = searchEl.value;
        core.state.page = 1;
        lastCheckedIndex = -1;
        render();
      }, 180);

      searchEl.addEventListener('input', () => {
        searchClearEl.hidden = !searchEl.value;
        applySearch();
      });

      searchClearEl.addEventListener('click', () => {
        searchEl.value = '';
        core.state.filters.query = '';
        core.state.page = 1;
        render();
        searchEl.focus();
      });

      whEl.addEventListener('change', () => {
        core.state.filters.warehouse = whEl.value;
        core.state.page = 1;
        lastCheckedIndex = -1;
        render();
      });

      chipsEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.chip');
        if (!btn) return;
        chipsEl.querySelectorAll('.chip').forEach((c) => c.classList.remove('is-active'));
        btn.classList.add('is-active');
        core.state.filters.status = btn.dataset.status;
        core.state.page = 1;
        lastCheckedIndex = -1;
        render();
      });

      slot.querySelector('#btn-sel-filtered').addEventListener('click', () => {
        for (const item of filteredItems) core.state.selectedIds.add(item.id);
        core.emit('selection:changed');
        render();
      });

      slot.querySelector('#btn-sel-changed').addEventListener('click', () => {
        for (const item of core.state.items) {
          const ev = core.state.evalMap.get(item.id);
          if (ev && ev.changed) core.state.selectedIds.add(item.id);
        }
        core.emit('selection:changed');
        render();
      });

      slot.querySelector('#btn-sel-clear').addEventListener('click', () => {
        core.state.selectedIds.clear();
        core.emit('selection:changed');
        render();
      });

      // Click & Shift+Click range selection
      listEl.addEventListener('click', (e) => {
        const cb = e.target.closest('.item-cb');
        if (cb) {
          const id = cb.dataset.id;
          const idx = Number(cb.dataset.idx);
          const willCheck = cb.checked;

          if (e.shiftKey && lastCheckedIndex !== -1 && lastCheckedIndex !== idx) {
            const from = Math.min(lastCheckedIndex, idx);
            const to = Math.max(lastCheckedIndex, idx);
            for (let i = from; i <= to; i++) {
              const target = filteredItems[i];
              if (!target) continue;
              if (willCheck) core.state.selectedIds.add(target.id);
              else core.state.selectedIds.delete(target.id);
            }
            core.emit('selection:changed');
            render();
          } else {
            if (willCheck) core.state.selectedIds.add(id);
            else core.state.selectedIds.delete(id);
            core.emit('selection:changed');
          }
          lastCheckedIndex = idx;
          return;
        }

        const row = e.target.closest('.item-row');
        if (row) {
          core.state.activeItemId = row.dataset.id;
          listEl.querySelectorAll('.item-row.is-active').forEach((el) => el.classList.remove('is-active'));
          row.classList.add('is-active');
          core.emit('active:changed');
        }
      });

      pagerEl.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if (btn.id === 'pg-prev' && core.state.page > 1) {
          core.state.page--;
          render();
          listEl.scrollTop = 0;
        } else if (btn.id === 'pg-next') {
          core.state.page++;
          render();
          listEl.scrollTop = 0;
        }
      });

      // Keyboard navigation services
      core.services.focusSearch = () => {
        searchEl.focus();
        searchEl.select();
      };

      core.services.moveActiveItem = (delta) => {
        if (filteredItems.length === 0) return;
        const curIdx = filteredItems.findIndex((it) => it.id === core.state.activeItemId);
        let nextIdx = 0;
        if (curIdx === -1) nextIdx = delta > 0 ? 0 : filteredItems.length - 1;
        else nextIdx = Math.max(0, Math.min(filteredItems.length - 1, curIdx + delta));
        core.state.activeItemId = filteredItems[nextIdx].id;
        render(true);
        core.emit('active:changed');
      };

      core.services.toggleActiveSelection = () => {
        const id = core.state.activeItemId;
        if (!id) return;
        if (core.state.selectedIds.has(id)) core.state.selectedIds.delete(id);
        else core.state.selectedIds.add(id);
        core.emit('selection:changed');
        render();
      };

      // ID Bulk Modal
      const resultEl = modal.querySelector('#id-modal-result');
      const copyBtn = modal.querySelector('#id-modal-copy-unmatched');

      slot.querySelector('#btn-id-modal').addEventListener('click', () => {
        resultEl.innerHTML = '';
        copyBtn.hidden = true;
        modal.hidden = false;
        modal.querySelector('#id-modal-input').focus();
      });
      modal.querySelector('#id-modal-close').addEventListener('click', () => {
        modal.hidden = true;
      });

      modal.querySelector('#id-modal-apply').addEventListener('click', () => {
        const raw = modal.querySelector('#id-modal-input').value;
        const tokens = Array.from(
          new Set(
            raw
              .split(/[\r\n,\t\s]+/)
              .map((t) => t.trim())
              .filter(Boolean)
          )
        );
        const colMode = modal.querySelector('input[name="id-col-mode"]:checked').value;
        const applyMode = modal.querySelector('input[name="id-apply-mode"]:checked').value;

        const byKey = new Map();
        const byItemNum = new Map();
        for (const item of core.state.items) {
          byKey.set(item.id.toLowerCase(), item.id);
          if (item.itemNum) {
            const k = item.itemNum.toLowerCase();
            if (!byItemNum.has(k)) byItemNum.set(k, []);
            byItemNum.get(k).push(item.id);
          }
        }

        if (applyMode === 'replace') core.state.selectedIds.clear();

        let matched = 0;
        lastUnmatched = [];
        let firstMatchedId = null;

        for (const tk of tokens) {
          const low = tk.toLowerCase();
          let hit = false;
          if ((colMode === 'both' || colMode === 'key') && byKey.has(low)) {
            const id = byKey.get(low);
            core.state.selectedIds.add(id);
            if (!firstMatchedId) firstMatchedId = id;
            hit = true;
          }
          if (!hit && (colMode === 'both' || colMode === 'itemNum') && byItemNum.has(low)) {
            for (const id of byItemNum.get(low)) {
              core.state.selectedIds.add(id);
              if (!firstMatchedId) firstMatchedId = id;
            }
            hit = true;
          }
          if (hit) matched++;
          else lastUnmatched.push(tk);
        }

        if (firstMatchedId) {
          core.state.activeItemId = firstMatchedId;
          core.emit('active:changed', { fromJump: true });
        }
        core.emit('selection:changed');
        render(true);

        resultEl.innerHTML = `
          <div style="padding:8px 10px;border:1px solid var(--border);background:var(--surface-alt);">
            一致: <strong>${matched}</strong> 件 ／ 未一致: <strong>${lastUnmatched.length}</strong> 件
            ${lastUnmatched.length ? `<div style="margin-top:4px;font-family:var(--font-mono);font-size:11px;color:var(--err-ink);">${core.utils.escapeHtml(lastUnmatched.slice(0, 30).join(', '))}${lastUnmatched.length > 30 ? ' ...' : ''}</div>` : ''}
          </div>
        `;
        copyBtn.hidden = lastUnmatched.length === 0;
      });

      copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(lastUnmatched.join('\n')).then(() => {
          copyBtn.innerHTML = `${core.icon('check', 13)}<span>コピーしました</span>`;
          setTimeout(() => {
            copyBtn.innerHTML = `${core.icon('copy', 13)}<span>未一致IDをコピー</span>`;
          }, 1500);
        });
      });

      core.on('app:ready', () => render(false));
      core.on('eval:completed', () => render(false));
      core.on('active:changed', (payload) => {
        if (payload && payload.fromJump) render(true);
      });
    }
  };
})(window);
