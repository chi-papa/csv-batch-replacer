(function (global) {
  'use strict';

  const App = (global.CsvBatchReplacer = global.CsvBatchReplacer || {});
  App.plugins = App.plugins || {};

  // 主なEC商品CSV列のShift-JISバイト上限プリセット
  const COLUMN_LIMITS = {
    '商品名': 255,
    'PC用キャッチコピー': 174,
    'モバイル用キャッチコピー': 174,
    'PC用商品説明文': 10240,
    'スマートフォン用商品説明文': 10240,
    'PC用販売説明文': 10240
  };

  App.plugins.ByteCheckerPlugin = {
    name: 'ByteCheckerPlugin',

    getLimit(colName) {
      if (!colName) return null;
      if (Object.prototype.hasOwnProperty.call(COLUMN_LIMITS, colName)) {
        return COLUMN_LIMITS[colName];
      }
      if (colName.includes('説明文')) return 10240;
      if (colName.includes('キャッチコピー')) return 174;
      return null;
    },

    init(core) {
      core.services.byteChecker = {
        getLimit: (col) => this.getLimit(col)
      };

      const recomputeSummary = () => {
        const s = core.state;
        let changed = 0;
        let changedSelected = 0;
        let overLimit = 0;
        let unmappable = 0;

        for (const item of s.items) {
          const ev = s.evalMap.get(item.id);
          if (!ev) continue;
          const isSel = s.selectedIds.has(item.id);
          if (ev.changed) {
            changed++;
            if (isSel) changedSelected++;
          }
          if (ev.overLimit) overLimit++;
          if (ev.unmappable.length > 0) unmappable++;
        }

        s.summary = {
          total: s.items.length,
          selected: s.selectedIds.size,
          changed,
          changedSelected,
          overLimit,
          unmappable
        };
      };

      core.on('eval:replaced', () => {
        const s = core.state;
        const limit = this.getLimit(s.targetCol);

        for (const item of s.items) {
          const ev = s.evalMap.get(item.id);
          if (!ev) continue;
          const beforeInfo = core.cp932.analyze(ev.before);
          const afterInfo = ev.changed ? core.cp932.analyze(ev.after) : beforeInfo;
          ev.beforeBytes = beforeInfo.bytes;
          ev.afterBytes = afterInfo.bytes;
          ev.limit = limit;
          ev.overLimit = limit !== null && afterInfo.bytes > limit;
          ev.unmappable = afterInfo.unmappable;
        }

        recomputeSummary();
        core.emit('eval:completed');
      });

      core.on('selection:changed', () => {
        recomputeSummary();
        core.emit('summary:updated');
      });
    }
  };
})(window);
