(function (global) {
  'use strict';

  const App = (global.CsvBatchReplacer = global.CsvBatchReplacer || {});
  App.plugins = App.plugins || {};

  const PREFERRED_TARGET_COLS = [
    'PC用商品説明文',
    'スマートフォン用商品説明文',
    'PC用販売説明文',
    '商品名',
    'PC用キャッチコピー'
  ];

  // 動作確認用の架空サンプルCSV
  const SAMPLE_CSV = [
    '商品管理番号（商品URL）,商品番号,商品名,倉庫指定,PC用商品説明文,スマートフォン用商品説明文,SKU管理番号,通常購入販売価格',
    'item-001,code-a01,"真空断熱ステンレスタンブラー 450ml <br>保温・保冷対応 シンプルデザイン",0,"<div style=""border:1px solid #d5d0c5;padding:14px;""><h3 style=""margin:0 0 8px;"">真空断熱ステンレスタンブラー 450ml</h3><p style=""margin:0 0 6px;"">【旧案内】送料は別途お見積りとなります。</p><p style=""margin:0;"">納期：通常3～5営業日以内に発送</p></div>","真空断熱ステンレスタンブラー 450ml<br>【旧案内】送料は別途お見積りとなります。<br>納期：通常3～5営業日以内に発送",,',
    'item-001,,,,,,sku-001-bk,2480',
    'item-002,code-a02,"コットンキャンバス ワークエプロン <BR>撥水加工 ポケット付き フリーサイズ",0,"<div style=""border:1px solid #d5d0c5;padding:14px;""><h3 style=""margin:0 0 8px;"">コットンキャンバス ワークエプロン</h3><p style=""margin:0 0 6px;"">【旧案内】送料は別途お見積りとなります。</p><p style=""margin:0;"">キッチン・DIY・ガーデニング兼用</p></div>","コットンキャンバス ワークエプロン<br>【旧案内】送料は別途お見積りとなります。",,',
    'item-002,,,,,,sku-002-nv,3200',
    'item-003,code-b01,"天然木カッティングボード Mサイズ",1,"<p>天然木カッティングボード Mサイズの商品説明です。</p><p>現在は倉庫保管中です。</p>","天然木カッティングボード Mサイズの商品説明です。",,',
    'item-003,,,,,,sku-003-wd,1980',
    'item-004,code-c01,"折りたたみ収納コンテナ 50L <BR>(カラー選択可・スタッキング対応)",0,"<table border=""1"" cellpadding=""8"" style=""border-collapse:collapse;width:100%;""><tr><th style=""background:#f4f2ec;text-align:left;"">容量</th><td>50L（耐荷重20kg）</td></tr><tr><th style=""background:#f4f2ec;text-align:left;"">配送</th><td>【旧案内】送料は別途お見積りとなります。</td></tr></table>","折りたたみ収納コンテナ 50L<br>【旧案内】送料は別途お見積りとなります。",,',
    'item-004,,,,,,sku-004-gy,4500',
    'item-004,,,,,,sku-004-iv,4500'
  ].join('\r\n') + '\r\n';

  App.plugins.CsvLoaderPlugin = {
    name: 'CsvLoaderPlugin',

    init(core) {
      const headerSlot = document.getElementById('slot-header-actions');
      const fileBar = document.getElementById('slot-file-bar');
      const overlay = document.getElementById('drop-overlay');

      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = '.csv,text/csv';
      fileInput.multiple = true;
      fileInput.hidden = true;

      const btnAdd = document.createElement('button');
      btnAdd.className = 'btn btn-primary';
      btnAdd.innerHTML = `${core.icon('upload', 14)}<span>CSVを追加</span>`;
      btnAdd.title = '複数のCSVファイルを選択して統合できます';
      btnAdd.addEventListener('click', () => fileInput.click());

      const btnSample = document.createElement('button');
      btnSample.className = 'btn';
      btnSample.innerHTML = `${core.icon('sparkle', 14)}<span>サンプル読込</span>`;
      btnSample.addEventListener('click', () => {
        core.resetData();
        this.ingestParsed(core, 'sample-items.csv', 'Sample (UTF-8)', SAMPLE_CSV);
        core.state.rules = [
          {
            id: core.utils.uid(),
            enabled: true,
            find: '【旧案内】送料は別途お見積りとなります。',
            replace: '【ご案内】一部地域を除き送料無料でお届けします。',
            isRegex: false,
            ignoreCase: false,
            error: '',
            hitItems: 0,
            hitMatches: 0
          }
        ];
        core.emit('rules:changed');
      });

      const btnClear = document.createElement('button');
      btnClear.className = 'btn btn-subtle';
      btnClear.innerHTML = `${core.icon('trash', 14)}<span>クリア</span>`;
      btnClear.addEventListener('click', () => core.resetData());

      headerSlot.append(fileInput, btnAdd, btnSample, btnClear);

      fileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length > 0) {
          this.loadFiles(core, Array.from(e.target.files));
          fileInput.value = '';
        }
      });

      let dragDepth = 0;
      window.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dragDepth++;
        overlay.hidden = false;
      });
      window.addEventListener('dragover', (e) => e.preventDefault());
      window.addEventListener('dragleave', () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) overlay.hidden = true;
      });
      window.addEventListener('drop', (e) => {
        e.preventDefault();
        dragDepth = 0;
        overlay.hidden = true;
        const files = Array.from(e.dataTransfer.files || []).filter((f) =>
          f.name.toLowerCase().endsWith('.csv')
        );
        if (files.length > 0) {
          this.loadFiles(core, files);
        }
      });

      const renderFileBar = () => {
        const s = core.state;
        const esc = core.utils.escapeHtml;
        const pills = s.files.length
          ? s.files
              .map(
                (f) =>
                  `<span class="file-pill" title="${esc(f.name)} / 親:${f.parentRows} / SKU:${f.skuRows} / ${esc(f.encoding)}">${core.icon('file', 12)}<span>${esc(f.name)}</span><span style="color:var(--muted);">(${f.parentRows.toLocaleString()}件 / ${esc(f.encoding)})</span></span>`
              )
              .join('')
          : `<span class="app-sub">${core.icon('upload', 13)} CSVファイルを画面にドラッグ＆ドロップ、または右上の「CSVを追加」から読み込み（複数ファイル対応）</span>`;

        const sum = s.summary;
        const warnCount = sum.overLimit + sum.unmappable;
        const stats = `
          <span class="stat-chip">親商品 <strong>${sum.total.toLocaleString()}</strong></span>
          <span class="stat-chip">SKU除外 <strong>${s.totalSkuRows.toLocaleString()}</strong></span>
          <span class="stat-chip">選択中 <strong>${sum.selected.toLocaleString()}</strong></span>
          <span class="stat-chip ${sum.changed > 0 ? 'is-ok' : ''}">ヒット <strong>${sum.changed.toLocaleString()}</strong>（選択内 ${sum.changedSelected.toLocaleString()}）</span>
          ${warnCount > 0 ? `<span class="stat-chip is-err">${core.icon('alert', 12)}超過/変換不可 <strong>${warnCount.toLocaleString()}</strong></span>` : ''}
        `;

        fileBar.innerHTML = `<div class="file-pills">${pills}</div><div class="stats-bar">${stats}</div>`;
      };

      core.on('app:ready', renderFileBar);
      core.on('data:loaded', renderFileBar);
      core.on('eval:completed', renderFileBar);
      core.on('summary:updated', renderFileBar);
    },

    async loadFiles(core, fileList) {
      for (const file of fileList) {
        const buf = await file.arrayBuffer();
        const { text, encoding } = core.cp932.decodeAuto(buf);
        this.ingestParsed(core, file.name, encoding, text);
      }
    },

    ingestParsed(core, fileName, encoding, text) {
      const rows = core.csv.parse(text);
      if (rows.length < 2) return;

      const s = core.state;
      const fileHeaders = rows[0].map((h) => h.trim());

      for (const h of fileHeaders) {
        if (h && !s.headers.includes(h)) s.headers.push(h);
      }

      const findCol = (exact, partial) =>
        s.headers.find((h) => h === exact) ||
        (partial ? s.headers.find((h) => h.includes(partial)) : '') ||
        '';

      s.cols.key = findCol('商品管理番号（商品URL）', '商品管理番号') || s.headers[0] || '';
      s.cols.itemNum = findCol('商品番号');
      s.cols.name = findCol('商品名');
      s.cols.warehouse = findCol('倉庫指定');
      s.cols.sku = findCol('SKU管理番号');

      const keyIdx = fileHeaders.indexOf(s.cols.key);
      if (keyIdx === -1) return;
      const skuIdx = s.cols.sku ? fileHeaders.indexOf(s.cols.sku) : -1;

      let parentRows = 0;
      let skuRows = 0;

      for (let r = 1; r < rows.length; r++) {
        const arr = rows[r];
        const id = (arr[keyIdx] || '').trim();
        if (!id) continue;

        const isSkuRow = skuIdx !== -1 && (arr[skuIdx] || '').trim() !== '';
        if (isSkuRow) {
          skuRows++;
          s.totalSkuRows++;
          const parent = s.itemsById.get(id);
          if (parent) parent.skuCount++;
          continue;
        }

        parentRows++;
        const rowObj = {};
        for (let c = 0; c < fileHeaders.length; c++) {
          const h = fileHeaders[c];
          if (h) rowObj[h] = arr[c] !== undefined ? arr[c] : '';
        }

        const existing = s.itemsById.get(id);
        if (existing) {
          Object.assign(existing.row, rowObj);
          existing.itemNum = s.cols.itemNum ? existing.row[s.cols.itemNum] || '' : existing.itemNum;
          existing.name = s.cols.name ? existing.row[s.cols.name] || '' : existing.name;
          existing.warehouse = s.cols.warehouse ? existing.row[s.cols.warehouse] || '' : existing.warehouse;
          existing.sourceFile = fileName;
        } else {
          const item = {
            id,
            itemNum: s.cols.itemNum ? rowObj[s.cols.itemNum] || '' : '',
            name: s.cols.name ? rowObj[s.cols.name] || '' : '',
            warehouse: s.cols.warehouse ? rowObj[s.cols.warehouse] || '' : '',
            skuCount: 0,
            row: rowObj,
            sourceFile: fileName
          };
          s.items.push(item);
          s.itemsById.set(id, item);
        }
      }

      s.files.push({ name: fileName, encoding, parentRows, skuRows });

      if (!s.targetCol || !s.headers.includes(s.targetCol)) {
        const preferred = PREFERRED_TARGET_COLS.find((c) => s.headers.includes(c));
        s.targetCol = preferred || s.headers.find((h) => h !== s.cols.key) || s.cols.key;
      }

      if (!s.activeItemId && s.items.length > 0) {
        s.activeItemId = s.items[0].id;
      }

      s.page = 1;
      core.emit('data:loaded');
    }
  };
})(window);
