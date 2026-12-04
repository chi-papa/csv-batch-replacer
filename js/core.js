(function (global) {
  'use strict';

  const App = (global.CsvBatchReplacer = global.CsvBatchReplacer || {});

  /* =========================
   * CP932 (Shift-JIS) Utility
   * ========================= */
  const CP932 = {
    _map: null,
    _byteCache: new Map(),

    _initMap() {
      if (this._map) return;
      const map = new Map();
      const dec = new TextDecoder('shift_jis');
      const one = new Uint8Array(1);
      const two = new Uint8Array(2);

      for (let b = 0x00; b <= 0x7f; b++) {
        map.set(String.fromCharCode(b), [b]);
      }
      for (let b = 0xa1; b <= 0xdf; b++) {
        one[0] = b;
        const ch = dec.decode(one);
        if (ch && ch !== '\ufffd' && !map.has(ch)) {
          map.set(ch, [b]);
        }
      }
      const leadRanges = [
        [0x81, 0x9f],
        [0xe0, 0xfc]
      ];
      const trailRanges = [
        [0x40, 0x7e],
        [0x80, 0xfc]
      ];
      for (const [lStart, lEnd] of leadRanges) {
        for (let l = lStart; l <= lEnd; l++) {
          two[0] = l;
          for (const [tStart, tEnd] of trailRanges) {
            for (let t = tStart; t <= tEnd; t++) {
              two[1] = t;
              const ch = dec.decode(two);
              if (ch.length === 1 && ch !== '\ufffd' && !map.has(ch)) {
                map.set(ch, [l, t]);
              }
            }
          }
        }
      }

      const fallbacks = [
        ['\u301c', '\uff5e'],
        ['\u2212', '\uff0d'],
        ['\u2014', '\u2015'],
        ['\u2016', '\u2225'],
        ['\u00a2', '\uffe0'],
        ['\u00a3', '\uffe1'],
        ['\u00ac', '\uffe2']
      ];
      for (const [src, dst] of fallbacks) {
        if (!map.has(src) && map.has(dst)) {
          map.set(src, map.get(dst));
        }
      }
      this._map = map;
    },

    decodeAuto(arrayBuffer) {
      const bytes = new Uint8Array(arrayBuffer);
      if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
        return {
          text: new TextDecoder('utf-8').decode(bytes.subarray(3)),
          encoding: 'UTF-8 (BOM)'
        };
      }
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        let hasNonAscii = false;
        for (let i = 0; i < bytes.length; i++) {
          if (bytes[i] >= 0x80) {
            hasNonAscii = true;
            break;
          }
        }
        return { text, encoding: hasNonAscii ? 'UTF-8' : 'ASCII / Shift-JIS' };
      } catch (_) {
        return {
          text: new TextDecoder('shift_jis').decode(bytes),
          encoding: 'Shift-JIS (CP932)'
        };
      }
    },

    analyze(str) {
      if (!str) return { bytes: 0, unmappable: [] };
      const cached = this._byteCache.get(str);
      if (cached) return cached;

      this._initMap();
      let bytes = 0;
      let unmappableSet = null;

      for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i);
        if (code < 0x80 || (code >= 0xff61 && code <= 0xff9f)) {
          bytes += 1;
          continue;
        }
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
          const pair = str.slice(i, i + 2);
          if (!unmappableSet) unmappableSet = new Set();
          unmappableSet.add(pair);
          bytes += 1;
          i++;
          continue;
        }
        const ch = str[i];
        const mapped = this._map.get(ch);
        if (mapped) {
          bytes += mapped.length;
        } else {
          if (!unmappableSet) unmappableSet = new Set();
          unmappableSet.add(ch);
          bytes += 1;
        }
      }

      const result = {
        bytes,
        unmappable: unmappableSet ? Array.from(unmappableSet) : []
      };
      if (this._byteCache.size > 60000) this._byteCache.clear();
      this._byteCache.set(str, result);
      return result;
    },

    encode(str) {
      this._initMap();
      const out = [];
      for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i);
        if (code < 0x80) {
          out.push(code);
          continue;
        }
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
          out.push(0x3f);
          i++;
          continue;
        }
        const mapped = this._map.get(str[i]);
        if (mapped) {
          for (let j = 0; j < mapped.length; j++) out.push(mapped[j]);
        } else {
          out.push(0x3f);
        }
      }
      return new Uint8Array(out);
    }
  };

  /* =========================
   * Fast RFC-4180 CSV Utility
   * ========================= */
  const CSV = {
    parse(text) {
      const rows = [];
      let row = [];
      const len = text.length;
      let i = 0;

      while (i < len) {
        if (text[i] === '"') {
          i++;
          let field = '';
          let start = i;
          while (i < len) {
            if (text[i] === '"') {
              if (i + 1 < len && text[i + 1] === '"') {
                field += text.slice(start, i) + '"';
                i += 2;
                start = i;
              } else {
                field += text.slice(start, i);
                i++;
                break;
              }
            } else {
              i++;
            }
          }
          row.push(field);
          if (i < len && text[i] === ',') {
            i++;
            if (i === len) row.push('');
          } else if (i < len && (text[i] === '\r' || text[i] === '\n')) {
            if (text[i] === '\r' && text[i + 1] === '\n') i += 2;
            else i++;
            rows.push(row);
            row = [];
          }
        } else {
          const start = i;
          while (i < len && text[i] !== ',' && text[i] !== '\r' && text[i] !== '\n') {
            i++;
          }
          row.push(text.slice(start, i));
          if (i < len && text[i] === ',') {
            i++;
            if (i === len) row.push('');
          } else if (i < len && (text[i] === '\r' || text[i] === '\n')) {
            if (text[i] === '\r' && text[i + 1] === '\n') i += 2;
            else i++;
            rows.push(row);
            row = [];
          }
        }
      }
      if (row.length > 0 && !(row.length === 1 && row[0] === '')) {
        rows.push(row);
      }
      return rows;
    },

    escapeCell(val) {
      const s = val == null ? '' : String(val);
      if (/[",\r\n]/.test(s)) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    },

    stringify(headers, rowArrays) {
      const lines = [headers.map(this.escapeCell).join(',')];
      for (let i = 0; i < rowArrays.length; i++) {
        lines.push(rowArrays[i].map(this.escapeCell).join(','));
      }
      return lines.join('\r\n') + '\r\n';
    }
  };

  /* =========================
   * General Helpers
   * ========================= */
  const Utils = {
    escapeHtml(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },
    debounce(fn, wait) {
      let timer = null;
      return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), wait);
      };
    },
    uid() {
      return 'r_' + Math.random().toString(36).slice(2, 9);
    },
    isTypingTarget(el) {
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    },
    hasOpenModal() {
      return Boolean(document.querySelector('.modal-backdrop:not([hidden])'));
    }
  };

  /* =========================
   * Microkernel Core
   * ========================= */
  class Core {
    constructor() {
      this._listeners = new Map();
      this._plugins = [];
      this.cp932 = CP932;
      this.csv = CSV;
      this.utils = Utils;
      this.icon = App.icon;
      this.services = {};

      this.state = {
        files: [],
        headers: [],
        cols: { key: '', itemNum: '', name: '', warehouse: '', sku: '' },
        items: [],
        itemsById: new Map(),
        totalSkuRows: 0,
        selectedIds: new Set(),
        activeItemId: null,
        targetCol: '',
        rules: [
          {
            id: Utils.uid(),
            enabled: true,
            find: '',
            replace: '',
            isRegex: false,
            ignoreCase: false,
            error: '',
            hitItems: 0,
            hitMatches: 0
          }
        ],
        evalMap: new Map(),
        summary: { total: 0, selected: 0, changed: 0, changedSelected: 0, overLimit: 0, unmappable: 0 },
        filters: { query: '', status: 'all', warehouse: 'all' },
        page: 1
      };
    }

    on(event, handler) {
      if (!this._listeners.has(event)) this._listeners.set(event, new Set());
      this._listeners.get(event).add(handler);
      return () => this._listeners.get(event).delete(handler);
    }

    emit(event, payload) {
      const set = this._listeners.get(event);
      if (!set) return;
      for (const fn of set) {
        fn(payload, this);
      }
    }

    register(plugin) {
      this._plugins.push(plugin);
      return this;
    }

    start() {
      for (const plugin of this._plugins) {
        if (typeof plugin.init === 'function') {
          plugin.init(this);
        }
      }
      this.emit('app:ready');
    }

    resetData() {
      const s = this.state;
      s.files = [];
      s.headers = [];
      s.cols = { key: '', itemNum: '', name: '', warehouse: '', sku: '' };
      s.items = [];
      s.itemsById = new Map();
      s.totalSkuRows = 0;
      s.selectedIds = new Set();
      s.activeItemId = null;
      s.targetCol = '';
      s.evalMap = new Map();
      s.summary = { total: 0, selected: 0, changed: 0, changedSelected: 0, overLimit: 0, unmappable: 0 };
      s.page = 1;
      this.emit('data:loaded');
    }
  }

  App.Core = Core;
})(window);
