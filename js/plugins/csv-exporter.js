(function (global) {
  'use strict';

  const App = (global.CsvBatchReplacer = global.CsvBatchReplacer || {});
  App.plugins = App.plugins || {};

  App.plugins.CsvExporterPlugin = {
    name: 'CsvExporterPlugin',

    init(core) {
      const headerSlot = document.getElementById('slot-header-actions');
      const modalRoot = document.getElementById('slot-modals');

      const btnOpen = document.createElement('button');
      btnOpen.className = 'btn btn-primary';
      btnOpen.id = 'btn-open-export';
      btnOpen.innerHTML = `${core.icon('download', 14)}<span>CSV出力</span>`;
      btnOpen.title = 'ショートカット: Ctrl+E';
      btnOpen.disabled = true;
      headerSlot.appendChild(btnOpen);

      const modal = document.createElement('div');
      modal.className = 'modal-backdrop';
      modal.hidden = true;
      modal.innerHTML = `
        <div class="modal-box">
          <div class="modal-head">
            <span class="row">${core.icon('download', 15)}<span>CSV出力（Shift-JIS / CRLF）</span></span>
            <button class="btn btn-sm btn-subtle" id="exp-close">${core.icon('x', 13)}<span>閉じる</span></button>
          </div>
          <div class="modal-body">
            <div>
              <div style="font-weight:700;margin-bottom:4px;">出力する行</div>
              <label style="display:block;margin-bottom:3px;"><input type="radio" name="exp-rows" value="sel-changed" checked> 選択中かつ変更ありの行のみ（推奨）</label>
              <label style="display:block;margin-bottom:3px;"><input type="radio" name="exp-rows" value="sel-all"> 選択中の行すべて</label>
              <label style="display:block;"><input type="radio" name="exp-rows" value="all-changed"> 変更ありの行すべて（選択状態に関わらず）</label>
            </div>
            <div>
              <div style="font-weight:700;margin-bottom:4px;">出力する列</div>
              <label style="display:block;margin-bottom:3px;"><input type="radio" name="exp-cols" value="minimal" checked> 最小列のみ（管理番号＋対象列・推奨）</label>
              <label style="display:block;"><input type="radio" name="exp-cols" value="all"> 読み込んだ全列（親商品行のみ）</label>
            </div>
            <div class="row">
              <label for="exp-filename" style="font-weight:700;">ファイル名:</label>
              <input type="text" class="input" id="exp-filename" value="export.csv" style="flex:1;font-family:var(--font-mono);">
            </div>
            <div id="exp-summary"></div>
            <div id="exp-warnings"></div>
          </div>
          <div class="modal-foot">
            <button class="btn btn-subtle" id="exp-cancel">キャンセル</button>
            <button class="btn btn-primary" id="exp-download">${core.icon('download', 14)}<span>Shift-JIS CSVをダウンロード</span></button>
          </div>
        </div>
      `;
      modalRoot.appendChild(modal);

      const getTargetItems = () => {
        const s = core.state;
        const mode = modal.querySelector('input[name="exp-rows"]:checked').value;
        return s.items.filter((item) => {
          const ev = s.evalMap.get(item.id);
          const isSel = s.selectedIds.has(item.id);
          const isChg = Boolean(ev && ev.changed);
          if (mode === 'sel-changed') return isSel && isChg;
          if (mode === 'sel-all') return isSel;
          return isChg;
        });
      };

      const getTargetCols = () => {
        const s = core.state;
        const mode = modal.querySelector('input[name="exp-cols"]:checked').value;
        if (mode === 'minimal') {
          const cols = [s.cols.key];
          if (s.targetCol && s.targetCol !== s.cols.key) cols.push(s.targetCol);
          return cols;
        }
        return s.headers.slice();
      };

      const updateModalSummary = () => {
        const esc = core.utils.escapeHtml;
        const items = getTargetItems();
        const cols = getTargetCols();
        const overItems = [];
        const unmapItems = [];

        for (const item of items) {
          const ev = core.state.evalMap.get(item.id);
          if (!ev) continue;
          if (ev.overLimit) overItems.push(item.id);
          if (ev.unmappable.length > 0) unmapItems.push(`${item.id}(${ev.unmappable.join('')})`);
        }

        modal.querySelector('#exp-summary').innerHTML = `
          <div style="padding:8px 10px;border:1px solid var(--border);background:var(--surface-alt);">
            <div>出力行数: <strong>${items.length.toLocaleString()}</strong> 行（親商品行のみ／SKU行は除外）</div>
            <div style="margin-top:4px;font-size:11px;color:var(--muted);">出力列 (${cols.length}): ${esc(cols.join(', '))}</div>
          </div>
        `;

        const warns = [];
        if (overItems.length > 0) {
          warns.push(
            `<div class="alert-box">${core.icon('alert', 15)}<div>バイト上限超過が <strong>${overItems.length}</strong> 件あります: ${esc(overItems.slice(0, 10).join(', '))}${overItems.length > 10 ? ' ...' : ''}</div></div>`
          );
        }
        if (unmapItems.length > 0) {
          warns.push(
            `<div class="alert-box is-warn">${core.icon('alert', 15)}<div>Shift-JIS変換不可文字を含む商品が <strong>${unmapItems.length}</strong> 件あります（出力時に ? へ変換されます）: ${esc(unmapItems.slice(0, 10).join(', '))}${unmapItems.length > 10 ? ' ...' : ''}</div></div>`
          );
        }
        modal.querySelector('#exp-warnings').innerHTML = warns.join('');
        modal.querySelector('#exp-download').disabled = items.length === 0;
      };

      const openModal = () => {
        if (core.state.items.length === 0) return;
        updateModalSummary();
        modal.hidden = false;
      };

      core.services.openExportModal = openModal;

      btnOpen.addEventListener('click', openModal);
      modal.querySelector('#exp-close').addEventListener('click', () => (modal.hidden = true));
      modal.querySelector('#exp-cancel').addEventListener('click', () => (modal.hidden = true));
      modal.addEventListener('change', (e) => {
        if (e.target.name === 'exp-rows' || e.target.name === 'exp-cols') updateModalSummary();
      });

      modal.querySelector('#exp-download').addEventListener('click', () => {
        const s = core.state;
        const items = getTargetItems();
        const cols = getTargetCols();
        if (items.length === 0) return;

        const rowArrays = items.map((item) => {
          const ev = s.evalMap.get(item.id);
          return cols.map((col) => {
            if (col === s.targetCol && ev) return ev.after;
            return item.row[col] !== undefined ? item.row[col] : '';
          });
        });

        const csvStr = core.csv.stringify(cols, rowArrays);
        const sjisBytes = core.cp932.encode(csvStr);
        const blob = new Blob([sjisBytes], { type: 'text/csv;charset=shift_jis' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        const fname = (modal.querySelector('#exp-filename').value || 'export.csv').trim();
        a.href = url;
        a.download = fname.endsWith('.csv') ? fname : fname + '.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        modal.hidden = true;
      });

      const syncButtonState = () => {
        btnOpen.disabled = core.state.items.length === 0;
      };

      core.on('app:ready', syncButtonState);
      core.on('data:loaded', syncButtonState);
    }
  };
})(window);
