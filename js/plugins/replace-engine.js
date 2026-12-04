(function (global) {
  'use strict';

  const App = (global.CsvBatchReplacer = global.CsvBatchReplacer || {});
  App.plugins = App.plugins || {};

  App.plugins.ReplaceEnginePlugin = {
    name: 'ReplaceEnginePlugin',

    init(core) {
      const slot = document.getElementById('slot-replace');
      let isCollapsed = false;

      slot.innerHTML = `
        <div class="pane-head">
          <div class="row">
            <span class="pane-title">${core.icon('replace', 14)}<span>2. 置換ルール設定</span></span>
            <label for="rep-col" style="font-size:11px;color:var(--muted);">対象列:</label>
            <select class="select" id="rep-col"></select>
            <span class="badge" id="rep-limit-badge">上限: -</span>
          </div>
          <div class="row">
            <button class="btn btn-sm" id="btn-add-rule">${core.icon('plus', 13)}<span>ルールを追加</span></button>
            <button class="btn btn-sm btn-subtle" id="btn-toggle-collapse" title="ルール欄を折りたたんでプレビューを広げる">${core.icon('chevronUp', 13)}<span>畳む</span></button>
          </div>
        </div>
        <div class="replace-body" id="rep-rules"></div>
      `;

      const colSelect = slot.querySelector('#rep-col');
      const limitBadge = slot.querySelector('#rep-limit-badge');
      const rulesWrap = slot.querySelector('#rep-rules');
      const collapseBtn = slot.querySelector('#btn-toggle-collapse');

      collapseBtn.addEventListener('click', () => {
        isCollapsed = !isCollapsed;
        slot.classList.toggle('is-collapsed', isCollapsed);
        collapseBtn.innerHTML = isCollapsed
          ? `${core.icon('chevronDown', 13)}<span>開く (${core.state.rules.length})</span>`
          : `${core.icon('chevronUp', 13)}<span>畳む</span>`;
      });

      const renderColumns = () => {
        const s = core.state;
        const esc = core.utils.escapeHtml;
        if (s.headers.length === 0) {
          colSelect.innerHTML = '<option value="">(CSV未読込)</option>';
          colSelect.disabled = true;
          limitBadge.textContent = '上限: -';
          return;
        }
        colSelect.disabled = false;
        colSelect.innerHTML = s.headers
          .map((h) => `<option value="${esc(h)}" ${h === s.targetCol ? 'selected' : ''}>${esc(h)}</option>`)
          .join('');
        const limit = core.services.byteChecker.getLimit(s.targetCol);
        limitBadge.textContent = limit ? `Shift-JIS上限: ${limit.toLocaleString()}B` : '上限チェックなし';
      };

      const renderRules = () => {
        const esc = core.utils.escapeHtml;
        rulesWrap.innerHTML = core.state.rules
          .map(
            (r, idx) => `
          <div class="rule-card ${r.enabled ? '' : 'is-disabled'}" data-idx="${idx}">
            <div class="rule-index-col">
              <span class="rule-num">#${idx + 1}</span>
              <input type="checkbox" class="rule-enabled" ${r.enabled ? 'checked' : ''} title="有効/無効">
            </div>
            <div class="rule-field">
              <span class="rule-field-label">変更前（検索する文字列・HTML）</span>
              <textarea class="textarea rule-find" rows="2" placeholder="置換したい共通テキストやHTMLタグ">${esc(r.find)}</textarea>
            </div>
            <div class="rule-arrow-col">
              <button class="btn btn-icon btn-subtle rule-swap" title="変更前と変更後を入れ替え">${core.icon('swap', 13)}</button>
            </div>
            <div class="rule-field">
              <span class="rule-field-label">変更後（空欄で削除）</span>
              <textarea class="textarea rule-replace" rows="2" placeholder="差し替えるテキストやHTML">${esc(r.replace)}</textarea>
            </div>
            <div class="rule-controls">
              <div class="rule-hit-meta">
                <span class="badge ${r.hitItems > 0 ? 'badge-ok' : ''}" data-role="hit-badge">${r.hitItems > 0 ? `${r.hitItems.toLocaleString()}商品 / ${r.hitMatches.toLocaleString()}箇所` : 'ヒットなし'}</span>
              </div>
              <div class="rule-flags">
                <label title="正規表現として一致"><input type="checkbox" class="rule-regex" ${r.isRegex ? 'checked' : ''}> 正規表現</label>
                <label title="大文字・小文字を区別しない"><input type="checkbox" class="rule-icase" ${r.ignoreCase ? 'checked' : ''}> 大/小無視</label>
              </div>
              <div class="row">
                <button class="btn btn-icon btn-subtle rule-up" title="上へ移動" ${idx === 0 ? 'disabled' : ''}>${core.icon('chevronUp', 13)}</button>
                <button class="btn btn-icon btn-subtle rule-down" title="下へ移動" ${idx === core.state.rules.length - 1 ? 'disabled' : ''}>${core.icon('chevronDown', 13)}</button>
                <button class="btn btn-sm btn-danger rule-del" title="このルールを削除" ${core.state.rules.length <= 1 ? 'disabled' : ''}>${core.icon('trash', 12)}<span>削除</span></button>
              </div>
            </div>
            ${r.error ? `<div class="rule-error">正規表現エラー: ${esc(r.error)}</div>` : ''}
          </div>
        `
          )
          .join('');
      };

      const updateRuleStatsInPlace = () => {
        rulesWrap.querySelectorAll('.rule-card').forEach((card) => {
          const idx = Number(card.dataset.idx);
          const rule = core.state.rules[idx];
          if (!rule) return;

          const badge = card.querySelector('[data-role="hit-badge"]');
          if (badge) {
            badge.className = `badge ${rule.hitItems > 0 ? 'badge-ok' : ''}`;
            badge.textContent =
              rule.hitItems > 0
                ? `${rule.hitItems.toLocaleString()}商品 / ${rule.hitMatches.toLocaleString()}箇所`
                : 'ヒットなし';
          }

          let errEl = card.querySelector('.rule-error');
          if (rule.error) {
            if (!errEl) {
              errEl = document.createElement('div');
              errEl.className = 'rule-error';
              card.appendChild(errEl);
            }
            errEl.textContent = '正規表現エラー: ' + rule.error;
          } else if (errEl) {
            errEl.remove();
          }
        });
      };

      const evaluateAll = () => {
        const s = core.state;
        const compiled = [];

        for (const r of s.rules) {
          r.error = '';
          r.hitItems = 0;
          r.hitMatches = 0;
          if (!r.enabled || !r.find) continue;
          try {
            if (r.isRegex) {
              const re = new RegExp(r.find, r.ignoreCase ? 'gi' : 'g');
              compiled.push({ rule: r, type: 'regex', re, replace: r.replace });
            } else if (r.ignoreCase) {
              const escaped = r.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const re = new RegExp(escaped, 'gi');
              compiled.push({ rule: r, type: 'plain-i', re, replace: r.replace });
            } else {
              compiled.push({ rule: r, type: 'plain', find: r.find, replace: r.replace });
            }
          } catch (err) {
            r.error = err.message;
          }
        }

        const map = new Map();
        const col = s.targetCol;

        for (const item of s.items) {
          const before = col ? (item.row[col] || '') : '';
          let after = before;
          let hitCount = 0;

          if (compiled.length > 0 && before) {
            for (const c of compiled) {
              let count = 0;
              if (c.type === 'plain') {
                if (after.includes(c.find)) {
                  const parts = after.split(c.find);
                  count = parts.length - 1;
                  after = parts.join(c.replace);
                }
              } else if (c.type === 'plain-i') {
                const matches = after.match(c.re);
                if (matches) {
                  count = matches.length;
                  after = after.replace(c.re, () => c.replace);
                }
              } else {
                const matches = after.match(c.re);
                if (matches) {
                  count = matches.length;
                  after = after.replace(c.re, c.replace);
                }
              }
              if (count > 0) {
                hitCount += count;
                c.rule.hitItems++;
                c.rule.hitMatches += count;
              }
            }
          }

          map.set(item.id, {
            before,
            after,
            changed: after !== before,
            hitCount,
            beforeBytes: 0,
            afterBytes: 0,
            limit: null,
            overLimit: false,
            unmappable: []
          });
        }

        s.evalMap = map;
        updateRuleStatsInPlace();
        core.emit('eval:replaced');
      };

      const debouncedEval = core.utils.debounce(evaluateAll, 160);

      colSelect.addEventListener('change', () => {
        core.state.targetCol = colSelect.value;
        renderColumns();
        evaluateAll();
      });

      slot.querySelector('#btn-add-rule').addEventListener('click', () => {
        if (isCollapsed) collapseBtn.click();
        core.state.rules.push({
          id: core.utils.uid(),
          enabled: true,
          find: '',
          replace: '',
          isRegex: false,
          ignoreCase: false,
          error: '',
          hitItems: 0,
          hitMatches: 0
        });
        renderRules();
        const inputs = rulesWrap.querySelectorAll('.rule-find');
        if (inputs.length) inputs[inputs.length - 1].focus();
      });

      rulesWrap.addEventListener('input', (e) => {
        const card = e.target.closest('.rule-card');
        if (!card) return;
        const r = core.state.rules[Number(card.dataset.idx)];
        if (!r) return;
        if (e.target.classList.contains('rule-find')) r.find = e.target.value;
        if (e.target.classList.contains('rule-replace')) r.replace = e.target.value;
        debouncedEval();
      });

      rulesWrap.addEventListener('change', (e) => {
        const card = e.target.closest('.rule-card');
        if (!card) return;
        const r = core.state.rules[Number(card.dataset.idx)];
        if (!r) return;
        if (e.target.classList.contains('rule-enabled')) {
          r.enabled = e.target.checked;
          card.classList.toggle('is-disabled', !r.enabled);
        }
        if (e.target.classList.contains('rule-regex')) r.isRegex = e.target.checked;
        if (e.target.classList.contains('rule-icase')) r.ignoreCase = e.target.checked;
        evaluateAll();
      });

      rulesWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        const card = btn.closest('.rule-card');
        if (!card) return;
        const idx = Number(card.dataset.idx);
        const rules = core.state.rules;

        if (btn.classList.contains('rule-swap')) {
          const r = rules[idx];
          [r.find, r.replace] = [r.replace, r.find];
          renderRules();
          evaluateAll();
        } else if (btn.classList.contains('rule-up') && idx > 0) {
          [rules[idx - 1], rules[idx]] = [rules[idx], rules[idx - 1]];
          renderRules();
          evaluateAll();
        } else if (btn.classList.contains('rule-down') && idx < rules.length - 1) {
          [rules[idx + 1], rules[idx]] = [rules[idx], rules[idx + 1]];
          renderRules();
          evaluateAll();
        } else if (btn.classList.contains('rule-del') && rules.length > 1) {
          rules.splice(idx, 1);
          renderRules();
          evaluateAll();
        }
      });

      core.on('app:ready', () => {
        renderColumns();
        renderRules();
      });
      core.on('data:loaded', () => {
        renderColumns();
        evaluateAll();
      });
      core.on('rules:changed', () => {
        renderRules();
        evaluateAll();
      });
    }
  };
})(window);
