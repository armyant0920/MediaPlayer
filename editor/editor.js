/* 多語字幕編輯器
 * 純前端，不需要伺服器；直接用瀏覽器開啟 index.html 即可。
 * 影片解碼 / 編碼使用 Mediabunny（lib/ 內，MPL-2.0）。
 */
(() => {
'use strict';

const MB = window.Mediabunny;
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));

// =====================================================================
// 常數
// =====================================================================
const LANG_PRESETS = [
  ['zh-TW', '繁體中文'], ['zh-CN', '简体中文'], ['en', 'English'], ['ja', '日本語'],
  ['ko', '한국어'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'],
  ['pt', 'Português'], ['it', 'Italiano'], ['ru', 'Русский'], ['vi', 'Tiếng Việt'],
  ['th', 'ไทย'], ['id', 'Bahasa Indonesia'], ['ms', 'Bahasa Melayu'], ['hi', 'हिन्दी'],
  ['ar', 'العربية'], ['tr', 'Türkçe'], ['nl', 'Nederlands'], ['pl', 'Polski'],
];
const RTL_RE = /^(ar|he|fa|ur)(-|$)/i;
const COMMENT_THEMES = {
  dark:   { label: '深色',   bg: 'rgba(17,24,39,0.92)', fg: '#ffffff', accent: '#4f8cff' },
  light:  { label: '白底',   bg: 'rgba(255,255,255,0.95)', fg: '#111827', accent: '#4f8cff' },
  note:   { label: '便利貼', bg: 'rgba(253,224,71,0.96)', fg: '#1c1917', accent: '#b45309' },
  alert:  { label: '醒目紅', bg: 'rgba(220,38,38,0.94)', fg: '#ffffff', accent: '#7f1d1d' },
  green:  { label: '綠色',   bg: 'rgba(22,163,74,0.94)', fg: '#ffffff', accent: '#14532d' },
  glass:  { label: '半透明', bg: 'rgba(0,0,0,0.5)', fg: '#ffffff', accent: 'rgba(255,255,255,0.85)' },
};
const FONT_STACK = '"Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei","PingFang TC","Hiragino Sans","Noto Sans","Segoe UI",system-ui,sans-serif';
// 字型：內建選項使用電腦已安裝的字型（找不到時自動退回預設黑體）；也可以匯入字型檔
const FONT_PRESETS = [
  ['default', '黑體（預設）', FONT_STACK],
  ['heavy', '特粗黑體', FONT_STACK, 900],
  ['serif', '明體 / 宋體', '"Noto Serif TC","Noto Serif CJK TC","Source Han Serif TC","PMingLiU","MingLiU","Songti TC","STSong","Noto Serif",serif'],
  ['kai', '楷體', '"DFKai-SB","BiauKai","標楷體","Kaiti TC","STKaiti","KaiTi",serif'],
  ['round', '圓體', '"jf-openhuninn-2.0","jf open 粉圓 2.0","Yuanti TC","Arial Rounded MT Bold",' + FONT_STACK],
  ['hand', '手寫 / 文楷', '"LXGW WenKai TC","LXGW WenKai","霞鶩文楷 TC","Xingkai TC","Segoe Print","Comic Sans MS",' + FONT_STACK],
  ['impact', '粗標題（英數字）', 'Impact,"Arial Black","Helvetica Neue",' + FONT_STACK],
  ['mono', '打字機', '"Courier New",Consolas,"Noto Sans Mono CJK TC","MingLiU",' + FONT_STACK.replace(/,sans-serif$/, '') + ',monospace'],
];
// 畫面濾鏡（CSS filter，預覽與輸出共用）
const LOOKS = [
  ['none', '原色', ''],
  ['vivid', '鮮豔', 'saturate(1.4) contrast(1.06)'],
  ['warm', '暖色', 'url(#look-warm) saturate(1.08)'],
  ['cool', '冷色', 'url(#look-cool)'],
  ['vintage', '復古', 'sepia(0.5) contrast(1.05) saturate(0.9) brightness(1.02)'],
  ['soft', '褪色 / 日系', 'contrast(0.86) saturate(0.78) brightness(1.08)'],
  ['drama', '高對比', 'contrast(1.35) saturate(1.1)'],
  ['bw', '黑白', 'grayscale(1)'],
  ['noir', '黑白高對比', 'grayscale(1) contrast(1.5) brightness(0.95)'],
];
const COMMENT_ANIMS = [
  ['', '依樣式設定（淡入淡出）'], ['fade', '淡入淡出'], ['pop', '彈出'], ['slide', '由下滑入'], ['type', '打字機（逐字出現）'], ['none', '無動畫'],
];
const TRANSITIONS = [['none', '無（直接切換）'], ['black', '黑場（淡出再淡入）'], ['white', '閃白']];
const FRAME = 1 / 30;
const MIN_LEN = 0.1;
const DEFAULT_SUB_LEN = 2.5;
const DEFAULT_CMT_LEN = 5;
const LANE_H = 26;
const AUTOSAVE_PREFIX = 'mlsub.autosave.';

// =====================================================================
// 狀態
// =====================================================================
function newProject() {
  return {
    app: 'mlsub-editor',
    version: 1,
    nextId: 1,
    media: [],                 // 素材：{ id, kind: 'video'|'image', name, size, duration, w, h, volume, look, bright, contrast, sat }
    // 段落依序播放；每段放一支影片＝單一畫面，放多支＝多窗格同畫面
    // { id, layout, fit, items: [{ id, mid, in: 從影片第幾秒開始, len: 長度（null＝到影片結尾；圖片一定有值）, offset: 在段落中延後幾秒出現,
    //                              motion: 圖片動態效果, fit: 圖片單獨成段時的畫面填法 }] }
    segments: [],
    audio: [],                 // 音樂 / 音效：{ id, src: 'file'|'gen', gen, name, size, srcDur, start, end, in, volume, fadeIn, fadeOut, loop }
    mix: { orig: 100 },        // 影片原音的整體音量
    fx: { fadeIn: 0, fadeOut: 0, trans: 'none', transDur: 0.6 },
    grid: { layout: 'grid', fit: 'cover', gap: 0.5, bg: '#000000' },   // layout / fit 是新多窗格段落的預設值
    slide: { dur: 5, motion: 'auto', fit: 'blur' },                    // 新加入圖片的預設：顯示秒數、動態效果、畫面填法
    canvas: { preset: 'auto' },
    languages: [{ code: 'zh-TW', name: '繁體中文' }],
    display: { primary: 'zh-TW', secondary: '' },
    subtitles: [],
    comments: [],
    cuts: [],
    // 交給 AI 翻譯時的隱私設定：哪些內容、哪段時間、哪些詞先遮蔽成代號
    ai: { subs: true, cmts: true, range: 'all', from: '', to: '', masks: '' },
    style: {
      sub: {
        size: 5.5, color: '#ffffff', outline: '#000000', outlineW: 14,
        box: false, boxColor: '#000000', boxOpacity: 55, bottom: 7,
        size2: 78, color2: '#ffe27a', font: 'default',
      },
      cmt: { size: 3.6, fade: true, font: 'default' },
    },
  };
}

let P = newProject();               // 專案資料（會被存檔）
const S = {                         // 執行期狀態（不存檔）
  files: new Map(),                 // 影片 id → { file, url, el, peaks }
  layers: [],                       // computeLayers() 的結果
  out: null,                        // 輸出畫面尺寸 { W, H }
  selSeg: null,
  segs: [],                         // computeLayers() 算出的每個段落位置 { id, g, start, end, dur, n }
  segSnap: null,                    // 上次段落位置（段落變動後，字幕等跟著移動用）
  layerEls: new Map(),              // 每個窗格的 <video>：item id → { el, url }
  relinkId: null,
  duration: 0,
  sel: null,                        // { kind: 'sub' | 'cmt' | 'cut', id }
  mark: { in: null, out: null },
  zoom: 60,                         // 每秒幾個像素
  peaks: null,                      // 音量波形
  waveState: '',                    // '' | 'loading' | 'ready' | 'none'
  peaksMax: 0,
  waveToken: 0,
  projectHandle: null,
  dirty: false,
};

const layersEl = $('#layers');
const overlay = $('#overlay');
const stage = $('#stage');

// =====================================================================
// 小工具
// =====================================================================
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad = (n, w = 2) => String(n).padStart(w, '0');

function fmtTime(t, withMs = true) {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const f = ms % 1000;
  const core = (h ? `${h}:${pad(m)}` : pad(m)) + ':' + pad(s);
  return withMs ? `${core}.${pad(f, 3)}` : core;
}

function parseTime(str) {
  str = String(str).trim().replace(',', '.');
  if (!str) return NaN;
  const parts = str.split(':');
  if (parts.length > 3 || parts.some(p => p === '' || isNaN(+p))) return NaN;
  return parts.reduce((acc, p) => acc * 60 + parseFloat(p), 0);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function langName(code) {
  const l = P.languages.find(l => l.code === code);
  return l ? l.name : code;
}

function newId(prefix) {
  return prefix + (P.nextId++);
}

let toastTimer = 0;
function toast(msg, isErr = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('err', isErr);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), isErr ? 5000 : 2400);
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function baseName() {
  const n = (P.media[0] && P.media[0].name) || 'project';
  return n.replace(/\.[^.]+$/, '');
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

// =====================================================================
// 專案資料操作
// =====================================================================
function findItem(kind, id) {
  return itemsOf(kind).find(x => x.id === id) || null;
}

function itemsOf(kind) {
  return kind === 'sub' ? P.subtitles : kind === 'cmt' ? P.comments : kind === 'aud' ? P.audio : P.cuts;
}

function selectedItem() {
  return S.sel ? findItem(S.sel.kind, S.sel.id) : null;
}

function sortItems() {
  P.subtitles.sort((a, b) => a.start - b.start || a.end - b.end);
  P.comments.sort((a, b) => a.start - b.start || a.end - b.end);
  P.cuts.sort((a, b) => a.start - b.start);
  P.audio.sort((a, b) => a.start - b.start);
}

function itemText(item, lang) {
  return (item && item.text && item.text[lang]) || '';
}

function missingLangs(item) {
  return P.languages.filter(l => !itemText(item, l.code).trim()).map(l => l.code);
}

/** 合併重疊的剪掉區段，回傳 [[start, end], ...] */
function mergedCuts() {
  const arr = P.cuts.map(c => [clamp(c.start, 0, S.duration || Infinity), clamp(c.end, 0, S.duration || Infinity)])
    .filter(([a, b]) => b - a > 1e-3)
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const r of arr) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], r[1]);
    else out.push([...r]);
  }
  return out;
}

/** 保留下來的區段 */
function keptRanges() {
  const out = [];
  let t = 0;
  for (const [a, b] of mergedCuts()) {
    if (a > t) out.push([t, a]);
    t = Math.max(t, b);
  }
  if (S.duration > t) out.push([t, S.duration]);
  return out;
}

/** 原始時間 → 剪輯後時間 */
function mapTime(t, cuts) {
  let off = 0;
  for (const [a, b] of cuts) {
    if (t >= b) off += b - a;
    else if (t > a) { off += t - a; break; }
    else break;
  }
  return t - off;
}

// =====================================================================
// 復原 / 重做 / 自動暫存
// =====================================================================
let lastSnap = JSON.stringify(P);
const undoStack = [];
const redoStack = [];
let autosaveTimer = 0;
let typingTimer = 0;

function commit() {
  clearTimeout(typingTimer);
  const now = JSON.stringify(P);
  if (now === lastSnap) return;
  undoStack.push(lastSnap);
  if (undoStack.length > 300) undoStack.shift();
  redoStack.length = 0;
  lastSnap = now;
  markDirty();
}

function commitSoon() {
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => { commit(); renderLists(); renderLangTable(); }, 700);
}

function markDirty() {
  S.dirty = true;
  updateUndoButtons();
  $('#saveState').textContent = '尚未儲存';
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(autosave, 1000);
}

function autosaveKey() {
  const src = P.media[0];
  return src ? AUTOSAVE_PREFIX + src.name + '|' + src.size : null;
}

function autosave() {
  const key = autosaveKey();
  if (!key) return;
  const ok = store.set(key, JSON.stringify({ savedAt: Date.now(), project: P }));
  if (ok && S.dirty) $('#saveState').textContent = '已暫存於瀏覽器（尚未存檔）';
}

function undo() {
  commit();
  if (!undoStack.length) return;
  redoStack.push(lastSnap);
  lastSnap = undoStack.pop();
  P = JSON.parse(lastSnap);
  afterProjectReplaced(false);
  markDirty();
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(lastSnap);
  lastSnap = redoStack.pop();
  P = JSON.parse(lastSnap);
  afterProjectReplaced(false);
  markDirty();
}

function updateUndoButtons() {
  $('#undoBtn').disabled = !undoStack.length && JSON.stringify(P) === lastSnap;
  $('#redoBtn').disabled = !redoStack.length;
}

function afterProjectReplaced(resetSel = true) {
  normalizeProject();
  computeLayers();
  segSnapshot();
  syncMediaElements();
  updateEmptyStage();
  if (resetSel || (S.sel && !selectedItem())) S.sel = null;
  renderAll();
  if (player._playing) scheduleClipAudio();
}

function normalizeProject() {
  const d = newProject();
  P.languages = Array.isArray(P.languages) && P.languages.length ? P.languages : d.languages;
  P.display = Object.assign({}, d.display, P.display);
  if (!P.languages.some(l => l.code === P.display.primary)) P.display.primary = P.languages[0].code;
  if (P.display.secondary && !P.languages.some(l => l.code === P.display.secondary)) P.display.secondary = '';
  P.subtitles = P.subtitles || [];
  P.comments = P.comments || [];
  P.cuts = P.cuts || [];
  if (!Array.isArray(P.media)) {
    P.media = P.source ? [{ id: 'm0', name: P.source.name, size: P.source.size, duration: P.source.duration || 0, w: 0, h: 0, volume: 100, offset: 0 }] : [];
  }
  delete P.source;
  P.grid = Object.assign({}, d.grid, P.grid);
  P.canvas = Object.assign({}, d.canvas, P.canvas);
  P.slide = Object.assign({}, d.slide, P.slide);
  for (const m of P.media) {
    m.kind ??= 'video';
    m.volume ??= 100;
    m.look ??= 'none'; m.bright ??= 100; m.contrast ??= 100; m.sat ??= 100;
  }
  P.audio = Array.isArray(P.audio) ? P.audio : [];
  for (const a of P.audio) {
    a.in ??= 0; a.volume ??= 100; a.fadeIn ??= 0; a.fadeOut ??= 0; a.loop = !!a.loop;
    a.srcDur ??= a.end - a.start;
  }
  P.mix = Object.assign({}, d.mix, P.mix);
  P.fx = Object.assign({}, d.fx, P.fx);
  P.ai = Object.assign({}, d.ai, P.ai);
  P.style = { sub: Object.assign({}, d.style.sub, P.style && P.style.sub), cmt: Object.assign({}, d.style.cmt, P.style && P.style.cmt) };
  for (const c of P.comments) {
    c.x ??= 0.5; c.y ??= 0.2; c.w ??= 0.42; c.size ??= 1; c.theme ??= 'dark';
    c.text ??= {}; c.anim ??= ''; c.font ??= '';
  }
  for (const s of P.subtitles) s.text ??= {};
  const segs = Array.isArray(P.segments) ? P.segments : [];
  const maxId = [...P.subtitles, ...P.comments, ...P.cuts, ...P.media, ...P.audio, ...segs, ...segs.flatMap(g => g.items || [])]
    .map(x => parseInt(String(x.id).replace(/\D/g, ''), 10) || 0)
    .reduce((a, b) => Math.max(a, b), 0);
  P.nextId = Math.max(P.nextId || 1, maxId + 1);
  // 舊版專案（整個專案只有一種模式）轉成段落
  if (!Array.isArray(P.segments)) {
    const item = m => ({ id: newId('i'), mid: m.id, in: 0, len: null, offset: P.mode === 'grid' ? m.offset || 0 : 0 });
    P.segments = P.mode === 'grid' && P.media.length
      ? [{ id: newId('g'), layout: P.grid.layout, fit: P.grid.fit, items: P.media.map(item) }]
      : P.media.map(m => ({ id: newId('g'), layout: P.grid.layout, fit: P.grid.fit, items: [item(m)] }));
  }
  delete P.mode;
  for (const m of P.media) delete m.offset;
  for (const g of P.segments) {
    g.layout ??= P.grid.layout; g.fit ??= P.grid.fit;
    g.items = (g.items || []).filter(it => P.media.some(m => m.id === it.mid));
    for (const it of g.items) {
      it.in = Math.max(0, it.in || 0); it.len ??= null; it.offset = Math.max(0, it.offset || 0);
      if (isImageMedia(P.media.find(m => m.id === it.mid))) { it.in = 0; it.len ??= P.slide.dur; it.motion ??= P.slide.motion; it.fit ??= P.slide.fit; }
    }
  }
  P.segments = P.segments.filter(g => g.items.length);
  sortItems();
}

// =====================================================================
// 文字排版（預覽與輸出共用，確保看到的就是輸出的）
// =====================================================================
const segmenters = new Map();
function getSegmenter(lang) {
  if (!('Segmenter' in Intl)) return null;
  const key = lang || '';
  if (!segmenters.has(key)) {
    try { segmenters.set(key, new Intl.Segmenter(lang || undefined, { granularity: 'word' })); }
    catch { segmenters.set(key, new Intl.Segmenter(undefined, { granularity: 'word' })); }
  }
  return segmenters.get(key);
}

const NO_LINE_START = /^[，。、！？；：」』）》〉】,.!?;:)\]}%…・ー〜]/;

function wrapText(ctx, text, maxW, lang) {
  const lines = [];
  const seg = getSegmenter(lang);
  for (const para of String(text).split(/\r?\n/)) {
    const tokens = seg ? Array.from(seg.segment(para), s => s.segment) : para.split(/(\s+)/);
    let line = '';
    for (const tok of tokens) {
      if (!tok) continue;
      const test = line + tok;
      if (!line || ctx.measureText(test).width <= maxW || NO_LINE_START.test(tok)) {
        if (!line && ctx.measureText(tok).width > maxW) {
          // 單一個詞就超過寬度：逐字斷行
          for (const ch of Array.from(tok)) {
            if (line && ctx.measureText(line + ch).width > maxW) { lines.push(line); line = ch; }
            else line += ch;
          }
        } else {
          line = test;
        }
      } else {
        lines.push(line.trimEnd());
        line = tok.trimStart();
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function hexToRgba(hex, alpha) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/**
 * 在畫布上畫出 t 秒時的字幕與註解。
 * opt: { primary, secondary, subs, cmts, editor, selId }
 * 回傳每個註解的位置框（供預覽畫面拖曳用）。
 */
function renderOverlay(ctx, W, H, t, opt) {
  const boxes = [];
  if (opt.cmts) drawComments(ctx, W, H, t, opt, boxes);
  if (opt.subs) drawSubtitles(ctx, W, H, t, opt);
  drawFx(ctx, W, H, t);
  return boxes;
}

// ---------- 字型 ----------
const userFonts = new Map();        // 已匯入的字型：family → FontFace

function fontInfo(key) {
  if (key && key.startsWith('u:')) {
    const fam = key.slice(2);
    return { stack: `"${fam.replace(/["\\]/g, '')}",${FONT_STACK}`, weight: 0, missing: !userFonts.has(fam), label: fam };
  }
  const p = FONT_PRESETS.find(f => f[0] === key) || FONT_PRESETS[0];
  return { stack: p[2], weight: p[3] || 0, label: p[1] };
}
function fontCss(key, weight, size) {
  const f = fontInfo(key);
  return `${f.weight || weight} ${size}px ${f.stack}`;
}

// ---------- 開頭 / 結尾淡入淡出、影片之間的轉場 ----------
/** 回傳 t 秒的效果強度：cover 蓋上去的顏色與不透明度，master 全部聲音的音量倍數，media 影片原音的倍數 */
function fxAt(t, cuts = mergedCuts()) {
  const fx = P.fx;
  let master = 1, trans = 1;
  if (fx.fadeIn > 0 || fx.fadeOut > 0) {
    const o = mapTime(t, cuts), total = mapTime(S.duration, cuts);
    if (fx.fadeIn > 0) master = Math.min(master, o / fx.fadeIn);
    if (fx.fadeOut > 0) master = Math.min(master, (total - o) / fx.fadeOut);
    master = clamp(master, 0, 1);
  }
  if ((fx.trans === 'black' || fx.trans === 'white') && S.segs.length > 1) {
    const half = Math.max(0.05, fx.transDur / 2);
    for (let i = 1; i < S.segs.length; i++) trans = Math.min(trans, Math.abs(t - S.segs[i].start) / half);
    trans = clamp(trans, 0, 1);
  }
  return { master, trans, media: fx.trans === 'black' ? trans : 1 };
}

/** 交叉淡化：段落開頭的這段時間，上一段的最後一個畫面留在下面，這一段慢慢浮現。回傳 { i: 段落索引, p: 0~1 } */
function crossAt(t) {
  if (P.fx.trans !== 'cross' || S.segs.length < 2) return null;
  for (let i = 1; i < S.segs.length; i++) {
    const sg = S.segs[i];
    const d = Math.min(Math.max(0.1, P.fx.transDur), sg.dur);
    if (t >= sg.start && t < sg.start + d) return { i, p: (t - sg.start) / d };
  }
  return null;
}

/** 圖片的動態效果（慢慢放大、平移）：p = 這張圖播放的進度 0~1。s 縮放倍數，dx / dy 位移（窗格寬高的比例） */
function motionAt(it, p) {
  let mo = it.motion || 'none';
  if (mo === 'auto') {
    let h = 0;
    for (const c of String(it.id)) h = (h * 31 + c.charCodeAt(0)) | 0;
    mo = ['in', 'left', 'out', 'right', 'in', 'up'][Math.abs(h) % 6];
  }
  const e = clamp(p, 0, 1), Z = 0.15, A = 0.06;
  switch (mo) {
    case 'in': return { s: 1 + Z * e, dx: 0, dy: 0 };
    case 'out': return { s: 1 + Z * (1 - e), dx: 0, dy: 0 };
    case 'left': return { s: 1 + Z, dx: A * (1 - 2 * e), dy: 0 };
    case 'right': return { s: 1 + Z, dx: -A * (1 - 2 * e), dy: 0 };
    case 'up': return { s: 1 + Z, dx: 0, dy: A * (1 - 2 * e) };
    case 'down': return { s: 1 + Z, dx: 0, dy: -A * (1 - 2 * e) };
    default: return { s: 1, dx: 0, dy: 0 };
  }
}
const blurRadius = (w, h) => Math.max(2, Math.round(Math.min(w, h) * 0.04));

/** 把圖片畫進窗格 (x, y, w, h)：fit = contain / cover / blur（完整顯示＋模糊背景），mo = motionAt() */
function drawImageLayer(ctx, src, x, y, w, h, fit, mo, filter) {
  const sw = src.width || src.naturalWidth || w, sh = src.height || src.naturalHeight || h;
  const look = filter && filter !== 'none' ? filter + ' ' : '';
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (fit === 'blur') {
    const k = Math.max(w / sw, h / sh) * 1.12;
    ctx.filter = `${look}blur(${blurRadius(w, h)}px) brightness(0.55)`;
    ctx.drawImage(src, x + (w - sw * k) / 2, y + (h - sh * k) / 2, sw * k, sh * k);
  }
  const k = (fit === 'cover' ? Math.max(w / sw, h / sh) : Math.min(w / sw, h / sh)) * mo.s;
  const dw = sw * k, dh = sh * k;
  ctx.filter = look ? filter : 'none';
  ctx.drawImage(src, x + w / 2 + mo.dx * w - dw / 2, y + h / 2 + mo.dy * h - dh / 2, dw, dh);
  ctx.restore();
}

function drawFx(ctx, W, H, t) {
  const f = fxAt(t);
  if (f.trans < 1) {
    ctx.save();
    ctx.globalAlpha = 1 - f.trans;
    ctx.fillStyle = P.fx.trans === 'white' ? '#ffffff' : '#000000';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  if (f.master < 1) {
    ctx.save();
    ctx.globalAlpha = 1 - f.master;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

function drawSubtitles(ctx, W, H, t, opt) {
  const st = P.style.sub;
  const cues = P.subtitles.filter(c => t >= c.start && t < c.end);
  if (!cues.length) return;
  const fs1 = H * st.size / 100;
  const fs2 = fs1 * st.size2 / 100;
  const maxW = W * 0.9;
  const blocks = [];
  for (const cue of cues) {
    for (const [lang, fs, color] of [[opt.primary, fs1, st.color], [opt.secondary, fs2, st.color2]]) {
      if (!lang) continue;
      const txt = itemText(cue, lang).trim();
      ctx.font = fontCss(st.font, 700, fs);
      if (txt) blocks.push({ lines: wrapText(ctx, txt, maxW, lang), fs, color, lang });
      else if (opt.editor) blocks.push({ lines: [`（${langName(lang)}：未填）`], fs: fs * 0.8, color: 'rgba(255,255,255,0.5)', lang, ghost: true });
    }
  }
  if (!blocks.length) return;

  const lineH = fs => fs * 1.28;
  let total = 0;
  for (const b of blocks) total += b.lines.length * lineH(b.fs);
  let y = H - H * st.bottom / 100 - total;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const b of blocks) {
    ctx.font = fontCss(st.font, 700, b.fs);
    ctx.direction = RTL_RE.test(b.lang) ? 'rtl' : 'ltr';
    for (const line of b.lines) {
      const cy = y + lineH(b.fs) / 2;
      if (st.box && !b.ghost && line) {
        const w = ctx.measureText(line).width + b.fs * 0.6;
        ctx.fillStyle = hexToRgba(st.boxColor, st.boxOpacity / 100);
        roundRect(ctx, W / 2 - w / 2, y + 1, w, lineH(b.fs) - 2, b.fs * 0.15);
        ctx.fill();
      }
      if (st.outlineW > 0 && !b.ghost) {
        ctx.lineWidth = b.fs * st.outlineW / 100;
        ctx.strokeStyle = st.outline;
        ctx.strokeText(line, W / 2, cy);
      }
      ctx.fillStyle = b.color;
      ctx.fillText(line, W / 2, cy);
      y += lineH(b.fs);
    }
  }
  ctx.restore();
}

const easeOutCubic = k => 1 - Math.pow(1 - k, 3);
const easeOutBack = k => 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2);

function drawComments(ctx, W, H, t, opt, boxes) {
  const base = H * P.style.cmt.size / 100;
  for (const c of P.comments) {
    if (!(t >= c.start && t < c.end)) continue;
    const th = COMMENT_THEMES[c.theme] || COMMENT_THEMES.dark;
    const fkey = c.font || P.style.cmt.font;
    const fs1 = base * c.size;
    const fs2 = fs1 * 0.82;
    const padX = fs1 * 0.7, padY = fs1 * 0.5;
    const bar = Math.max(2, fs1 * 0.18);
    const maxText = Math.max(fs1 * 2, c.w * W - padX * 2 - bar);
    const parts = [];
    for (const [lang, fs, weight, alpha] of [[opt.primary, fs1, 700, 1], [opt.secondary, fs2, 500, 0.85]]) {
      if (!lang) continue;
      const txt = itemText(c, lang).trim();
      ctx.font = fontCss(fkey, weight, fs);
      if (txt) parts.push({ lines: wrapText(ctx, txt, maxText, lang), fs, weight, alpha, lang });
      else if (opt.editor) parts.push({ lines: [`（${langName(lang)}：未填）`], fs: fs * 0.85, weight: 400, alpha: 0.55, lang });
    }
    if (!parts.length) continue;

    let textW = 0, textH = 0;
    for (const p of parts) {
      ctx.font = fontCss(fkey, p.weight, p.fs);
      for (const l of p.lines) textW = Math.max(textW, ctx.measureText(l).width);
      textH += p.lines.length * p.fs * 1.3;
    }
    const bw = textW + padX * 2 + bar;
    const bh = textH + padY * 2;
    const x = clamp(c.x * W - bw / 2, 0, Math.max(0, W - bw));
    const y = clamp(c.y * H - bh / 2, 0, Math.max(0, H - bh));

    // 出場動畫（暫停預覽時顯示完整的樣子，方便編輯）
    const anim = c.anim || (P.style.cmt.fade ? 'fade' : 'none');
    const age = t - c.start;
    let alpha = 1, scale = 1, dy = 0, reveal = Infinity;
    if (!opt.noFade && anim !== 'none') {
      const out = clamp((c.end - t) / 0.3, 0, 1);
      if (anim === 'fade') alpha = Math.min(clamp(age / 0.3, 0, 1), out);
      else if (anim === 'pop') {
        const k = clamp(age / 0.35, 0, 1);
        scale = 0.4 + 0.6 * easeOutBack(k);
        alpha = Math.min(clamp(age / 0.1, 0, 1), out);
      } else if (anim === 'slide') {
        const k = clamp(age / 0.45, 0, 1);
        dy = (1 - easeOutCubic(k)) * H * 0.08;
        alpha = Math.min(clamp(age / 0.3, 0, 1), out);
      } else if (anim === 'type') {
        const nChars = parts.reduce((a, p) => a + p.lines.reduce((b, l) => b + Array.from(l).length, 0), 0);
        const dur = clamp(nChars * 0.05, 0.4, Math.max(0.4, Math.min(2.5, (c.end - c.start) * 0.6)));
        reveal = Math.floor(nChars * clamp(age / dur, 0, 1));
        alpha = Math.min(clamp(age / 0.15, 0, 1), out);
      }
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    if (scale !== 1 || dy) {
      const cx = x + bw / 2, cy = y + bh / 2;
      ctx.translate(cx, cy + dy);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
    }
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = fs1 * 0.5;
    ctx.shadowOffsetY = fs1 * 0.12;
    ctx.fillStyle = th.bg;
    roundRect(ctx, x, y, bw, bh, fs1 * 0.35);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.save();
    roundRect(ctx, x, y, bw, bh, fs1 * 0.35);
    ctx.clip();
    ctx.fillStyle = th.accent;
    ctx.fillRect(x, y, bar, bh);
    ctx.restore();

    ctx.textBaseline = 'middle';
    let ty = y + padY;
    let left = reveal;
    for (const p of parts) {
      const rtl = RTL_RE.test(p.lang);
      ctx.direction = rtl ? 'rtl' : 'ltr';
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.font = fontCss(fkey, p.weight, p.fs);
      ctx.fillStyle = th.fg;
      ctx.globalAlpha = alpha * p.alpha;
      for (const l of p.lines) {
        const lh = p.fs * 1.3;
        let shown = l;
        if (left !== Infinity) {
          const chars = Array.from(l);
          shown = chars.slice(0, Math.max(0, left)).join('');
          left -= chars.length;
        }
        if (shown) ctx.fillText(shown, rtl ? x + bw - padX : x + bar + padX, ty + lh / 2);
        ty += lh;
      }
    }
    ctx.restore();

    if (opt.editor && opt.selId === c.id) {
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(x - 3, y - 3, bw + 6, bh + 6);
      ctx.restore();
    }
    boxes.push({ id: c.id, x, y, w: bw, h: bh });
  }
}

// =====================================================================
// 素材與合成（多支影片：前後接續 / 多窗格同畫面）
// =====================================================================
const GRID_LAYOUTS = [
  ['grid', '自動格狀'], ['row', '左右並排'], ['col', '上下並排'],
  ['main', '主畫面＋側邊小畫面'], ['pip', '子母畫面（大畫面＋角落小畫面）'],
];
const CANVAS_PRESETS = [
  ['auto', '自動'], ['1920x1080', '1920×1080 橫式 16:9'], ['1280x720', '1280×720 橫式 16:9'],
  ['1080x1920', '1080×1920 直式 9:16（Shorts / Reels）'], ['1080x1080', '1080×1080 方形 1:1'],
];
const VIDEO_FILE_RE = /\.(mp4|m4v|mov|webm|mkv|ogv)$/i;
const IMAGE_FILE_RE = /\.(jpe?g|jfif|png|gif|webp|avif|bmp|svg|heic|heif)$/i;
const isVideoFile = f => f.type.startsWith('video/') || VIDEO_FILE_RE.test(f.name);
const isImageFile = f => f.type.startsWith('image/') || IMAGE_FILE_RE.test(f.name);
const isVisualFile = f => isVideoFile(f) || isImageFile(f);
const isImageMedia = m => !!m && m.kind === 'image';
const mediaUsable = m => isImageMedia(m) || m.duration > 0;
const IMG_MOTIONS = [
  ['auto', '自動（每張不同）'], ['none', '不動'], ['in', '慢慢放大'], ['out', '慢慢縮小'],
  ['left', '往左移動'], ['right', '往右移動'], ['up', '往上移動'], ['down', '往下移動'],
];
const IMG_FITS = [['blur', '完整顯示＋模糊背景'], ['contain', '完整顯示（黑邊）'], ['cover', '填滿（會裁切）']];
const fileCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });   // IMG_2 排在 IMG_10 前面

/** 至少有一個素材已開啟可以播放 */
const ready = () => P.media.some(m => S.files.has(m.id) && mediaUsable(m));
const missingMedia = () => P.media.filter(m => !S.files.has(m.id));

function outputSize() {
  const pre = P.canvas.preset;
  if (pre && pre !== 'auto') {
    const [w, h] = pre.split('x').map(Number);
    if (w && h) return { W: w, H: h };
  }
  if (P.segments.some(g => g.items.length > 1)) return { W: 1920, H: 1080 };
  const first = P.segments[0] && P.media.find(m => m.id === P.segments[0].items[0].mid);
  if (isImageMedia(first)) return { W: 1920, H: 1080 };          // 照片通常很大，從圖片開始時預設輸出 1080p
  const m = first && first.w && first.h ? first : P.media.find(x => x.w && x.h);
  return m ? { W: m.w, H: m.h } : { W: 1920, H: 1080 };
}

/** 依版面計算每個窗格的位置（0~1 的比例） */
function gridRects(n, layout, W, H, gapPct) {
  const g = Math.round(Math.min(W, H) * gapPct / 100);
  const rects = [];
  const cell = (x, y, w, h) => rects.push({ x: x / W, y: y / H, w: Math.max(1, w) / W, h: Math.max(1, h) / H });
  if (n <= 0) return rects;
  if (n === 1) { cell(0, 0, W, H); return rects; }
  switch (layout) {
    case 'row': {
      const w = (W - g * (n - 1)) / n;
      for (let i = 0; i < n; i++) cell(i * (w + g), 0, w, H);
      break;
    }
    case 'col': {
      const h = (H - g * (n - 1)) / n;
      for (let i = 0; i < n; i++) cell(0, i * (h + g), W, h);
      break;
    }
    case 'main': {
      const mw = Math.round((W - g) * 2 / 3);
      cell(0, 0, mw, H);
      const k = n - 1, h = (H - g * (k - 1)) / k;
      for (let i = 0; i < k; i++) cell(mw + g, i * (h + g), W - mw - g, h);
      break;
    }
    case 'pip': {
      cell(0, 0, W, H);
      const margin = Math.max(g, Math.round(Math.min(W, H) * 0.03));
      const pw = Math.round(W * (W >= H ? 0.28 : 0.38)), ph = Math.round(pw * H / W);
      for (let i = 0; i < n - 1; i++) cell(W - margin - pw, H - margin - ph - i * (ph + margin), pw, ph);
      break;
    }
    default: {
      // 自動格狀：選擇讓每格（以 16:9 估算）最大的欄數，最後一列置中
      let cols = 1, best = 0;
      for (let c = 1; c <= n; c++) {
        const r = Math.ceil(n / c);
        const cw = (W - g * (c - 1)) / c, ch = (H - g * (r - 1)) / r;
        const vw = Math.min(cw, ch * 16 / 9);
        if (vw > best + 0.5) { best = vw; cols = c; }
      }
      const rows = Math.ceil(n / cols);
      const cw = (W - g * (cols - 1)) / cols, ch = (H - g * (rows - 1)) / rows;
      for (let i = 0; i < n; i++) {
        const r = Math.floor(i / cols), c = i % cols;
        const inRow = r === rows - 1 ? n - cols * (rows - 1) : cols;
        const off = (cols - inRow) * (cw + g) / 2;
        cell(off + c * (cw + g), r * (ch + g), cw, ch);
      }
    }
  }
  return rects;
}

/** 段落中一支影片實際播放的長度（圖片＝設定的秒數） */
function itemLen(it, m) {
  if (isImageMedia(m)) return Math.max(MIN_LEN, it.len ?? P.slide.dur);
  const full = Math.max(0, (m.duration || 0) - (it.in || 0));
  return it.len == null ? full : clamp(it.len, 0, full);
}

/** 依段落算出每個窗格在時間軸上的位置與畫面中的位置 */
function computeLayers() {
  const { W, H } = outputSize();
  S.out = { W, H };
  const layers = [], segs = [];
  let t = 0;
  for (const g of P.segments) {
    const items = g.items.map(it => ({ it, m: P.media.find(m => m.id === it.mid) })).filter(x => x.m && mediaUsable(x.m));
    const n = items.length;
    const dur = items.reduce((a, x) => Math.max(a, (x.it.offset || 0) + itemLen(x.it, x.m)), 0);
    if (!n || dur <= 0) continue;
    const rects = n > 1 ? gridRects(n, g.layout, W, H, P.grid.gap) : [{ x: 0, y: 0, w: 1, h: 1 }];
    items.forEach((x, i) => layers.push({
      key: x.it.id, it: x.it, m: x.m, seg: g, segIdx: segs.length, lane: i,
      start: t + (x.it.offset || 0), dur: itemLen(x.it, x.m), in: x.it.in || 0,
      rect: rects[i], fit: n > 1 ? g.fit : isImageMedia(x.m) ? (x.it.fit || P.slide.fit) : 'contain',
      hold: n > 1, segStart: t, segEnd: t + dur,
    }));
    segs.push({ id: g.id, g, start: t, end: t + dur, dur, n });
    t += dur;
  }
  S.layers = layers;
  S.segs = segs;
  S.duration = t;
}

const segAt = t => S.segs.find(g => t >= g.start && t < g.end) || (t >= S.duration ? S.segs[S.segs.length - 1] : null);

/** 記下段落目前的位置，之後段落變動時字幕等依此移動 */
function segSnapshot() {
  S.segSnap = { segs: S.segs.map(g => ({ id: g.id, start: g.start, end: g.end })), total: S.duration };
}

/** 段落變動後，字幕 / 註解 / 剪輯 / 音效跟著所屬段落移動。
 *  route(段落 id, 段落內秒數) → [新段落 id, 新秒數]，回傳 null 表示刪除 */
function remapTimed(route) {
  const snap = S.segSnap;
  if (!snap || !snap.segs.length) return;
  const now = new Map(S.segs.map(g => [g.id, g]));
  const last = snap.segs[snap.segs.length - 1];
  const locate = t => snap.segs.find(g => t >= g.start - 1e-6 && (t < g.end - 1e-6 || (g === last && t <= g.end + 1e-6)));
  const fix = (arr, isAudio) => arr.filter(it => {
    const g = locate(it.start);
    if (!g) return true;
    if (isAudio && it.end > g.end + 1e-3) return true;    // 跨越多個段落的配樂不移動
    let sid = g.id, r = it.start - g.start;
    if (route) {
      const rr = route(sid, r);
      if (!rr) return false;
      [sid, r] = rr;
    }
    const ng = now.get(sid);
    if (!ng) return false;
    const d = ng.start + r - it.start;
    it.start += d;
    it.end += d;
    return true;
  });
  P.subtitles = fix(P.subtitles);
  P.comments = fix(P.comments);
  P.cuts = fix(P.cuts);
  P.audio = fix(P.audio, true);
  sortItems();
}

/** 段落範圍內的字幕、註解等數量（刪除段落前提醒用） */
function countInSeg(sg) {
  return [...P.subtitles, ...P.comments, ...P.audio.filter(a => a.end <= sg.end + 1e-3)]
    .filter(it => it.start >= sg.start - 1e-6 && it.start < sg.end - 1e-6).length;
}

/** 影片的濾鏡（CSS filter 字串），預覽用在 <video>，輸出用在 canvas */
function lookFilter(m) {
  const parts = [];
  const l = LOOKS.find(x => x[0] === m.look);
  if (l && l[2]) parts.push(l[2]);
  for (const [k, fn] of [['bright', 'brightness'], ['contrast', 'contrast'], ['sat', 'saturate']]) {
    const v = Number(m[k] ?? 100);
    if (Number.isFinite(v) && v !== 100) parts.push(`${fn}(${v / 100})`);
  }
  return parts.join(' ') || 'none';
}
// 冷色 / 暖色濾鏡用的色彩矩陣
document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <filter id="look-cool" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.9 0 0 0 0  0 1 0 0 0.015  0 0 1.12 0 0.05  0 0 0 1 0"/></filter>
  <filter id="look-warm" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1.1 0 0 0 0.03  0 1.02 0 0 0.01  0 0 0.85 0 0  0 0 0 1 0"/></filter>
</svg>`);

// =====================================================================
// 預覽畫面
// =====================================================================
let stageRect = { x: 0, y: 0, w: 0, h: 0 };
let overlayBoxes = [];

function layoutStage() {
  const r = stage.getBoundingClientRect();
  const { W, H } = S.out || outputSize();
  const s = Math.min(r.width / W, r.height / H) || 1;
  const w = Math.max(1, Math.floor(W * s)), h = Math.max(1, Math.floor(H * s));
  const x = Math.floor((r.width - w) / 2), y = Math.floor((r.height - h) / 2);
  stageRect = { x, y, w, h };
  for (const el of [layersEl, overlay]) {
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = w + 'px';
    el.style.height = h + 'px';
  }
  const dpr = window.devicePixelRatio || 1;
  overlay.width = Math.round(w * dpr);
  overlay.height = Math.round(h * dpr);
  requestRender();
}

function dropLayerEl(e) {
  if (e.image) { e.fg.removeAttribute('src'); e.bg.removeAttribute('src'); }
  else { e.el.pause(); e.el.removeAttribute('src'); e.el.load(); }
  e.el.remove();
}

/** 每個窗格一個 <video>（圖片是 <img>），放到對應的位置 */
function syncMediaElements() {
  const order = [], want = new Set();
  for (const L of S.layers) {
    const rt = S.files.get(L.m.id);
    if (!rt) continue;
    let e = S.layerEls.get(L.key);
    if (!e || e.url !== rt.url) {
      if (e) dropLayerEl(e);
      if (rt.isImage) {
        // 圖片：外框負責裁切（放大 / 平移時不會蓋到別的窗格），背景一張模糊的，前景一張；src 等接近播放頭才載入
        const el = document.createElement('div');
        el.className = 'layer imglayer';
        el.innerHTML = '<img class="bg" alt="" decoding="async"><img class="fg" alt="" decoding="async">';
        e = { el, url: rt.url, bg: el.querySelector('.bg'), fg: el.querySelector('.fg'), image: true };
      } else {
        const el = document.createElement('video');
        el.className = 'layer';
        el.preload = 'auto';
        el.playsInline = true;
        el.muted = true;
        el.src = rt.url;
        e = { el, url: rt.url };
      }
      S.layerEls.set(L.key, e);
      layersEl.appendChild(e.el);
    }
    want.add(L.key);
    const r = L.rect;
    Object.assign(e.el.style, {
      left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%', display: '',
    });
    if (e.image) {
      const look = lookFilter(L.m);
      e.fg.style.objectFit = L.fit === 'cover' ? 'cover' : 'contain';
      e.fg.style.filter = look;
      e.el.classList.toggle('blur', L.fit === 'blur');
      e.look = look === 'none' ? '' : look + ' ';
    } else {
      Object.assign(e.el.style, { objectFit: L.fit, filter: lookFilter(L.m) });
    }
    order.push(e.el);
  }
  for (const [k, e] of S.layerEls) {
    if (want.has(k)) continue;
    dropLayerEl(e);
    S.layerEls.delete(k);
  }
  // 依圖層順序排列（子母畫面時後面的影片在上層）；順序沒變就不要動，移動元素會讓影片暫停
  const cur = Array.from(layersEl.children);
  if (cur.length !== order.length || cur.some((el, i) => el !== order[i])) order.forEach(el => layersEl.appendChild(el));
  syncLayers(true);
}

/** 依播放頭時間讓每個窗格播放到正確位置 */
function syncLayers(force) {
  const T = player.currentTime;
  const playing = player._playing;
  const f = fxAt(T);
  if (AE.master) AE.master.gain.setTargetAtTime(f.master, AE.ctx.currentTime, 0.015);
  const cur = segAt(T);
  const curIdx = cur ? S.segs.indexOf(cur) : -1;
  const cross = crossAt(T);
  layersEl.style.background = cur && cur.n > 1 && !cross ? P.grid.bg : '#000';
  for (const L of S.layers) {
    const e = S.layerEls.get(L.key);
    if (!e) continue;
    const el = e.el;
    const local = T - L.start;
    const inSeg = cur && cur.id === L.seg.id;
    const active = inSeg && local >= 0 && local < L.dur - 0.03;
    // 交叉淡化時，上一段停在最後畫面的窗格留在下面
    const under = cross && L.segIdx === cross.i - 1 && (L.hold || L.start + L.dur >= L.segEnd - 0.05);
    const visible = under || (inSeg && local >= 0 && (local < L.dur || L.hold || T >= S.duration - 0.05));
    el.style.visibility = visible ? 'visible' : 'hidden';
    el.style.opacity = cross && inSeg ? cross.p : '';
    if (e.image) {
      // 只有播放頭附近的段落載入圖片
      const near = curIdx >= 0 && Math.abs(L.segIdx - curIdx) <= 1;
      if (near && !e.fg.getAttribute('src')) { e.fg.src = e.url; if (L.fit === 'blur') e.bg.src = e.url; }
      else if (!near && e.fg.getAttribute('src')) { e.fg.removeAttribute('src'); e.bg.removeAttribute('src'); }
      if (near && L.fit === 'blur' && !e.bg.getAttribute('src')) e.bg.src = e.url;
      if (visible) {
        const mo = motionAt(L.it, L.dur > 0 ? local / L.dur : 0);
        e.fg.style.transform = `translate(${mo.dx * 100}%, ${mo.dy * 100}%) scale(${mo.s})`;
        if (L.fit === 'blur') e.bg.style.filter = `${e.look}blur(${blurRadius(L.rect.w * stageRect.w, L.rect.h * stageRect.h)}px) brightness(0.55)`;
      }
      continue;
    }
    const vol = (L.m.volume ?? 100) / 100 * P.mix.orig / 100 * f.master * f.media;
    el.muted = vol <= 0;
    el.volume = clamp(vol, 0, 1);
    if (active) {
      const target = L.in + local;
      if (force || Math.abs(el.currentTime - target) > 0.3) el.currentTime = target;
      if (playing && el.paused) el.play().catch(() => {});
      if (!playing && !el.paused) el.pause();
    } else {
      if (!el.paused) el.pause();
      // 還沒輪到的窗格先跳到開始位置，切換段落時比較順
      const target = L.in + (local < 0 ? 0 : Math.max(0, L.dur - 0.04));
      if ((force || Math.abs(el.currentTime - target) > 0.05) && !el.seeking && el.readyState > 0) el.currentTime = target;
    }
  }
}

function renderPreview() {
  const ctx = overlay.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  if (!ready()) { overlayBoxes = []; return; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  overlayBoxes = renderOverlay(ctx, stageRect.w, stageRect.h, player.currentTime, {
    primary: P.display.primary,
    secondary: P.display.secondary,
    subs: true,
    cmts: true,
    editor: true,
    noFade: player.paused,
    selId: S.sel && S.sel.kind === 'cmt' ? S.sel.id : null,
  });
}

let rafPending = false;
function requestRender() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(frameTick);
}

function frameTick() {
  rafPending = false;
  let t = player.currentTime;
  if (player._playing) {
    if (t >= S.duration - 0.01) {
      player.pause();
      player.currentTime = Math.max(0, S.duration - 0.02);
      t = player.currentTime;
    } else if ($('#skipCutsChk').checked) {
      for (const [a, b] of mergedCuts()) {
        if (t >= a && t < b - 0.03) {
          if (b >= S.duration - 0.05) { player.pause(); player.currentTime = Math.max(0, a - 0.02); }
          else player.currentTime = b;
          t = player.currentTime;
          break;
        }
      }
    }
    if (player._playing) {
      syncLayers(false);
      checkClipAudioDrift();
      player.emit('timeupdate');
    }
  }
  renderPreview();
  updatePlayhead();
  updateNowMarkers();
  $('#timeLbl').textContent = `${fmtTime(t)} / ${fmtTime(S.duration)}`;
  if (player._playing) requestRender();
}

// 在預覽畫面上拖曳註解
let cmtDrag = null;
overlay.addEventListener('pointerdown', e => {
  if (!ready()) return;
  const p = overlayPoint(e);
  const hit = [...overlayBoxes].reverse().find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (hit) {
    const c = findItem('cmt', hit.id);
    select('cmt', c.id, { seek: false });
    cmtDrag = { id: c.id, px: p.x, py: p.y, ox: c.x, oy: c.y, moved: false };
    overlay.setPointerCapture(e.pointerId);
    overlay.classList.add('grabbing');
    e.preventDefault();
  } else {
    togglePlay();
  }
});
overlay.addEventListener('pointermove', e => {
  const p = overlayPoint(e);
  if (cmtDrag) {
    const c = findItem('cmt', cmtDrag.id);
    if (!c) return;
    c.x = clamp(cmtDrag.ox + (p.x - cmtDrag.px) / stageRect.w, 0, 1);
    c.y = clamp(cmtDrag.oy + (p.y - cmtDrag.py) / stageRect.h, 0, 1);
    cmtDrag.moved = true;
    requestRender();
  } else {
    const over = overlayBoxes.some(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    overlay.classList.toggle('grab', over);
  }
});
overlay.addEventListener('pointerup', () => {
  if (!cmtDrag) return;
  overlay.classList.remove('grabbing');
  if (cmtDrag.moved) { commit(); renderEditor(); }
  cmtDrag = null;
});
function overlayPoint(e) {
  const r = overlay.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

// =====================================================================
// 播放控制：用一個共同的時鐘帶動所有影片
// =====================================================================
const player = {
  _t: 0,
  _playing: false,
  _t0: 0,
  _w0: 0,
  _listeners: {},
  get paused() { return !this._playing; },
  get currentTime() {
    if (!this._playing) return this._t;
    return Math.min(S.duration, this._t0 + (performance.now() - this._w0) / 1000);
  },
  set currentTime(v) {
    v = clamp(Number(v) || 0, 0, S.duration || 0);
    this._t = v;
    if (this._playing) { this._t0 = v; this._w0 = performance.now(); scheduleClipAudio(); }
    syncLayers(true);
    this.emit('timeupdate');
    requestRender();
  },
  play() {
    if (!ready() || this._playing) return Promise.resolve();
    this._t0 = this._t;
    this._w0 = performance.now();
    this._playing = true;
    syncLayers(true);
    scheduleClipAudio();
    this.emit('play');
    return Promise.resolve();
  },
  pause() {
    if (!this._playing) return;
    this._t = this.currentTime;
    this._playing = false;
    stopClipAudio();
    syncLayers(true);
    this.emit('pause');
  },
  addEventListener(type, fn) { (this._listeners[type] ||= new Set()).add(fn); },
  removeEventListener(type, fn) { this._listeners[type]?.delete(fn); },
  emit(type) { for (const fn of [...(this._listeners[type] || [])]) fn(); },
};

function togglePlay() {
  if (!ready()) return;
  if (player.paused) {
    if (player.currentTime >= S.duration - 0.05) player.currentTime = 0;
    player.play();
  } else player.pause();
}

function seek(t) {
  if (!ready()) return;
  player.currentTime = clamp(t, 0, S.duration || 0);
}

player.addEventListener('play', () => { $('#playBtn').textContent = '⏸'; requestRender(); });
player.addEventListener('pause', () => { $('#playBtn').textContent = '▶'; requestRender(); });

// =====================================================================
// 音樂 / 音效的預覽播放（Web Audio，跟著共同時鐘排程）
// =====================================================================
const AE = { ctx: null, master: null, nodes: [], anchor: null, audition: null };

function audioCtx() {
  if (!AE.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    AE.ctx = new AC();
    AE.master = AE.ctx.createGain();
    AE.master.connect(AE.ctx.destination);
  }
  if (AE.ctx.state === 'suspended') AE.ctx.resume().catch(() => {});
  return AE.ctx;
}

function stopClipAudio() {
  for (const n of AE.nodes) { try { n.stop(); } catch { /* ignore */ } n.disconnect(); }
  AE.nodes = [];
  AE.anchor = null;
}

/** 音軌在 local 秒（相對於音軌開始）的音量（含淡入淡出，0~2） */
function clipEnv(a, local) {
  const dur = a.end - a.start;
  let f = 1;
  if (a.fadeIn > 0) f = Math.min(f, local / a.fadeIn);
  if (a.fadeOut > 0) f = Math.min(f, (dur - local) / a.fadeOut);
  return clamp(f, 0, 1) * a.volume / 100;
}

function scheduleClipAudio() {
  stopClipAudio();
  if (!player._playing || !P.audio.some(a => clipBuf(a))) return;
  const ctx = audioCtx();
  if (!ctx) return;
  const T = player.currentTime;
  const now = ctx.currentTime + 0.03;
  AE.anchor = { ctxT: now, T };
  for (const a of P.audio) {
    const buf = clipBuf(a);
    if (!buf || a.volume <= 0 || T >= a.end) continue;
    const dur = a.end - a.start;
    const l0 = Math.max(0, T - a.start);
    const when = now + Math.max(0, a.start - T);
    const span = Math.max(0.05, buf.duration - a.in);
    let pos = a.in + l0;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (a.loop) {
      src.loop = true;
      src.loopStart = Math.min(a.in, buf.duration - 0.05);
      src.loopEnd = buf.duration;
      pos = a.in + (l0 % span);
    } else if (pos >= buf.duration) continue;
    const len = a.loop ? dur - l0 : Math.min(dur - l0, buf.duration - pos);
    if (len <= 0.005) continue;
    const g = ctx.createGain();
    // 音量包絡：在每個轉折點之間線性變化
    g.gain.setValueAtTime(clipEnv(a, l0), when);
    const pts = [a.fadeIn, dur - a.fadeOut, dur];
    if (a.fadeIn > 0 && a.fadeOut > 0 && a.fadeIn + a.fadeOut > dur) pts.push(dur * a.fadeIn / (a.fadeIn + a.fadeOut));
    for (const p of pts.filter(x => x > l0 && x <= l0 + len + 1e-6).sort((x, y) => x - y)) {
      g.gain.linearRampToValueAtTime(clipEnv(a, Math.min(p, dur - 1e-6)), when + (p - l0));
    }
    src.connect(g);
    g.connect(AE.master);
    src.start(when, pos);
    src.stop(when + len);
    AE.nodes.push(src);
  }
}

/** 影片時鐘與音訊時鐘差太多時重新排程 */
function checkClipAudioDrift() {
  if (!AE.anchor || !AE.ctx) return;
  const expected = AE.anchor.T + (AE.ctx.currentTime - AE.anchor.ctxT);
  if (Math.abs(expected - player.currentTime) > 0.12) scheduleClipAudio();
}

/** 試聽（素材庫或匯入的音檔），再按一次停止 */
function audition(buf, key) {
  const ctx = audioCtx();
  if (!ctx) return;
  const was = AE.audition && AE.audition.key;
  if (AE.audition) { try { AE.audition.src.stop(); } catch { /* ignore */ } AE.audition = null; }
  renderLibButtons();
  if (was === key) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  src.onended = () => { if (AE.audition && AE.audition.src === src) { AE.audition = null; renderLibButtons(); } };
  AE.audition = { src, key };
  renderLibButtons();
}

// =====================================================================
// 開啟影片 / 專案
// =====================================================================
/** 開啟圖片：只讀尺寸。預覽用 <img> 直接顯示，輸出時才依畫面大小解碼，幾百張照片也不會吃光記憶體 */
async function loadImageFile(m, file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('unsupported'); }
  const old = S.files.get(m.id);
  if (old) URL.revokeObjectURL(old.url);
  Object.assign(m, { kind: 'image', name: file.name, size: file.size, duration: 0, w: img.naturalWidth || 1920, h: img.naturalHeight || 1080 });
  S.files.set(m.id, { file, url, duration: 0, isImage: true, peaks: null, peaksMax: 0.01, peaksState: 'none' });
}

function loadMediaFile(m, file) {
  if (isImageFile(file)) return loadImageFile(m, file);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement('video');   // 只用來讀取長度與尺寸；畫面上的窗格另外建立
    el.preload = 'metadata';
    el.muted = true;
    el.addEventListener('loadedmetadata', () => {
      const old = S.files.get(m.id);
      if (old) URL.revokeObjectURL(old.url);
      if (m.duration && Math.abs(m.duration - el.duration) > 1) {
        toast(`注意：「${file.name}」的長度和專案記錄的不同，字幕時間可能對不上。`, true);
      }
      Object.assign(m, { name: file.name, size: file.size, duration: el.duration, w: el.videoWidth, h: el.videoHeight });
      S.files.set(m.id, { file, url, duration: el.duration, peaks: null, peaksMax: 0.01, peaksState: '' });
      el.removeAttribute('src');
      el.load();
      resolve();
    }, { once: true });
    el.addEventListener('error', () => { URL.revokeObjectURL(url); reject(new Error('unsupported')); }, { once: true });
    el.src = url;
  });
}

/** 加入影片或圖片（也用來重新連結專案中尚未開啟的檔案） */
async function addMediaFiles(fileList, relinkId = null, keepOrder = false) {
  const files = Array.from(fileList).filter(isVisualFile);
  if (files.length > 1 && !keepOrder) files.sort((a, b) => fileCollator.compare(a.name, b.name));
  if (!files.length) return;
  commit();
  const wasEmpty = !P.media.length && !P.subtitles.length && !P.comments.length;
  if (wasEmpty && !relinkId) maybeRestoreAutosave(files[0]);
  const hadMedia = P.media.length;
  let added = 0;
  for (const f of files) {
    let m = relinkId ? P.media.find(x => x.id === relinkId) : null;
    relinkId = null;
    if (!m) m = P.media.find(x => !S.files.has(x.id) && x.name === f.name && x.size === f.size)
      || P.media.find(x => !S.files.has(x.id) && x.name === f.name);
    const isNew = !m;
    if (isNew) m = { id: newId('m'), kind: isImageFile(f) ? 'image' : 'video', name: f.name, size: f.size, duration: 0, w: 0, h: 0, volume: 100, look: 'none', bright: 100, contrast: 100, sat: 100 };
    try {
      await loadMediaFile(m, f);
    } catch {
      toast(isImageFile(f)
        ? `無法開啟「${f.name}」：${/\.(heic|heif)$/i.test(f.name) ? 'iPhone 的 HEIC 照片瀏覽器無法顯示，請先轉成 JPG。' : '瀏覽器不支援這個圖片格式。'}`
        : `無法開啟「${f.name}」：瀏覽器不支援這個影片格式，建議轉成 MP4 (H.264/AAC)。`, true);
      continue;
    }
    if (isNew) {
      P.media.push(m);
      P.segments.push(newSegment([m.id]));
      added++;
    }
  }
  computeLayers();
  remapTimed();
  segSnapshot();
  syncMediaElements();
  commit();
  $('#stageEmpty').hidden = ready();
  updateEmptyStage();
  document.title = `${baseName()} – 多語字幕編輯器`;
  layoutStage();
  if (!hadMedia) zoomFit();
  renderAll();
  queuePeaks();
  const miss = missingMedia();
  if (miss.length) toast(`還有 ${miss.length} 個檔案尚未開啟：${miss.map(m => m.name).join('、')}`, true);
  else if (added && P.segments.length > 1) {
    const imgs = files.filter(isImageFile).length;
    toast(imgs ? `已加入 ${added} 個檔案（圖片每張 ${P.slide.dur} 秒），各自成為新的段落。秒數、動態效果可在「圖片」設定一次調整`
      : `已加入 ${added} 支影片，各自成為新的段落接在最後面。要同畫面多窗格，按段落的「⤒ 與上一段合併」`);
  }
}

function newItem(mid) {
  const it = { id: newId('i'), mid, in: 0, len: null, offset: 0 };
  if (isImageMedia(P.media.find(m => m.id === mid))) Object.assign(it, { len: P.slide.dur, motion: P.slide.motion, fit: P.slide.fit });
  return it;
}

function newSegment(mids) {
  return { id: newId('g'), layout: P.grid.layout, fit: P.grid.fit, items: mids.map(newItem) };
}

function maybeRestoreAutosave(file) {
  const saved = store.get(AUTOSAVE_PREFIX + file.name + '|' + file.size);
  if (!saved) return;
  try {
    const data = JSON.parse(saved);
    const p = data.project;
    const n = (p.subtitles || []).length + (p.comments || []).length;
    if (n && confirm(`找到這支影片上次的編輯內容（${new Date(data.savedAt).toLocaleString()}，${n} 個字幕 / 註解）。\n要還原嗎？`)) {
      P = p;
      normalizeProject();
      undoStack.length = 0; redoStack.length = 0;
      lastSnap = JSON.stringify(P);
    }
  } catch { /* ignore */ }
}

function updateEmptyStage() {
  const big = $('#stageEmpty .big');
  const miss = missingMedia();
  if (P.media.length && miss.length === P.media.length) big.textContent = `請開啟影片：${miss.map(m => m.name).join('、')}`;
  else big.textContent = '加入影片或圖片開始編輯';
  $('#stageEmpty').hidden = ready();
}

/** 開啟專案時，已經開啟的影片檔依檔名與大小自動對應 */
function relinkLoadedFiles() {
  const pool = [...S.files.values()];
  const map = new Map();
  for (const m of P.media) {
    const i = pool.findIndex(rt => rt.file.name === m.name && rt.file.size === m.size);
    if (i >= 0) map.set(m.id, pool.splice(i, 1)[0]);
  }
  for (const rt of pool) URL.revokeObjectURL(rt.url);
  S.files = map;
}

async function openProjectFile(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data || data.app !== 'mlsub-editor') throw new Error('這不是本程式的專案檔');
    commit();
    player.pause();
    if (undoStack.length || JSON.stringify(P) !== JSON.stringify(newProject())) undoStack.push(lastSnap);
    P = data;
    normalizeProject();
    relinkLoadedFiles();
    afterProjectReplaced();
    lastSnap = JSON.stringify(P);
    S.dirty = false;
    S.projectHandle = null;
    $('#saveState').textContent = '已開啟專案';
    updateUndoButtons();
    updateEmptyStage();
    layoutStage();
    zoomFit();
    queuePeaks();
    const miss = missingMedia();
    if (miss.length) toast(`專案已載入，請用「加入影片」開啟：${miss.map(m => m.name).join('、')}`);
  } catch (err) {
    toast('無法開啟專案：' + err.message, true);
  }
}

async function saveProject() {
  commit();
  const json = JSON.stringify(P, null, 1);
  const name = baseName() + '.project.json';
  try {
    if (window.showSaveFilePicker) {
      if (!S.projectHandle) {
        S.projectHandle = await window.showSaveFilePicker({
          suggestedName: name,
          types: [{ description: '字幕專案', accept: { 'application/json': ['.json'] } }],
        });
      }
      const w = await S.projectHandle.createWritable();
      await w.write(json);
      await w.close();
    } else {
      download(new Blob([json], { type: 'application/json' }), name);
    }
    S.dirty = false;
    $('#saveState').textContent = '已儲存 ' + new Date().toLocaleTimeString();
    toast('專案已儲存');
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    S.projectHandle = null;
    download(new Blob([json], { type: 'application/json' }), name);
    S.dirty = false;
  }
}

// =====================================================================
// 素材面板：影片素材、段落（單一畫面 / 多窗格）
// =====================================================================
const mediaById = id => P.media.find(m => m.id === id);
const segById = id => P.segments.find(g => g.id === id);

function renderMediaPanel() {
  const multi = P.segments.some(g => g.items.length > 1);
  $('#gridSettings').hidden = !multi;
  $('#gridGap').value = P.grid.gap;
  $('#gridGap').nextElementSibling.textContent = P.grid.gap + '%';
  $('#gridBg').value = P.grid.bg;
  const { W, H } = outputSize();
  $('#canvasPreset').innerHTML = CANVAS_PRESETS.map(([v, l]) =>
    `<option value="${v}">${v === 'auto' ? `自動（${W}×${H}${multi ? '' : '，依第一支影片'}）` : l}</option>`).join('');
  $('#canvasPreset').value = P.canvas.preset;

  // 影片素材
  $('#mediaList').innerHTML = P.media.length ? P.media.map(m => {
    const missing = !S.files.has(m.id);
    const uses = P.segments.filter(g => g.items.some(it => it.mid === m.id)).length;
    const img = isImageMedia(m);
    return `<div class="media-card${missing ? ' missing' : ''}" data-id="${m.id}">
      <div class="mc-head">
        <span class="mc-name" title="${escapeHtml(m.name)}">${img ? '🖼 ' : ''}${escapeHtml(m.name)}</span>
        <span class="muted mono">${img ? `${m.w}×${m.h}` : fmtTime(m.duration, false)}</span>
        <button data-m="newSeg" title="用這個檔案在最後面新增一個段落">＋ 新段落</button>
        <button data-m="del" class="danger" title="從專案移除（所有段落中的這個檔案都會移除）">✕</button>
      </div>
      ${missing ? `<div class="mc-warn">⚠ 尚未開啟這個檔案 <button data-m="relink">開啟檔案</button></div>` : ''}
      ${img ? `<div class="mc-row"><span class="muted small">圖片・用在 ${uses} 段</span></div>` : `<div class="mc-row"><span class="muted">音量</span>
        <div class="range"><input type="range" data-m="volume" min="0" max="200" step="5" value="${m.volume ?? 100}"><output>${m.volume ?? 100}%</output></div>
        <span class="muted small">用在 ${uses} 段</span></div>`}
    </div>`;
  }).join('') : '<p class="hint">還沒有素材。按「＋ 加入影片 / 圖片」，可以一次選多個。</p>';

  // 圖片共用設定
  const hasImg = P.media.some(isImageMedia);
  $('#imgSettings').hidden = !hasImg;
  if (hasImg) {
    if (document.activeElement !== $('#imgDur')) $('#imgDur').value = P.slide.dur;
    $('#imgMotion').innerHTML = IMG_MOTIONS.map(([v, l]) => `<option value="${v}"${P.slide.motion === v ? ' selected' : ''}>${l}</option>`).join('');
    $('#imgFit').innerHTML = IMG_FITS.map(([v, l]) => `<option value="${v}"${P.slide.fit === v ? ' selected' : ''}>${l}</option>`).join('');
  }

  // 段落
  const mediaOpts = P.media.map(m => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('');
  $('#segList').innerHTML = P.segments.map((g, i) => {
    const sg = S.segs.find(x => x.id === g.id);
    const n = g.items.length;
    const sel = S.selSeg === g.id;
    const items = g.items.map(it => {
      const m = mediaById(it.mid);
      const len = m ? itemLen(it, m) : 0;
      const img = isImageMedia(m);
      const times = img
        ? `<label>顯示<input data-s="len" class="mono" size="5" value="${+len.toFixed(2)}"> 秒</label>
          ${n > 1 ? `<label>延後出現<input data-s="offset" class="mono" value="${fmtTime(it.offset)}"></label>` : ''}
          <label>動態<select data-s="motion">${IMG_MOTIONS.map(([v, l]) => `<option value="${v}"${(it.motion || 'none') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          ${n === 1 ? `<label>畫面<select data-s="ifit">${IMG_FITS.map(([v, l]) => `<option value="${v}"${(it.fit || P.slide.fit) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}`
        : `<label>從影片第<input data-s="in" class="mono" value="${fmtTime(it.in)}"></label>
          <label>長度<input data-s="len" class="mono" value="${it.len == null ? '到結尾' : fmtTime(len)}" title="輸入時間，或清空 = 播到影片結尾"></label>
          ${n > 1 ? `<label>延後出現<input data-s="offset" class="mono" value="${fmtTime(it.offset)}"></label>` : ''}`;
      return `<div class="seg-item" data-item="${it.id}">
        <div class="mc-row"><span class="mc-name" title="${escapeHtml(m ? m.name : '')}">${S.files.has(it.mid) ? '' : '⚠ '}${img ? '🖼 ' : ''}${escapeHtml(m ? m.name : '?')}</span>
          <span class="muted mono">${fmtTime(len, false)}</span>
          ${n > 1 ? '<button data-s="rmItem" title="從這個段落移除">✕</button>' : ''}</div>
        <div class="seg-times">${times}</div>
      </div>`;
    }).join('');
    return `<div class="seg-card${sel ? ' sel' : ''}" data-seg="${g.id}">
      <div class="mc-head">
        <span class="seg-no">段落 ${i + 1}</span>
        <span class="seg-kind">${n > 1 ? `多窗格 ×${n}` : '單一畫面'}</span>
        <span class="spacer"></span>
        <button data-s="up" title="往前移"${i === 0 ? ' disabled' : ''}>↑</button>
        <button data-s="down" title="往後移"${i === P.segments.length - 1 ? ' disabled' : ''}>↓</button>
        <button data-s="merge" title="和上一段合併成同一個畫面（多窗格）"${i === 0 ? ' disabled' : ''}>⤒ 合併</button>
        <button data-s="del" class="danger" title="刪除這個段落">✕</button>
      </div>
      <div class="seg-range muted mono">${sg ? `時間軸 ${fmtTime(sg.start)} – ${fmtTime(sg.end)}（${sg.dur.toFixed(1)} 秒）` : ''}</div>
      ${n > 1 ? `<div class="mc-row"><span class="muted">版面</span>
        <select data-s="layout">${GRID_LAYOUTS.map(([v, l]) => `<option value="${v}"${g.layout === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <select data-s="fit" title="畫面填法"><option value="cover"${g.fit === 'cover' ? ' selected' : ''}>填滿（裁切）</option><option value="contain"${g.fit === 'contain' ? ' selected' : ''}>完整顯示</option></select></div>` : ''}
      ${items}
      <div class="mc-row"><select data-s="addItem" class="seg-add"><option value="">＋ 再放一個影片或圖片到這個段落（變成多窗格）…</option>${mediaOpts}</select></div>
    </div>`;
  }).join('');
}

function selectSegment(id, { scroll = true } = {}) {
  S.selSeg = id;
  showTab('media');
  renderMediaPanel();
  renderTimeline();
  const card = document.querySelector(`.seg-card[data-seg="${id}"]`);
  if (card && scroll) card.scrollIntoView({ block: 'nearest' });
}

/** 段落或影片變動後重算，並讓字幕等跟著所屬段落移動 */
function afterMediaChange(route) {
  computeLayers();
  remapTimed(route);
  segSnapshot();
  if (S.selSeg && !segById(S.selSeg)) S.selSeg = null;
  syncMediaElements();
  commit();
  layoutStage();
  renderAll();
  if (player.currentTime > S.duration) player.currentTime = S.duration;
}

function moveSegment(i, j) {
  if (j < 0 || j >= P.segments.length) return;
  commit();
  [P.segments[i], P.segments[j]] = [P.segments[j], P.segments[i]];
  afterMediaChange();
}

function removeSegment(id) {
  const sg = S.segs.find(x => x.id === id);
  const n = sg ? countInSeg(sg) : 0;
  if (!confirm('要刪除這個段落嗎？' + (n ? `\n段落範圍內的 ${n} 個字幕 / 註解 / 音效也會一起刪除。` : '') + '\n（可以用「復原」找回）')) return;
  commit();
  P.segments = P.segments.filter(g => g.id !== id);
  afterMediaChange();
}

/** 和上一段合併成同一個畫面 */
function mergeWithPrev(i) {
  const a = P.segments[i - 1], b = P.segments[i];
  if (!a || !b) return;
  commit();
  for (const it of b.items) a.items.push(it);
  P.segments.splice(i, 1);
  S.selSeg = a.id;
  afterMediaChange((sid, r) => [sid === b.id ? a.id : sid, r]);
  toast(`段落 ${i} 現在有 ${a.items.length} 個窗格，可以在段落卡片上選版面`);
}

/** 在播放頭位置把段落切成兩段 */
function splitSegment() {
  if (!ready()) return;
  const T = player.currentTime;
  const sg = S.segs.find(g => T > g.start + 0.05 && T < g.end - 0.05);
  if (!sg) return toast('請把播放頭移到某個段落的中間再分割');
  const x = T - sg.start;
  const g = sg.g;
  const first = [], second = [];
  for (const it of g.items) {
    const m = mediaById(it.mid);
    const len = itemLen(it, m), o = it.offset || 0;
    if (o + len <= x + 1e-6) first.push(it);
    else if (o >= x - 1e-6) second.push(Object.assign({}, it, { id: newId('i'), offset: o - x }));
    else {
      first.push(Object.assign({}, it, { len: x - o }));
      second.push(Object.assign({}, it, { id: newId('i'), in: (it.in || 0) + (x - o), len: it.len == null ? null : len - (x - o), offset: 0 }));
    }
  }
  commit();
  g.items = first;
  const g2 = { id: newId('g'), layout: g.layout, fit: g.fit, items: second };
  P.segments.splice(P.segments.indexOf(g) + 1, 0, g2);
  S.selSeg = g2.id;
  afterMediaChange((sid, r) => (sid === g.id && r >= x - 1e-6 ? [g2.id, r - x] : [sid, r]));
  toast(`已在 ${fmtTime(T)} 分割成兩個段落`);
}

function removeMedia(id) {
  const m = mediaById(id);
  if (!m) return;
  const gone = S.segs.filter(sg => sg.g.items.every(it => it.mid === id));
  const n = gone.reduce((a, sg) => a + countInSeg(sg), 0);
  if (!confirm(`要從專案移除「${m.name}」嗎？` + (n ? `\n只有這支影片的段落會刪除，範圍內的 ${n} 個字幕 / 註解 / 音效也會一起刪除。` : '') + '\n（可以用「復原」找回）')) return;
  commit();
  for (const g of P.segments) g.items = g.items.filter(it => it.mid !== id);
  P.segments = P.segments.filter(g => g.items.length);
  P.media.splice(P.media.indexOf(m), 1);
  afterMediaChange();
}

$('#mediaList').addEventListener('click', e => {
  const card = e.target.closest('.media-card');
  const b = e.target.closest('button[data-m]');
  if (!card || !b) return;
  const id = card.dataset.id;
  switch (b.dataset.m) {
    case 'newSeg': {
      commit();
      const g = newSegment([id]);
      P.segments.push(g);
      S.selSeg = g.id;
      afterMediaChange();
      toast('已在最後面新增段落，可用 ↑ ↓ 調整位置');
      break;
    }
    case 'del': removeMedia(id); break;
    case 'relink': S.relinkId = id; $('#videoInput').multiple = false; $('#videoInput').click(); break;
  }
});
$('#mediaList').addEventListener('input', e => {
  const card = e.target.closest('.media-card');
  const m = card && mediaById(card.dataset.id);
  if (!m || e.target.dataset.m !== 'volume') return;
  m.volume = parseInt(e.target.value, 10);
  e.target.nextElementSibling.textContent = m.volume + '%';
  syncLayers(false);
  drawWave();
  commitSoon();
});

$('#segList').addEventListener('click', e => {
  const card = e.target.closest('.seg-card');
  if (!card) return;
  const id = card.dataset.seg;
  const i = P.segments.findIndex(g => g.id === id);
  const b = e.target.closest('button[data-s]');
  if (!b) {
    if (e.target.closest('input, select')) return;
    if (S.selSeg !== id) {
      selectSegment(id, { scroll: false });
      const sg = S.segs.find(x => x.id === id);
      if (sg && (player.currentTime < sg.start || player.currentTime >= sg.end)) seek(sg.start + 0.001);
    }
    return;
  }
  switch (b.dataset.s) {
    case 'up': moveSegment(i, i - 1); break;
    case 'down': moveSegment(i, i + 1); break;
    case 'merge': mergeWithPrev(i); break;
    case 'del': removeSegment(id); break;
    case 'rmItem': {
      const itId = b.closest('.seg-item').dataset.item;
      commit();
      P.segments[i].items = P.segments[i].items.filter(it => it.id !== itId);
      afterMediaChange();
      break;
    }
  }
});
$('#segList').addEventListener('change', e => {
  const el = e.target;
  const card = el.closest('.seg-card');
  const g = card && segById(card.dataset.seg);
  if (!g || !el.dataset.s) return;
  const k = el.dataset.s;
  if (k === 'layout' || k === 'fit') { commit(); g[k] = el.value; afterMediaChange(); return; }
  if (k === 'addItem') {
    if (!el.value) return;
    commit();
    g.items.push(newItem(el.value));
    if (g.items.length === 2 && g.layout === 'grid') g.layout = P.grid.layout;
    S.selSeg = g.id;
    afterMediaChange();
    return;
  }
  const it = g.items.find(x => x.id === el.closest('.seg-item').dataset.item);
  const m = it && mediaById(it.mid);
  if (!m) return;
  if (k === 'motion' || k === 'ifit') {
    commit();
    it[k === 'ifit' ? 'fit' : 'motion'] = el.value;
    afterMediaChange();
    return;
  }
  const v = el.value.trim();
  let t = parseTime(v);
  if (isImageMedia(m) && k === 'len') {
    if (!Number.isFinite(t) || t <= 0) { renderMediaPanel(); return toast('請輸入秒數，例如 5 或 2.5', true); }
    commit();
    it.len = Math.max(MIN_LEN, Math.round(t * 1000) / 1000);
    afterMediaChange();
    return;
  }
  if (k === 'len' && (!v || v === '到結尾')) t = null;
  else if (!Number.isFinite(t) || t < 0) { renderMediaPanel(); return toast('時間格式例如 00:05.000', true); }
  commit();
  if (k === 'in') {
    it.in = clamp(t, 0, Math.max(0, m.duration - MIN_LEN));
    if (it.len != null) it.len = Math.min(it.len, m.duration - it.in);
  } else if (k === 'len') {
    it.len = t == null || t >= m.duration - it.in - 1e-3 ? null : Math.max(MIN_LEN, t);
  } else if (k === 'offset') it.offset = t;
  afterMediaChange();
});

$('#gridGap').addEventListener('input', e => {
  P.grid.gap = parseFloat(e.target.value);
  e.target.nextElementSibling.textContent = P.grid.gap + '%';
  computeLayers(); syncMediaElements(); requestRender(); commitSoon();
});
$('#gridBg').addEventListener('input', e => { P.grid.bg = e.target.value; syncLayers(false); commitSoon(); });
$('#canvasPreset').addEventListener('change', e => { P.canvas.preset = e.target.value; afterMediaChange(); });
$('#addMediaBtn').addEventListener('click', () => $('#videoInput').click());

// 圖片共用設定：新圖片的預設值，也可以一次套用到所有圖片
const imageItems = () => P.segments.flatMap(g => g.items.filter(it => isImageMedia(mediaById(it.mid))));
$('#imgDur').addEventListener('change', e => {
  const v = parseFloat(e.target.value);
  if (!(v > 0)) { e.target.value = P.slide.dur; return toast('請輸入秒數，例如 5', true); }
  P.slide.dur = Math.max(MIN_LEN, Math.round(v * 100) / 100);
  commitSoon();
});
$('#imgMotion').addEventListener('change', e => { P.slide.motion = e.target.value; commitSoon(); });
$('#imgFit').addEventListener('change', e => { P.slide.fit = e.target.value; commitSoon(); });
$('#imgSettings').addEventListener('click', e => {
  const b = e.target.closest('button[data-img]');
  if (!b) return;
  const items = imageItems();
  if (!items.length) return toast('段落裡還沒有圖片', true);
  if (b.dataset.img === 'music') return fitImagesToMusic();
  commit();
  for (const it of items) {
    if (b.dataset.img === 'dur') it.len = P.slide.dur;
    else if (b.dataset.img === 'motion') it.motion = P.slide.motion;
    else if (b.dataset.img === 'fit') it.fit = P.slide.fit;
  }
  afterMediaChange();
  toast(`已套用到 ${items.length} 張圖片`);
});

/** 讓只有一張圖片的段落平均分配時間，使整支影片剛好等於配樂的長度 */
function fitImagesToMusic() {
  const solo = S.segs.filter(sg => sg.n === 1 && isImageMedia(mediaById(sg.g.items[0].mid)));
  if (!solo.length) return toast('沒有「單張圖片」的段落可以調整', true);
  // 預設目標：配樂本身的長度（循環的配樂只算一輪）
  let target = 0;
  for (const a of P.audio) {
    const natural = a.loop ? Math.max(0, (a.srcDur || 0) - (a.in || 0)) : a.end - a.start;
    target = Math.max(target, a.start + natural);
  }
  const ans = prompt(`要讓整支影片的長度變成幾秒？\n（單張圖片的段落會平均分配時間，影片段落不變）`, target ? target.toFixed(1) : S.duration.toFixed(1));
  if (ans == null) return;
  const total = parseTime(ans);
  if (!Number.isFinite(total) || total <= 0) return toast('請輸入秒數，例如 95 或 01:35', true);
  const fixed = S.duration - solo.reduce((a, sg) => a + sg.dur, 0);
  const each = (total - fixed) / solo.length;
  if (each < 0.5) return toast(`時間不夠：扣掉影片段落後，每張圖片只剩 ${Math.max(0, each).toFixed(2)} 秒`, true);
  commit();
  for (const sg of solo) sg.g.items[0].len = Math.round(each * 1000) / 1000;
  afterMediaChange();
  toast(`已調整 ${solo.length} 張圖片，每張 ${each.toFixed(2)} 秒，總長 ${fmtTime(S.duration, false)}`);
}
$('#splitSegBtn').addEventListener('click', splitSegment);
$('#splitBtn').addEventListener('click', splitSegment);

// =====================================================================
// 音樂 / 音效：資料、匯入、內建素材庫
// =====================================================================
const SOUNDS = window.MLSUB_SOUNDS || { list: [], render: () => Promise.reject(new Error('sounds.js missing')) };
const AUDIO_FILE_RE = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba|wma|aif|aiff)$/i;
const isAudioFile = f => f.type.startsWith('audio/') || AUDIO_FILE_RE.test(f.name);
const audioCache = new Map();       // 'f:名稱|大小' 或 'g:內建代碼' → { buffer, peaks, peaksMax }
const genPending = new Set();
const clipKey = a => a.src === 'gen' ? 'g:' + a.gen : 'f:' + a.name + '|' + a.size;
const clipBuf = a => (audioCache.get(clipKey(a)) || {}).buffer || null;
const missingAudio = () => P.audio.filter(a => a.src === 'file' && !audioCache.has(clipKey(a)));

function bufferPeaks(buf) {
  const n = Math.ceil(buf.duration * WAVE_RATE) + 1;
  const peaks = new Float32Array(n);
  const step = buf.sampleRate / WAVE_RATE;
  for (let ch = 0; ch < Math.min(2, buf.numberOfChannels); ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i += 2) {
      const v = Math.abs(d[i]);
      const k = Math.floor(i / step);
      if (v > peaks[k]) peaks[k] = v;
    }
  }
  return { peaks, peaksMax: percentileMax(peaks) };
}

function cacheBuffer(key, buffer) {
  audioCache.set(key, Object.assign({ buffer }, bufferPeaks(buffer)));
}

/** 解碼成 48kHz 的 AudioBuffer；瀏覽器不支援的格式再用 Mediabunny 試一次 */
async function decodeAudioFile(file) {
  try {
    const oc = new OfflineAudioContext(2, 1, 48000);
    return await oc.decodeAudioData(await file.arrayBuffer());
  } catch (err) {
    if (!MB) throw err;
    const input = new MB.Input({ source: new MB.BlobSource(file), formats: MB.ALL_FORMATS });
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) throw new Error('找不到可以解碼的聲音');
    const chunks = [[], []];
    let rate = track.sampleRate, total = 0;
    for await (const smp of new MB.AudioSampleSink(track).samples()) {
      rate = smp.sampleRate;
      const n = smp.numberOfFrames;
      for (let ch = 0; ch < 2; ch++) {
        const d = new Float32Array(n);
        smp.copyTo(d, { planeIndex: Math.min(ch, smp.numberOfChannels - 1), format: 'f32-planar' });
        chunks[ch].push(d);
      }
      total += n;
      smp.close();
    }
    if (!total) throw new Error('沒有聲音');
    const outLen = Math.max(1, Math.round(total * 48000 / rate));
    const buf = new AudioBuffer({ numberOfChannels: 2, length: outLen, sampleRate: 48000 });
    for (let ch = 0; ch < 2; ch++) {
      const src = new Float32Array(total);
      let o = 0;
      for (const c of chunks[ch]) { src.set(c, o); o += c.length; }
      const dst = buf.getChannelData(ch);
      const k = rate / 48000;
      for (let i = 0; i < outLen; i++) {
        const pos = i * k, i0 = Math.floor(pos), i1 = Math.min(total - 1, i0 + 1);
        dst[i] = src[i0] + (src[i1] - src[i0]) * (pos - i0);
      }
    }
    return buf;
  }
}

function newClip(fields) {
  const start = clamp(player.currentTime >= S.duration - 0.5 ? 0 : player.currentTime, 0, S.duration);
  const c = Object.assign({ id: newId('a'), in: 0, volume: 100, fadeIn: 0, fadeOut: 0, loop: false, start }, fields);
  if (c.end == null) c.end = Math.min(S.duration, start + (c.loop ? S.duration : c.srcDur));
  if (c.end - c.start < MIN_LEN) { c.start = 0; c.end = Math.min(S.duration, c.loop ? S.duration : c.srcDur); }
  return c;
}

/** 匯入音樂 / 音檔（也可以是影片檔，只取聲音）。已在專案中但尚未開啟的會自動對應 */
async function addAudioFiles(fileList) {
  const files = Array.from(fileList);
  if (!files.length) return;
  if (!ready()) return toast('請先加入影片，再加入音樂');
  commit();
  let added = 0, relinked = 0;
  for (const f of files) {
    const key = 'f:' + f.name + '|' + f.size;
    if (!audioCache.has(key)) {
      toast(`讀取「${f.name}」…`);
      try {
        cacheBuffer(key, await decodeAudioFile(f));
      } catch (err) {
        console.warn(err);
        toast(`無法讀取「${f.name}」的聲音：瀏覽器不支援這個格式，建議轉成 MP3 或 WAV。`, true);
        continue;
      }
    }
    const waiting = P.audio.filter(a => clipKey(a) === key);
    if (waiting.length && S.relinkAudio) { relinked += waiting.length; continue; }
    const buf = audioCache.get(key).buffer;
    const longer = buf.duration > S.duration - player.currentTime;
    const c = newClip({ src: 'file', name: f.name, size: f.size, srcDur: buf.duration, fadeOut: longer ? 2 : 0 });
    P.audio.push(c);
    S.sel = { kind: 'aud', id: c.id };
    added++;
  }
  S.relinkAudio = false;
  sortItems();
  afterAudioChange();
  showTab('audio');
  if (added) toast(`已加入 ${added} 個音軌` + (relinked ? `，重新連結 ${relinked} 個` : ''));
  else if (relinked) toast(`已重新連結 ${relinked} 個音軌`);
}

async function genBuffer(key) {
  const ck = 'g:' + key;
  if (audioCache.has(ck)) return audioCache.get(ck).buffer;
  const buf = await SOUNDS.render(key);
  cacheBuffer(ck, buf);
  return buf;
}

/** 專案中用到的內建素材在背景產生 */
function ensureGenBuffers() {
  for (const a of P.audio) {
    if (a.src !== 'gen' || audioCache.has('g:' + a.gen) || genPending.has(a.gen)) continue;
    genPending.add(a.gen);
    genBuffer(a.gen).catch(err => console.warn(err)).finally(() => {
      genPending.delete(a.gen);
      drawWave();
      if (player._playing) scheduleClipAudio();
    });
  }
}

async function addGenSound(key) {
  if (!ready()) return toast('請先加入影片');
  const def = SOUNDS.list.find(x => x.key === key);
  if (!def) return;
  if (!audioCache.has('g:' + key)) toast(`產生「${def.label}」中…`);
  let buf;
  try { buf = await genBuffer(key); } catch (err) { console.error(err); return toast('產生音效失敗：' + err.message, true); }
  commit();
  const bgm = def.kind === 'bgm';
  const c = newClip({
    src: 'gen', gen: key, name: def.label, size: 0, srcDur: buf.duration,
    loop: bgm, volume: bgm ? 50 : 100, fadeIn: bgm ? 1 : 0, fadeOut: bgm ? 2 : 0,
  });
  if (bgm) { c.start = 0; c.end = S.duration; }
  P.audio.push(c);
  sortItems();
  S.sel = { kind: 'aud', id: c.id };
  afterAudioChange();
  toast(bgm ? `已加入配樂「${def.label}」，從頭循環到結尾（音量 50%）` : `已在 ${fmtTime(c.start)} 加入音效「${def.label}」`);
}

function afterAudioChange() {
  commit();
  renderAudioPanel();
  renderTimeline();
  if (player._playing) scheduleClipAudio();
}

// ---------- 音訊分頁 ----------
function renderLibButtons() {
  const playing = AE.audition && AE.audition.key;
  for (const b of $$('.lib-item [data-prev]')) {
    const on = playing === b.dataset.prev;
    b.textContent = on ? '■' : '▶';
    b.classList.toggle('on', on);
  }
}

function renderAudioLibrary() {
  const item = it => `<div class="lib-item" title="${escapeHtml(it.desc || '')}">
    <button data-prev="${it.key}" title="試聽">▶</button>
    <span class="lib-name">${escapeHtml(it.label)}${it.desc ? `<small>${escapeHtml(it.desc)}</small>` : ''}</span>
    <span class="muted mono">${it.dur.toFixed(it.dur < 10 ? 1 : 0)}s</span>
    <button data-add="${it.key}">＋ 加入</button></div>`;
  $('#libBgm').innerHTML = SOUNDS.list.filter(x => x.kind === 'bgm').map(item).join('');
  $('#libSfx').innerHTML = SOUNDS.list.filter(x => x.kind === 'sfx').map(item).join('');
}

function renderAudioPanel() {
  const ov = $('#origVol');
  ov.value = P.mix.orig;
  ov.nextElementSibling.textContent = P.mix.orig + '%';
  $('#muteOrigBtn').textContent = P.mix.orig > 0 ? '🔇 原音全部靜音' : '🔊 恢復原音';

  const it = S.sel && S.sel.kind === 'aud' ? selectedItem() : null;
  $('#audEditor').innerHTML = it ? editorHtml('aud', it)
    : `<p class="hint empty-hint">${P.audio.length ? '點選下方清單或時間軸「音樂」列的方塊來調整。' : '還沒有音樂或音效。'}</p>`;
  const miss = missingAudio();
  $('#audMissing').hidden = !miss.length;
  $('#audMissing').innerHTML = miss.length
    ? `⚠ 尚未開啟的音檔：${[...new Set(miss.map(a => a.name))].map(escapeHtml).join('、')} <button id="relinkAudioBtn">開啟檔案</button>` : '';
  $('#audList').innerHTML = P.audio.map((a, i) => {
    const isSel = S.sel && S.sel.kind === 'aud' && S.sel.id === a.id;
    const missing = a.src === 'file' && !audioCache.has(clipKey(a));
    return `<li data-kind="aud" data-id="${a.id}" class="${isSel ? 'sel' : ''}">
      <span class="t">${i + 1}<br>${fmtTime(a.start)}</span>
      <span class="x">${missing ? '⚠ ' : a.src === 'gen' ? '♪ ' : '🎵 '}${escapeHtml(a.name)}${a.loop ? ' 🔁' : ''}</span>
      <span class="miss">${a.volume}%・${(a.end - a.start).toFixed(1)}s</span></li>`;
  }).join('');
}

$('#tab-audio').addEventListener('click', e => {
  const prev = e.target.closest('[data-prev]');
  if (prev) {
    const key = prev.dataset.prev;
    genBuffer(key).then(buf => audition(buf, key)).catch(err => toast('產生音效失敗：' + err.message, true));
    return;
  }
  const add = e.target.closest('[data-add]');
  if (add) return addGenSound(add.dataset.add);
  if (e.target.closest('#relinkAudioBtn')) { S.relinkAudio = true; $('#audioInput').click(); return; }
  const li = e.target.closest('#audList li');
  if (li) {
    const a = findItem('aud', li.dataset.id);
    select('aud', li.dataset.id, { seek: false });
    if (a) seek(a.start + 0.001);
  }
});
$('#origVol').addEventListener('input', e => {
  P.mix.orig = parseInt(e.target.value, 10);
  e.target.nextElementSibling.textContent = P.mix.orig + '%';
  $('#muteOrigBtn').textContent = P.mix.orig > 0 ? '🔇 原音全部靜音' : '🔊 恢復原音';
  syncLayers(false);
  drawWave();
  commitSoon();
});
$('#muteOrigBtn').addEventListener('click', () => {
  P.mix.orig = P.mix.orig > 0 ? 0 : 100;
  commit();
  renderAudioPanel();
  syncLayers(false);
  drawWave();
});
$('#addAudioBtn').addEventListener('click', () => $('#audioInput').click());
$('#audioInput').addEventListener('change', e => { addAudioFiles(e.target.files); e.target.value = ''; });

// =====================================================================
// 特效分頁：淡入淡出、轉場、濾鏡
// =====================================================================
function renderFxPanel() {
  for (const el of $$('[data-fx]')) {
    el.value = P.fx[el.dataset.fx];
    const out = el.nextElementSibling;
    if (out && out.tagName === 'OUTPUT') out.textContent = P.fx[el.dataset.fx] + ' 秒';
  }
  $('#transBox').classList.toggle('disabled', S.segs.length < 2);
  $('#transHint').textContent = S.segs.length < 2 ? '有兩個以上的段落才會有轉場（轉場用在段落與段落之間）。'
    : P.fx.trans === 'cross' ? '交叉淡化：每一段開頭的這段時間，上一段的最後畫面會慢慢變成這一段（適合照片幻燈片；影片的話上一段會停在最後一格）。'
    : '轉場用在段落與段落之間。';
  $('#lookList').innerHTML = P.media.length ? P.media.map((m, i) => `<div class="media-card look-card" data-id="${m.id}">
      <div class="mc-head"><span class="mc-idx">${i + 1}</span><span class="mc-name" title="${escapeHtml(m.name)}">${escapeHtml(m.name)}</span></div>
      <div class="mc-row"><span class="muted">濾鏡</span><select data-l="look">${LOOKS.map(([k, l]) => `<option value="${k}"${m.look === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
        ${P.media.length > 1 ? '<button data-l="all" title="把這支影片的濾鏡與調整套用到所有影片">套用到全部</button>' : ''}</div>
      ${[['bright', '亮度'], ['contrast', '對比'], ['sat', '飽和度']].map(([k, l]) =>
        `<div class="mc-row"><span class="muted">${l}</span><div class="range"><input type="range" data-l="${k}" min="50" max="150" step="1" value="${m[k]}"><output>${m[k]}%</output></div></div>`).join('')}
    </div>`).join('') : '<p class="hint">加入影片後可以為每支影片套用濾鏡。</p>';
}

$('#tab-fx').addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.fx) {
    const k = el.dataset.fx;
    P.fx[k] = el.tagName === 'SELECT' ? el.value : parseFloat(el.value);
    const out = el.nextElementSibling;
    if (out && out.tagName === 'OUTPUT') out.textContent = P.fx[k] + ' 秒';
    if (k === 'trans') renderFxPanel();
    syncLayers(true);
    requestRender();
    commitSoon();
    return;
  }
  const card = el.closest('.look-card');
  const m = card && P.media.find(x => x.id === card.dataset.id);
  if (!m || !el.dataset.l) return;
  if (el.dataset.l === 'look') m.look = el.value;
  else {
    m[el.dataset.l] = parseInt(el.value, 10);
    el.nextElementSibling.textContent = m[el.dataset.l] + '%';
  }
  syncMediaElements();
  commitSoon();
});
$('#tab-fx').addEventListener('click', e => {
  const b = e.target.closest('button[data-l="all"]');
  if (!b) return;
  const m = P.media.find(x => x.id === b.closest('.look-card').dataset.id);
  if (!m) return;
  for (const o of P.media) Object.assign(o, { look: m.look, bright: m.bright, contrast: m.contrast, sat: m.sat });
  commit();
  syncMediaElements();
  renderFxPanel();
  toast('已套用到所有影片');
});

// =====================================================================
// 字型：匯入的字型存在這台電腦的瀏覽器（IndexedDB），下次開啟還在
// =====================================================================
const fontDB = {
  open() {
    if (!this._p) {
      this._p = new Promise((res, rej) => {
        const r = indexedDB.open('mlsub-editor', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('fonts', { keyPath: 'family' });
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return this._p;
  },
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('fonts', mode);
      const req = fn(t.objectStore('fonts'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  },
  all() { return this.tx('readonly', st => st.getAll()); },
  put(rec) { return this.tx('readwrite', st => st.put(rec)); },
  del(family) { return this.tx('readwrite', st => st.delete(family)); },
};

async function registerFont(family, data) {
  const ff = new FontFace(family, data);
  await ff.load();
  const old = userFonts.get(family);
  if (old) document.fonts.delete(old);
  document.fonts.add(ff);
  userFonts.set(family, ff);
}

async function loadStoredFonts() {
  try {
    for (const rec of await fontDB.all() || []) await registerFont(rec.family, rec.data).catch(() => {});
  } catch { /* IndexedDB 無法使用 */ }
  renderFontUI();
  requestRender();
}

async function importFontFiles(fileList) {
  let last = null;
  for (const f of Array.from(fileList)) {
    const family = f.name.replace(/\.(ttf|otf|woff2?)$/i, '').trim() || 'MyFont';
    const data = await f.arrayBuffer();
    try {
      await registerFont(family, data);
    } catch {
      toast(`無法讀取字型「${f.name}」，請使用 TTF、OTF 或 WOFF 檔。`, true);
      continue;
    }
    last = family;
    try { await fontDB.put({ family, name: f.name, data }); }
    catch { toast('字型只在這次開啟時有效（瀏覽器不允許儲存）', true); }
  }
  if (!last) return;
  renderFontUI();
  requestRender();
  toast(`已匯入字型「${last}」，可在下方選單選用`);
}

function fontOptions(cur, withInherit) {
  cur = cur || '';
  const opt = (v, l) => `<option value="${escapeHtml(v)}"${v === cur ? ' selected' : ''}>${escapeHtml(l)}</option>`;
  let h = withInherit ? opt('', `依樣式設定（${fontInfo(P.style.cmt.font).label}）`) : '';
  h += `<optgroup label="內建（使用電腦已安裝的字型）">` + FONT_PRESETS.map(([k, l]) => opt(k, l)).join('') + '</optgroup>';
  if (userFonts.size) h += `<optgroup label="已匯入">` + [...userFonts.keys()].map(f => opt('u:' + f, f)).join('') + '</optgroup>';
  if (cur.startsWith('u:') && !userFonts.has(cur.slice(2))) h += opt(cur, `⚠ ${cur.slice(2)}（尚未匯入）`);
  return h;
}

function renderFontUI() {
  for (const k of ['sub', 'cmt']) {
    const sel = $(`select[data-style="${k}.font"]`);
    sel.innerHTML = fontOptions(P.style[k].font, false);
    sel.value = P.style[k].font;
    const prev = $(`#fontPrev-${k}`);
    const f = fontInfo(P.style[k].font);
    prev.style.fontFamily = f.stack;
    prev.style.fontWeight = f.weight || 700;
  }
  $('#userFontList').innerHTML = [...userFonts.keys()].map(f =>
    `<li><span style="font-family:&quot;${escapeHtml(f)}&quot;">${escapeHtml(f)}　字幕 Aa 123</span><button data-delfont="${escapeHtml(f)}" class="danger" title="從這台電腦移除">✕</button></li>`).join('');
  const missing = [P.style.sub.font, P.style.cmt.font, ...P.comments.map(c => c.font)]
    .filter(k => k && k.startsWith('u:') && !userFonts.has(k.slice(2)));
  $('#fontMissing').hidden = !missing.length;
  $('#fontMissing').textContent = missing.length ? `⚠ 專案使用的字型尚未匯入：${[...new Set(missing.map(k => k.slice(2)))].join('、')}（目前以預設黑體顯示）` : '';
}

$('#importFontBtn').addEventListener('click', () => $('#fontInput').click());
$('#fontInput').addEventListener('change', e => { importFontFiles(e.target.files); e.target.value = ''; });
$('#userFontList').addEventListener('click', async e => {
  const b = e.target.closest('[data-delfont]');
  if (!b) return;
  const fam = b.dataset.delfont;
  if (!confirm(`要從這台電腦移除字型「${fam}」嗎？`)) return;
  const ff = userFonts.get(fam);
  if (ff) document.fonts.delete(ff);
  userFonts.delete(fam);
  try { await fontDB.del(fam); } catch { /* ignore */ }
  renderFontUI();
  requestRender();
});

// =====================================================================
// 音量波形（背景計算，每支影片各算一次，畫的時候依時間軸位置合成）
// =====================================================================
const WAVE_RATE = 100;
let peaksBusy = false;

async function queuePeaks() {
  if (peaksBusy || !MB) return;
  peaksBusy = true;
  try {
    for (;;) {
      const entry = [...S.files.entries()].find(([, rt]) => !rt.peaksState);
      if (!entry) break;
      await computeMediaPeaks(entry[1]);
    }
  } finally {
    peaksBusy = false;
    drawWave();
  }
}

async function computeMediaPeaks(rt) {
  rt.peaksState = 'loading';
  drawWave();
  try {
    const input = new MB.Input({ source: new MB.BlobSource(rt.file), formats: MB.ALL_FORMATS });
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) { rt.peaksState = 'none'; return; }
    const peaks = new Float32Array(Math.ceil((rt.duration || 1) * WAVE_RATE) + 1);
    rt.peaks = peaks;
    const sink = new MB.AudioSampleSink(track);
    let buf = new Float32Array(0);
    let lastDraw = performance.now();
    for await (const s of sink.samples()) {
      const n = s.numberOfFrames;
      if (buf.length < n) buf = new Float32Array(n);
      s.copyTo(buf, { planeIndex: 0, format: 'f32-planar', frameCount: n });
      const k = WAVE_RATE / s.sampleRate;
      const base = s.timestamp * WAVE_RATE;
      for (let i = 0; i < n; i += 2) {
        const idx = Math.floor(base + i * k);
        const v = Math.abs(buf[i]);
        if (idx >= 0 && idx < peaks.length && v > peaks[idx]) peaks[idx] = v;
      }
      s.close();
      if (performance.now() - lastDraw > 400) {
        lastDraw = performance.now();
        rt.peaksMax = percentileMax(peaks);
        drawWave();
      }
    }
    rt.peaksMax = percentileMax(peaks);
    rt.peaksState = 'ready';
  } catch (err) {
    console.warn('waveform failed', err);
    rt.peaksState = 'none';
  }
}

/** 用 99.5 百分位當作最大值，避免單一爆音把整體壓扁 */
function percentileMax(p) {
  const sample = [];
  for (let i = 0; i < p.length; i += Math.max(1, Math.floor(p.length / 4000))) sample.push(p[i]);
  sample.sort((a, b) => a - b);
  return Math.max(0.01, sample[Math.floor(sample.length * 0.995)] || 0.01);
}

// =====================================================================
// 時間軸
// =====================================================================
const tlScroll = $('#tlScroll');
const tlInner = $('#tlInner');
const rulerCanvas = $('#tlRuler');
const waveCanvas = $('#waveCanvas');

const timeToX = t => t * S.zoom;
const xToTime = x => x / S.zoom;

function assignLanes(items) {
  const ends = [];
  const lanes = new Map();
  for (const it of [...items].sort((a, b) => a.start - b.start)) {
    let lane = ends.findIndex(e => e <= it.start + 1e-6);
    if (lane < 0) { lane = ends.length; ends.push(0); }
    ends[lane] = it.end;
    lanes.set(it.id, lane);
  }
  return { lanes, count: Math.max(1, ends.length) };
}

function renderTimeline() {
  const width = Math.max(tlScroll.clientWidth, timeToX(S.duration) + 60);
  tlInner.style.width = width + 'px';

  const rows = [
    ['rowAud', 'aud', P.audio],
    ['rowCut', 'cut', P.cuts],
    ['rowSub', 'sub', P.subtitles],
    ['rowCmt', 'cmt', P.comments],
  ];
  for (const [rowId, kind, items] of rows) {
    const row = $('#' + rowId);
    const { lanes, count } = assignLanes(items);
    const h = count * LANE_H + 4;
    row.style.height = h + 'px';
    $(`#tlLabels .lbl[data-row="${kind}"]`).style.height = h + 'px';
    let html = '';
    for (const it of items) {
      const left = timeToX(it.start);
      const w = Math.max(3, timeToX(it.end) - left);
      const isSel = S.sel && S.sel.kind === kind && S.sel.id === it.id;
      let label, cls = '';
      if (kind === 'cut') label = '✂ 剪掉 ' + (it.end - it.start).toFixed(1) + 's';
      else if (kind === 'aud') {
        const missing = it.src === 'file' && !audioCache.has(clipKey(it));
        label = (missing ? '⚠ ' : it.src === 'gen' ? '♪ ' : '🎵 ') + it.name + (it.loop ? ' 🔁' : '') + (it.volume !== 100 ? ` ${it.volume}%` : '');
        if (missing) cls += ' missing';
        if (it.src === 'gen' && SOUNDS.list.find(x => x.key === it.gen)?.kind === 'sfx') cls += ' sfx';
      } else {
        label = itemText(it, P.display.primary) || P.languages.map(l => itemText(it, l.code)).find(Boolean) || '';
        if (!label) { label = '（空白）'; cls += ' empty'; }
        if (missingLangs(it).length && P.languages.length > 1) cls += ' incomplete';
      }
      html += `<div class="blk ${kind}${cls}${isSel ? ' sel' : ''}" data-kind="${kind}" data-id="${it.id}" ` +
        `style="left:${left}px;width:${w}px;top:${2 + lanes.get(it.id) * LANE_H}px" title="${escapeHtml(fmtTime(it.start) + ' → ' + fmtTime(it.end) + '\n' + label)}">${escapeHtml(label.replace(/\n/g, ' '))}</div>`;
    }
    row.innerHTML = html;
  }
  $('#tlLabels .lbl[data-row="wave"]').style.height = $('#rowWave').offsetHeight + 'px';

  // 素材列：每個段落一塊背景，段落中的每支影片一列
  {
    const row = $('#rowMedia');
    const lanes = Math.max(1, ...S.segs.map(g => g.n));
    const h = lanes * LANE_H + 4;
    row.style.height = h + 'px';
    $('#tlLabels .lbl[data-row="media"]').style.height = h + 'px';
    const bg = S.segs.map((sg, i) =>
      `<div class="seg-bg${S.selSeg === sg.id ? ' sel' : ''}${i % 2 ? ' alt' : ''}" style="left:${timeToX(sg.start)}px;width:${Math.max(2, timeToX(sg.dur))}px"></div>`).join('');
    row.innerHTML = bg + S.layers.map(L => {
      const missing = !S.files.has(L.m.id);
      const multi = S.segs[L.segIdx].n > 1;
      const cls = (missing ? ' missing' : '') + (S.selSeg === L.seg.id ? ' sel' : '') + (L.segIdx % 2 ? ' alt' : '') + (multi ? ' movable' : '');
      const img = isImageMedia(L.m);
      const tip = `段落 ${L.segIdx + 1}：${L.m.name}\n時間軸 ${fmtTime(L.start)} → ${fmtTime(L.start + L.dur)}\n` +
        (img ? `圖片顯示 ${+L.dur.toFixed(2)} 秒\n拖左右邊緣可以調整秒數` : `影片 ${fmtTime(L.in)} → ${fmtTime(L.in + L.dur)}\n拖左右邊緣可以修剪頭尾`) +
        (multi ? '，拖中間調整延後出現的時間' : '') + (missing ? '\n⚠ 尚未開啟這個檔案' : '');
      return `<div class="blk media${cls}${img ? ' img' : ''}" data-kind="media" data-id="${L.key}" data-seg="${L.seg.id}" style="left:${timeToX(L.start)}px;width:${Math.max(3, timeToX(L.dur))}px;top:${2 + L.lane * LANE_H}px" title="${escapeHtml(tip)}">${missing ? '⚠ ' : ''}${L.segIdx + 1}・${img ? '🖼 ' : ''}${escapeHtml(L.m.name)}</div>`;
    }).join('');
  }

  // 剪掉區段的灰色遮罩
  $('#tlShades').innerHTML = mergedCuts()
    .map(([a, b]) => `<div class="shade" style="left:${timeToX(a)}px;width:${timeToX(b) - timeToX(a)}px"></div>`)
    .join('');

  renderMark();
  drawRuler();
  drawWave();
  updatePlayhead();
}

function renderMark() {
  const m = $('#tlMark');
  const { in: a, out: b } = S.mark;
  if (a == null && b == null) { m.style.display = 'none'; return; }
  const s = a ?? 0, e = b ?? S.duration;
  m.style.display = 'block';
  m.style.left = timeToX(Math.min(s, e)) + 'px';
  m.style.width = Math.max(2, Math.abs(timeToX(e) - timeToX(s))) + 'px';
}

function sizeStickyCanvas(cv, h) {
  const w = tlScroll.clientWidth;
  const dpr = window.devicePixelRatio || 1;
  cv.style.width = w + 'px';
  cv.style.height = h + 'px';
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function drawRuler() {
  const { ctx, w, h } = sizeStickyCanvas(rulerCanvas, 24);
  const sl = tlScroll.scrollLeft;
  // 選擇合適的刻度間距
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  const major = steps.find(s => s * S.zoom >= 70) || 3600;
  const minor = major / (major >= 60 ? 6 : major >= 1 ? 5 : 2);
  ctx.fillStyle = '#9aa1ad';
  ctx.strokeStyle = '#3a4150';
  ctx.font = '11px ui-monospace, Consolas, monospace';
  ctx.textBaseline = 'top';
  const t0 = Math.floor(xToTime(sl) / minor) * minor;
  const t1 = xToTime(sl + w);
  ctx.beginPath();
  for (let t = t0; t <= t1 + minor; t += minor) {
    const x = Math.round(timeToX(t) - sl) + 0.5;
    const isMajor = Math.abs(t / major - Math.round(t / major)) < 1e-6;
    ctx.moveTo(x, isMajor ? 12 : 18);
    ctx.lineTo(x, h);
    if (isMajor && t <= S.duration + 1e-6) ctx.fillText(fmtTime(t, major < 1), x + 3, 2);
  }
  ctx.stroke();
  // 已剪掉的區段在刻度上標紅
  ctx.fillStyle = 'rgba(239,68,68,0.6)';
  for (const [a, b] of mergedCuts()) ctx.fillRect(timeToX(a) - sl, h - 3, timeToX(b - a), 3);
}

function drawWave() {
  const { ctx, w, h } = sizeStickyCanvas(waveCanvas, 40);
  const items = S.layers.map(L => ({ L, rt: S.files.get(L.m.id) })).filter(x => x.rt && x.rt.peaks);
  const clips = P.audio.map(a => ({ a, c: audioCache.get(clipKey(a)) })).filter(x => x.c && x.a.volume > 0);
  if (!items.length && !clips.length) {
    ctx.fillStyle = '#4a5163';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const states = [...S.files.values()].map(rt => rt.peaksState);
    if (states.some(x => x === 'loading' || !x)) { if (ready()) ctx.fillText('（分析聲音中…）', 8, h / 2); }
    else if (ready()) ctx.fillText('（沒有聲音軌或無法分析）', 8, h / 2);
    return;
  }
  const gmax = Math.max(0.01, ...items.map(x => x.rt.peaksMax), ...clips.map(x => x.c.peaksMax));
  const sl = tlScroll.scrollLeft;
  const mid = h / 2;
  const orig = P.mix.orig / 100;
  for (let x = 0; x < w; x++) {
    const t0 = xToTime(sl + x), t1 = xToTime(sl + x + 1);
    if (t0 > S.duration) break;
    let m = 0, mc = 0;
    for (const { a, c } of clips) {
      if (t1 <= a.start || t0 >= a.end) continue;
      const p = c.peaks, span = Math.max(1, p.length - Math.floor(a.in * WAVE_RATE));
      const l0 = Math.max(0, t0 - a.start), l1 = Math.min(a.end - a.start, t1 - a.start);
      const env = Math.max(clipEnv(a, l0), clipEnv(a, l1));
      for (let k = Math.floor(l0 * WAVE_RATE); k <= Math.floor(l1 * WAVE_RATE); k++) {
        let idx = a.loop ? k % span : k;
        idx += Math.floor(a.in * WAVE_RATE);
        if (idx < p.length && p[idx] * env > mc) mc = p[idx] * env;
      }
    }
    for (const { L, rt } of items) {
      const vol = (L.m.volume ?? 100) / 100 * orig;
      if (!vol) continue;
      const p = rt.peaks;
      const l0 = Math.max(0, t0 - L.start), l1 = Math.min(L.dur, t1 - L.start);
      if (l1 <= l0) continue;
      let a = Math.floor((L.in + l0) * WAVE_RATE);
      let b = Math.max(a + 1, Math.floor((L.in + l1) * WAVE_RATE));
      if (a >= p.length) continue;
      a = Math.max(0, a); b = Math.min(p.length, b);
      for (let i = a; i < b; i++) { const v = p[i] * vol; if (v > m) m = v; }
    }
    const v = Math.min(1, Math.sqrt(m / gmax)) * (mid - 2);
    ctx.fillStyle = '#5b8def';
    if (v > 0.3) ctx.fillRect(x, mid - v, 1, v * 2);
    const vc = Math.min(1, Math.sqrt(mc / gmax)) * (mid - 2);
    ctx.fillStyle = 'rgba(52,211,153,0.75)';
    if (vc > 0.3) ctx.fillRect(x, mid - vc, 1, vc * 2);
  }
}

function updatePlayhead() {
  const x = timeToX(player.currentTime || 0);
  $('#tlPlayhead').style.left = x + 'px';
  // 播放時讓播放頭保持在畫面中
  if (!player.paused) {
    const sl = tlScroll.scrollLeft, w = tlScroll.clientWidth;
    if (x > sl + w - 40 || x < sl) tlScroll.scrollLeft = x - 60;
  }
}

function setZoom(z, anchorTime) {
  z = clamp(z, 1, 600);
  if (z === S.zoom) return;
  const at = anchorTime ?? player.currentTime;
  // 讓錨點時間在畫面上的位置保持不動
  const screenX = clamp(timeToX(at) - tlScroll.scrollLeft, 0, tlScroll.clientWidth);
  S.zoom = z;
  renderTimeline();
  tlScroll.scrollLeft = Math.max(0, timeToX(at) - screenX);
  drawRuler();
  drawWave();
}

function zoomFit() {
  if (!S.duration) return;
  S.zoom = clamp((tlScroll.clientWidth - 70) / S.duration, 1, 600);
  renderTimeline();
  tlScroll.scrollLeft = 0;
}

tlScroll.addEventListener('scroll', () => { drawRuler(); drawWave(); });
tlScroll.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  const r = tlScroll.getBoundingClientRect();
  const t = xToTime(e.clientX - r.left + tlScroll.scrollLeft);
  setZoom(S.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), t);
}, { passive: false });

// 時間軸上的拖曳：點空白處跳轉，拖曳方塊移動，拖曳方塊邊緣調整長度
let tlDrag = null;
tlInner.addEventListener('pointerdown', e => {
  if (!ready() || e.button !== 0) return;
  const r = tlInner.getBoundingClientRect();
  const x = e.clientX - r.left;
  const blk = e.target.closest('.blk');
  if (blk && blk.dataset.kind === 'media') {
    const L = S.layers.find(v => v.key === blk.dataset.id);
    if (!L) return;
    const br = blk.getBoundingClientRect();
    const edge = Math.min(8, br.width / 4);
    const side = e.clientX - br.left < edge ? 'l' : br.right - e.clientX < edge ? 'r' : '';
    if (side || S.segs[L.segIdx].n > 1) {
      tlDrag = { mode: 'media', side: side || 'm', key: L.key, x0: x, in0: L.in, len0: L.dur, off0: L.it.offset || 0, segStart: L.segStart, moved: false };
    } else {
      tlDrag = { mode: 'seek' };
      seek(xToTime(x));
    }
    selectSegment(L.seg.id);
    tlInner.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }
  if (blk) {
    const kind = blk.dataset.kind, id = blk.dataset.id;
    const it = findItem(kind, id);
    if (!it) return;
    select(kind, id, { seek: false });
    const br = blk.getBoundingClientRect();
    const edge = Math.min(8, br.width / 4);
    const mode = e.clientX - br.left < edge ? 'l' : br.right - e.clientX < edge ? 'r' : 'm';
    tlDrag = { kind, id, mode, x0: x, s0: it.start, e0: it.end, in0: it.in || 0, moved: false };
  } else {
    tlDrag = { mode: 'seek' };
    seek(xToTime(x));
  }
  tlInner.setPointerCapture(e.pointerId);
  e.preventDefault();
});
tlInner.addEventListener('pointermove', e => {
  const r = tlInner.getBoundingClientRect();
  const x = e.clientX - r.left;
  if (!tlDrag) {
    const blk = e.target.closest('.blk');
    if (blk) {
      const br = blk.getBoundingClientRect();
      const edge = Math.min(8, br.width / 4);
      const onEdge = e.clientX - br.left < edge || br.right - e.clientX < edge;
      blk.style.cursor = onEdge ? 'ew-resize' : blk.dataset.kind !== 'media' || blk.classList.contains('movable') ? 'grab' : 'pointer';
    }
    return;
  }
  if (tlDrag.mode === 'seek') { seek(xToTime(x)); return; }
  if (tlDrag.mode === 'media') {
    const L = S.layers.find(v => v.key === tlDrag.key);
    if (!L || (Math.abs(x - tlDrag.x0) < 2 && !tlDrag.moved)) return;
    tlDrag.moved = true;
    const it = L.it, m = L.m;
    const dt = xToTime(x - tlDrag.x0);
    const r3 = v => Math.round(v * 1000) / 1000;
    if (tlDrag.side === 'm') {
      // 多窗格：調整這支影片在段落中延後多久出現
      let o = Math.max(0, tlDrag.off0 + dt);
      const abs = tlDrag.segStart + o;
      if (Math.abs(timeToX(abs) - timeToX(player.currentTime)) < 6) o = Math.max(0, player.currentTime - tlDrag.segStart);
      if (timeToX(o) < 6) o = 0;
      it.offset = r3(o);
    } else if (isImageMedia(m)) {
      // 圖片：拖右邊緣改變顯示秒數；拖左邊緣也是（往左拉變長）
      const len = tlDrag.side === 'r' ? tlDrag.len0 + dt : tlDrag.len0 - dt;
      it.len = r3(Math.max(MIN_LEN, len));
    } else if (tlDrag.side === 'r') {
      // 修剪結尾
      const full = m.duration - tlDrag.in0;
      const len = clamp(tlDrag.len0 + dt, MIN_LEN, full);
      it.len = len >= full - 1e-3 ? null : r3(len);
    } else {
      // 修剪開頭：影片從比較後面開始播，段落變短
      const d = clamp(dt, -tlDrag.in0, tlDrag.len0 - MIN_LEN);
      it.in = r3(tlDrag.in0 + d);
      const len = tlDrag.len0 - d;
      it.len = it.in + len >= m.duration - 1e-3 ? null : r3(len);
    }
    computeLayers();
    renderTimeline();
    syncLayers(true);
    requestRender();
    return;
  }
  const it = findItem(tlDrag.kind, tlDrag.id);
  if (!it) return;
  let dt = xToTime(x - tlDrag.x0);
  if (Math.abs(x - tlDrag.x0) < 2 && !tlDrag.moved) return;
  tlDrag.moved = true;
  const snap = t => (Math.abs(timeToX(t) - timeToX(player.currentTime)) < 6 ? player.currentTime : t);
  const len = tlDrag.e0 - tlDrag.s0;
  if (tlDrag.mode === 'm') {
    let s = clamp(tlDrag.s0 + dt, 0, Math.max(0, S.duration - len));
    const ss = snap(s), se = snap(s + len);
    if (ss !== s) s = ss; else if (se !== s + len) s = se - len;
    it.start = s; it.end = s + len;
  } else if (tlDrag.mode === 'l') {
    it.start = clamp(snap(tlDrag.s0 + dt), 0, it.end - MIN_LEN);
    if (tlDrag.kind === 'aud') {
      // 拖左邊緣 = 裁掉音檔開頭（聲音內容不跟著移動）
      if (!it.loop) it.start = Math.max(it.start, tlDrag.s0 - tlDrag.in0);
      it.in = Math.max(0, tlDrag.in0 + it.start - tlDrag.s0);
    }
  } else {
    it.end = clamp(snap(tlDrag.e0 + dt), it.start + MIN_LEN, S.duration);
  }
  if (tlDrag.kind === 'aud') clampClip(it);
  renderTimeline();
  updateEditorTimes();
  requestRender();
});
tlInner.addEventListener('pointerup', () => {
  if (tlDrag && tlDrag.mode === 'media') {
    if (tlDrag.moved) afterMediaChange();
  } else if (tlDrag && tlDrag.moved) {
    sortItems();
    commit();
    renderAll();
    if (tlDrag.kind === 'aud' && player._playing) scheduleClipAudio();
  }
  tlDrag = null;
});
tlInner.addEventListener('dblclick', e => {
  if (!ready() || e.target.closest('.blk')) return;
  const r = tlInner.getBoundingClientRect();
  const t = xToTime(e.clientX - r.left);
  const row = e.target.closest('.row');
  if (row && row.id === 'rowSub') addSubtitle(t);
  else if (row && row.id === 'rowCmt') addComment(t);
});

// =====================================================================
// 選取
// =====================================================================
function select(kind, id, { seek: doSeek = true, focus = false } = {}) {
  commit();
  const changed = !S.sel || S.sel.kind !== kind || S.sel.id !== id;
  S.sel = kind ? { kind, id } : null;
  const it = selectedItem();
  if (it && doSeek && (player.currentTime < it.start || player.currentTime >= it.end)) seek(it.start + 0.001);
  if (kind === 'sub' || kind === 'cmt') showTab(kind);
  if (kind === 'aud') showTab('audio');
  if (changed) renderEditor();
  renderLists();
  renderTimeline();
  requestRender();
  if (focus) focusEditorText();
  scrollListToSelection();
}

function focusEditorText(lang) {
  const card = S.sel && S.sel.kind === 'cmt' ? $('#cmtEditor') : $('#subEditor');
  const ta = lang ? card.querySelector(`textarea[data-lang="${lang}"]`) : card.querySelector('textarea');
  if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
}

function scrollListToSelection() {
  if (!S.sel) return;
  const li = document.querySelector(`.item-list li[data-id="${S.sel.id}"]`);
  if (li) li.scrollIntoView({ block: 'nearest' });
}

// =====================================================================
// 新增 / 刪除 / 調整
// =====================================================================
function addSubtitle(at = player.currentTime, { focus = true } = {}) {
  if (!ready()) return toast('請先開啟影片');
  commit();
  const next = P.subtitles.find(s => s.start > at + 0.05);
  let end = Math.min(at + DEFAULT_SUB_LEN, S.duration);
  if (next && next.start - at >= 0.5) end = Math.min(end, next.start);
  if (end - at < MIN_LEN) end = Math.min(S.duration, at + MIN_LEN);
  const sub = { id: newId('s'), start: at, end, text: {} };
  P.subtitles.push(sub);
  sortItems();
  commit();
  select('sub', sub.id, { seek: false, focus });
  return sub;
}

function addComment(at = player.currentTime) {
  if (!ready()) return toast('請先開啟影片');
  commit();
  const last = P.comments[P.comments.length - 1];
  const c = {
    id: newId('c'),
    start: at,
    end: Math.min(at + DEFAULT_CMT_LEN, S.duration),
    text: {},
    x: 0.5, y: 0.18, w: 0.42, size: 1,
    theme: last ? last.theme : 'dark',
  };
  P.comments.push(c);
  sortItems();
  commit();
  select('cmt', c.id, { seek: false, focus: true });
}

function deleteSelected() {
  const it = selectedItem();
  if (!it) return;
  const kind = S.sel.kind;
  const arr = itemsOf(kind);
  const i = arr.indexOf(it);
  arr.splice(i, 1);
  commit();
  const nxt = arr[Math.min(i, arr.length - 1)];
  S.sel = null;
  if (kind === 'aud' && player._playing) scheduleClipAudio();
  if (nxt && kind !== 'cut') select(kind, nxt.id, { seek: false });
  else renderAll();
}

function setSelectedEdge(which) {
  const it = selectedItem();
  if (!it) return toast('請先選取一個字幕或註解');
  const t = player.currentTime;
  if (which === 'start') {
    it.start = clamp(t, 0, S.duration);
    if (it.end - it.start < MIN_LEN) it.end = Math.min(S.duration, it.start + Math.max(MIN_LEN, DEFAULT_SUB_LEN));
  } else {
    it.end = clamp(t, 0, S.duration);
    if (it.end - it.start < MIN_LEN) it.start = Math.max(0, it.end - MIN_LEN);
  }
  if (S.sel.kind === 'aud') clampClip(it);
  sortItems();
  commit();
  if (S.sel.kind === 'aud') { renderAudioPanel(); if (player._playing) scheduleClipAudio(); }
  renderTimeline();
  updateEditorTimes();
  renderLists();
  requestRender();
}

function gotoCue(dir) {
  const list = P.subtitles;
  if (!list.length) return;
  const t = player.currentTime;
  let target;
  if (dir > 0) target = list.find(s => s.start > t + 0.01);
  else target = [...list].reverse().find(s => s.start < t - 0.3) || list[0];
  if (target) { select('sub', target.id, { seek: false }); seek(target.start + 0.001); }
}

function setMark(which) {
  if (!ready()) return;
  S.mark[which] = player.currentTime;
  if (S.mark.in != null && S.mark.out != null && S.mark.in > S.mark.out) {
    [S.mark.in, S.mark.out] = [S.mark.out, S.mark.in];
  }
  renderMark();
  toast(`${which === 'in' ? '入點' : '出點'}：${fmtTime(player.currentTime)}`);
}

function markRange() {
  const a = S.mark.in ?? 0, b = S.mark.out ?? S.duration;
  if (S.mark.in == null && S.mark.out == null) return null;
  return [Math.min(a, b), Math.max(a, b)];
}

function cutRange() {
  const r = markRange();
  if (!r || r[1] - r[0] < 0.05) return toast('請先用「入點 I」「出點 O」標出要剪掉的範圍');
  P.cuts.push({ id: newId('x'), start: r[0], end: r[1] });
  normalizeCuts();
  S.mark = { in: null, out: null };
  commit();
  renderAll();
  toast(`已剪掉 ${fmtTime(r[0])} – ${fmtTime(r[1])}（可在時間軸「剪輯」列選取後按 Delete 還原）`);
}

function keepRange() {
  const r = markRange();
  if (!r || r[1] - r[0] < 0.05) return toast('請先用「入點 I」「出點 O」標出要保留的範圍');
  if (r[0] > 0.01) P.cuts.push({ id: newId('x'), start: 0, end: r[0] });
  if (r[1] < S.duration - 0.01) P.cuts.push({ id: newId('x'), start: r[1], end: S.duration });
  normalizeCuts();
  S.mark = { in: null, out: null };
  commit();
  renderAll();
  toast(`只保留 ${fmtTime(r[0])} – ${fmtTime(r[1])}`);
}

function normalizeCuts() {
  P.cuts = mergedCuts().map(([a, b]) => {
    const old = P.cuts.find(c => Math.abs(c.start - a) < 1e-6 && Math.abs(c.end - b) < 1e-6);
    return old || { id: newId('x'), start: a, end: b };
  });
}

// =====================================================================
// 右側面板：編輯卡片與清單
// =====================================================================
function showTab(name) {
  for (const b of $$('#tabs button')) b.classList.toggle('on', b.dataset.tab === name);
  for (const t of $$('.tab')) t.hidden = t.id !== 'tab-' + name;
}

function renderEditor() {
  const it = selectedItem();
  const kind = S.sel && S.sel.kind;
  const empty = what => `<p class="hint empty-hint">${ready() ? `點選下方清單或時間軸上的${what}來編輯，或按「＋」新增。` : '請先開啟影片。'}</p>`;
  $('#subEditor').innerHTML = kind === 'sub' && it ? editorHtml('sub', it) : empty('字幕');
  $('#cmtEditor').innerHTML = kind === 'cmt' && it ? editorHtml('cmt', it) : empty('註解');
  if (kind === 'cut' && it) {
    $('#subEditor').innerHTML = editorHtml('cut', it);
    showTab('sub');
  }
  renderAudioPanel();
}

/** 不循環的音軌不能超過音檔本身的長度 */
function clampClip(a) {
  a.in = clamp(a.in || 0, 0, Math.max(0, a.srcDur - MIN_LEN));
  a.start = clamp(a.start, 0, Math.max(0, S.duration - MIN_LEN));
  let maxEnd = S.duration;
  if (!a.loop) maxEnd = Math.min(maxEnd, a.start + a.srcDur - a.in);
  a.end = clamp(a.end, a.start + MIN_LEN, Math.max(a.start + MIN_LEN, maxEnd));
}

function editorHtml(kind, it) {
  const idx = itemsOf(kind).indexOf(it) + 1;
  const title = kind === 'sub' ? `字幕 #${idx}` : kind === 'cmt' ? `註解 #${idx}` : kind === 'aud' ? `${it.src === 'gen' ? '♪' : '🎵'} ${escapeHtml(it.name)}` : `剪掉的片段 #${idx}`;
  const priv = kind === 'sub' || kind === 'cmt'
    ? `<label class="inline ec-private" title="勾選後，這一筆不會出現在給外部 AI 的翻譯請求裡"><input type="checkbox" data-f="private"${it.private ? ' checked' : ''}> 🔒 不給 AI</label>` : '';
  let h = `<div class="ec-head"><span>${title}</span>${priv}<span class="spacer"></span>
    <span class="muted mono" data-f="len">${(it.end - it.start).toFixed(2)}s</span></div>
    <div class="time-row">
      <span class="muted">開始</span><input data-f="start" value="${fmtTime(it.start)}"><button data-a="setStart" title="設為目前位置 ([)">⤓ 目前</button>
      <span class="muted">結束</span><input data-f="end" value="${fmtTime(it.end)}"><button data-a="setEnd" title="設為目前位置 (])">⤓ 目前</button>
    </div>`;
  if (kind === 'aud') {
    const missing = it.src === 'file' && !audioCache.has(clipKey(it));
    const range = (f, l, min, max, step, unit) => `<label>${l}</label><div class="range"><input type="range" data-f="${f}" min="${min}" max="${max}" step="${step}" value="${it[f]}"><output>${it[f]}${unit}</output></div>`;
    h += (missing ? `<div class="mc-warn">⚠ 尚未開啟音檔「${escapeHtml(it.name)}」<button data-a="relinkAudio">開啟檔案</button></div>` : '') +
      `<div class="form-grid" style="margin-bottom:10px">
      ${range('volume', '音量', 0, 200, 5, '%')}
      ${range('fadeIn', '淡入', 0, 5, 0.1, ' 秒')}
      ${range('fadeOut', '淡出', 0, 5, 0.1, ' 秒')}
      <label>從音檔第</label><div class="inline-row"><input data-f="in" class="mono" size="9" value="${fmtTime(it.in)}"><span class="muted">開始播（音檔全長 ${it.srcDur.toFixed(1)} 秒）</span></div>
      <label>循環</label><label class="inline"><input type="checkbox" data-f="loop"${it.loop ? ' checked' : ''}> 播完自動從頭重複</label>
      <label></label><div class="inline-row"><button type="button" data-a="toEnd">⇥ 延長到影片結尾</button><button type="button" data-a="fromStart">⇤ 從影片開頭</button></div>
    </div>`;
  }
  if (kind === 'sub' || kind === 'cmt') {
    for (const l of P.languages) {
      h += `<div class="lang-field"><label><span>${escapeHtml(l.name)}</span><span class="mono">${escapeHtml(l.code)}</span></label>
        <textarea data-lang="${escapeHtml(l.code)}" rows="2" dir="${RTL_RE.test(l.code) ? 'rtl' : 'auto'}">${escapeHtml(itemText(it, l.code))}</textarea></div>`;
    }
  }
  if (kind === 'cmt') {
    h += `<div class="form-grid" style="margin-bottom:10px">
      <label>配色</label><select data-f="theme">${Object.entries(COMMENT_THEMES).map(([k, v]) => `<option value="${k}"${it.theme === k ? ' selected' : ''}>${v.label}</option>`).join('')}</select>
      <label>大小</label><div class="range"><input type="range" data-f="size" min="0.5" max="2.5" step="0.05" value="${it.size}"><output>${Math.round(it.size * 100)}%</output></div>
      <label>最大寬度</label><div class="range"><input type="range" data-f="w" min="0.15" max="0.95" step="0.01" value="${it.w}"><output>${Math.round(it.w * 100)}%</output></div>
      <label>出場動畫</label><select data-f="anim">${COMMENT_ANIMS.map(([k, l]) => `<option value="${k}"${(it.anim || '') === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <label>字型</label><select data-f="font">${fontOptions(it.font, true)}</select>
      <label>位置</label><div class="inline-row">
        <button type="button" data-a="pos" data-x="0.5" data-y="0.15">上方</button>
        <button type="button" data-a="pos" data-x="0.5" data-y="0.5">中央</button>
        <button type="button" data-a="pos" data-x="0.22" data-y="0.15">左上</button>
        <button type="button" data-a="pos" data-x="0.78" data-y="0.15">右上</button>
        <span class="muted">或直接在畫面上拖曳</span></div>
    </div>`;
  }
  h += `<div class="ec-actions">`;
  if (kind === 'sub') h += `<button data-a="prev">⟵ 上一句</button><button data-a="next">下一句 ⟶</button>`;
  h += `<button data-a="play">▶ 播放這段</button><span class="spacer"></span>
    <button data-a="delete" class="danger">${kind === 'cut' ? '還原這段（取消剪掉）' : '刪除'}</button></div>`;
  return h;
}

function updateEditorTimes() {
  const it = selectedItem();
  if (!it) return;
  for (const card of [$('#subEditor'), $('#cmtEditor'), $('#audEditor')]) {
    const s = card.querySelector('[data-f="start"]');
    if (!s) continue;
    if (document.activeElement !== s) s.value = fmtTime(it.start);
    const e = card.querySelector('[data-f="end"]');
    if (document.activeElement !== e) e.value = fmtTime(it.end);
    card.querySelector('[data-f="len"]').textContent = (it.end - it.start).toFixed(2) + 's';
  }
}

function bindEditor(card) {
  card.addEventListener('input', e => {
    const it = selectedItem();
    if (!it) return;
    const el = e.target;
    if (el.dataset.f === 'private') {
      if (el.checked) it.private = true; else delete it.private;
      commit();
      renderLists();
      renderAiPanel();
      hideTrPreview();
    } else if (el.dataset.lang) {
      it.text[el.dataset.lang] = el.value;
      requestRender();
      updateListItemText(it);
      commitSoon();
    } else if (el.dataset.f === 'size' || el.dataset.f === 'w') {
      it[el.dataset.f] = parseFloat(el.value);
      el.nextElementSibling.textContent = Math.round(it[el.dataset.f] * 100) + '%';
      requestRender();
      commitSoon();
    } else if (el.dataset.f === 'theme' || el.dataset.f === 'anim' || el.dataset.f === 'font') {
      it[el.dataset.f] = el.value;
      commit();
      if (el.dataset.f === 'font') renderFontUI();
      requestRender();
    } else if (['volume', 'fadeIn', 'fadeOut'].includes(el.dataset.f)) {
      it[el.dataset.f] = parseFloat(el.value);
      el.nextElementSibling.textContent = it[el.dataset.f] + (el.dataset.f === 'volume' ? '%' : ' 秒');
      if (player._playing) scheduleClipAudio();
      drawWave();
      commitSoon();
    } else if (el.dataset.f === 'loop') {
      it.loop = el.checked;
      clampClip(it);
      afterAudioChange();
      updateEditorTimes();
    }
  });
  card.addEventListener('change', e => {
    const it = selectedItem();
    const el = e.target;
    if (!it || !['start', 'end', 'in'].includes(el.dataset.f)) return;
    const t = parseTime(el.value);
    if (!Number.isFinite(t)) { el.value = fmtTime(it[el.dataset.f]); return toast('時間格式例如 01:23.500', true); }
    if (el.dataset.f === 'in') it.in = t;
    else if (el.dataset.f === 'start') it.start = clamp(t, 0, it.end - MIN_LEN);
    else it.end = clamp(t, it.start + MIN_LEN, S.duration);
    if (S.sel.kind === 'aud') {
      clampClip(it);
      el.value = fmtTime(it[el.dataset.f]);
      afterAudioChange();
    }
    sortItems();
    commit();
    updateEditorTimes();
    renderTimeline();
    renderLists();
    requestRender();
  });
  card.addEventListener('focusout', e => { if (e.target.matches('textarea, input')) { commit(); renderLists(); renderTimeline(); renderLangTable(); } });
  card.addEventListener('click', e => {
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    const it = selectedItem();
    if (!it) return;
    switch (b.dataset.a) {
      case 'setStart': setSelectedEdge('start'); break;
      case 'setEnd': setSelectedEdge('end'); break;
      case 'prev': case 'next': stepSubtitle(b.dataset.a === 'next' ? 1 : -1, null); break;
      case 'play': playRange(it.start, it.end); break;
      case 'delete': deleteSelected(); break;
      case 'pos':
        it.x = parseFloat(b.dataset.x); it.y = parseFloat(b.dataset.y);
        commit(); requestRender(); break;
      case 'toEnd': {
        const len = it.end - it.start;
        it.end = S.duration;
        if (!it.loop && it.start + it.srcDur - it.in < S.duration) it.loop = true;
        clampClip(it);
        afterAudioChange();
        if (it.end - it.start > len + 0.01) toast(it.loop ? '已延長到影片結尾（循環播放）' : '已延長到影片結尾');
        break;
      }
      case 'fromStart': {
        const len = it.end - it.start;
        it.start = 0;
        it.end = len;
        clampClip(it);
        sortItems();
        afterAudioChange();
        break;
      }
      case 'relinkAudio': S.relinkAudio = true; $('#audioInput').click(); break;
    }
  });
  card.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('textarea') && S.sel && S.sel.kind === 'sub') {
      e.preventDefault();
      stepSubtitle(1, e.target.dataset.lang, true);
    } else if (e.key === 'Escape') {
      e.target.blur();
    }
  });
}

/** 跳到上一句 / 下一句字幕；在第一個語言最後一句按 Enter 會自動新增下一句 */
function stepSubtitle(dir, lang, createIfLast = false) {
  commit();
  const cur = selectedItem();
  const i = P.subtitles.indexOf(cur);
  const target = P.subtitles[i + dir];
  if (target) {
    select('sub', target.id, { seek: player.paused });
  } else if (dir > 0 && createIfLast && cur && (!lang || lang === P.languages[0].code)) {
    const at = Math.max(cur.end, player.currentTime);
    if (at >= S.duration - MIN_LEN) return toast('已經到影片結尾');
    addSubtitle(at, { focus: false });
    if (player.paused) seek(at + 0.001);
  } else {
    return;
  }
  if (lang) focusEditorText(lang);
}

let rangeStopper = null;
function playRange(a, b) {
  seek(a + 0.001);
  player.play().catch(() => {});
  if (rangeStopper) player.removeEventListener('timeupdate', rangeStopper);
  rangeStopper = () => {
    if (player.currentTime >= b || player.paused) {
      if (player.currentTime >= b) player.pause();
      player.removeEventListener('timeupdate', rangeStopper);
      rangeStopper = null;
    }
  };
  player.addEventListener('timeupdate', rangeStopper);
}

function listItemHtml(kind, it, i) {
  const txt = itemText(it, P.display.primary) || P.languages.map(l => itemText(it, l.code)).find(Boolean) || '';
  const miss = P.languages.length > 1 ? missingLangs(it) : [];
  const isSel = S.sel && S.sel.kind === kind && S.sel.id === it.id;
  return `<li data-kind="${kind}" data-id="${it.id}" class="${isSel ? 'sel' : ''}">
    <span class="t">${i + 1}${it.private ? ' <span title="不給 AI">🔒</span>' : ''}<br>${fmtTime(it.start)}</span>
    <span class="x${txt ? '' : ' empty'}">${escapeHtml(txt.replace(/\n/g, ' ') || '（空白）')}</span>
    <span class="miss">${miss.length ? '缺：' + miss.map(c => escapeHtml(langName(c))).join('、') : ''}</span>
  </li>`;
}

function renderLists() {
  const q = $('#subSearch').value.trim().toLowerCase();
  const subs = P.subtitles
    .map((s, i) => [s, i])
    .filter(([s]) => !q || Object.values(s.text).some(v => String(v).toLowerCase().includes(q)));
  $('#subList').innerHTML = subs.map(([s, i]) => listItemHtml('sub', s, i)).join('');
  $('#subCount').textContent = `共 ${P.subtitles.length} 句` + (q ? `，符合 ${subs.length} 句` : '');
  $('#cmtList').innerHTML = P.comments.map((c, i) => listItemHtml('cmt', c, i)).join('');
  $('#cmtCount').textContent = `共 ${P.comments.length} 個註解`;
  updateNowMarkers(true);
}

function updateListItemText(it) {
  const li = document.querySelector(`.item-list li[data-id="${it.id}"] .x`);
  if (!li) return;
  const txt = itemText(it, P.display.primary) || P.languages.map(l => itemText(it, l.code)).find(Boolean) || '';
  li.textContent = txt.replace(/\n/g, ' ') || '（空白）';
  li.classList.toggle('empty', !txt);
  const blk = document.querySelector(`.blk[data-id="${it.id}"]`);
  if (blk) blk.textContent = txt.replace(/\n/g, ' ') || '（空白）';
}

let lastNowKey = '';
function updateNowMarkers(force = false) {
  const t = player.currentTime;
  const now = [...P.subtitles, ...P.comments].filter(x => t >= x.start && t < x.end).map(x => x.id);
  const key = now.join(',');
  if (!force && key === lastNowKey) return;
  lastNowKey = key;
  for (const li of $$('.item-list li')) li.classList.toggle('now', now.includes(li.dataset.id));
}

for (const list of [$('#subList'), $('#cmtList')]) {
  list.addEventListener('click', e => {
    const li = e.target.closest('li');
    if (!li) return;
    const it = findItem(li.dataset.kind, li.dataset.id);
    select(li.dataset.kind, li.dataset.id, { seek: false });
    if (it) seek(it.start + 0.001);
  });
  list.addEventListener('dblclick', e => { if (e.target.closest('li')) focusEditorText(); });
}

// =====================================================================
// 語言管理與翻譯
// =====================================================================
function renderLangSelects() {
  const opts = P.languages.map(l => `<option value="${escapeHtml(l.code)}">${escapeHtml(l.name)}</option>`).join('');
  for (const id of ['#dispPrimary', '#exVPrimary']) {
    const sel = $(id);
    const keep = id === '#dispPrimary' ? P.display.primary : (sel.value || P.display.primary);
    sel.innerHTML = opts;
    sel.value = P.languages.some(l => l.code === keep) ? keep : P.languages[0].code;
  }
  for (const id of ['#dispSecondary', '#exVSecondary']) {
    const sel = $(id);
    const keep = id === '#dispSecondary' ? P.display.secondary : sel.value;
    sel.innerHTML = `<option value="">（不顯示第二語言）</option>` + opts;
    sel.value = P.languages.some(l => l.code === keep) ? keep : '';
  }
  const src = $('#trSource');
  const keepSrc = src.value || P.languages[0].code;
  src.innerHTML = opts;
  src.value = P.languages.some(l => l.code === keepSrc) ? keepSrc : P.languages[0].code;
  renderTrTargets();
}

function renderTrTargets() {
  const src = $('#trSource').value;
  const prev = new Set($$('#trTargets input:checked').map(i => i.value));
  const first = !$('#trTargets').dataset.init;
  $('#trTargets').innerHTML = P.languages.filter(l => l.code !== src).map(l =>
    `<label class="inline"><input type="checkbox" value="${escapeHtml(l.code)}"${first || prev.has(l.code) ? ' checked' : ''}> ${escapeHtml(l.name)}</label>`).join('')
    || '<span class="muted">請先在上方加入其他語言</span>';
  if (P.languages.length > 1) $('#trTargets').dataset.init = '1';
}

function renderLangTable() {
  const items = [...P.subtitles, ...P.comments];
  $('#langTable').innerHTML = P.languages.map((l, i) => {
    const done = items.filter(x => itemText(x, l.code).trim()).length;
    return `<tr data-code="${escapeHtml(l.code)}">
      <td><input data-a="name" value="${escapeHtml(l.name)}"></td>
      <td class="code">${escapeHtml(l.code)}</td>
      <td class="prog${items.length && done === items.length ? ' done' : ''}">${done} / ${items.length}</td>
      <td>${i > 0 ? `<button data-a="up" title="往上移">↑</button>` : ''}</td>
      <td>${P.languages.length > 1 ? `<button data-a="del" class="danger">移除</button>` : ''}</td>
    </tr>`;
  }).join('');
  const used = new Set(P.languages.map(l => l.code));
  $('#langPreset').innerHTML = LANG_PRESETS.filter(([c]) => !used.has(c))
    .map(([c, n]) => `<option value="${c}">${n}（${c}）</option>`).join('') + `<option value="__custom">其他語言…</option>`;
  toggleCustomLang();
}

function toggleCustomLang() {
  const custom = $('#langPreset').value === '__custom';
  $('#langCustomCode').hidden = !custom;
  $('#langCustomName').hidden = !custom;
}

function addLanguage(code, name) {
  code = String(code || '').trim();
  name = String(name || '').trim() || code;
  if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(code)) { toast('語言代碼格式例如 en、ja、pt-BR', true); return false; }
  if (P.languages.some(l => l.code.toLowerCase() === code.toLowerCase())) { toast('這個語言已經在專案中'); return false; }
  P.languages.push({ code, name });
  commit();
  renderAll();
  return true;
}

$('#langPreset').addEventListener('change', toggleCustomLang);
$('#addLangBtn').addEventListener('click', () => {
  const v = $('#langPreset').value;
  if (v === '__custom') {
    if (addLanguage($('#langCustomCode').value, $('#langCustomName').value)) {
      $('#langCustomCode').value = ''; $('#langCustomName').value = '';
    }
  } else {
    const p = LANG_PRESETS.find(([c]) => c === v);
    if (p) addLanguage(p[0], p[1]);
  }
});
$('#langTable').addEventListener('input', e => {
  const tr = e.target.closest('tr');
  const l = P.languages.find(x => x.code === tr.dataset.code);
  if (l && e.target.dataset.a === 'name') { l.name = e.target.value; commitSoon(); }
});
$('#langTable').addEventListener('change', () => { commit(); renderAll(); });
$('#langTable').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const code = b.closest('tr').dataset.code;
  const i = P.languages.findIndex(l => l.code === code);
  if (b.dataset.a === 'del') {
    const n = [...P.subtitles, ...P.comments].filter(x => itemText(x, code).trim()).length;
    if (n && !confirm(`移除「${langName(code)}」會刪掉 ${n} 筆該語言的文字，確定嗎？（可以用復原找回）`)) return;
    P.languages.splice(i, 1);
    for (const x of [...P.subtitles, ...P.comments]) delete x.text[code];
  } else if (b.dataset.a === 'up' && i > 0) {
    [P.languages[i - 1], P.languages[i]] = [P.languages[i], P.languages[i - 1]];
  }
  normalizeProject();
  commit();
  renderAll();
});
$('#trSource').addEventListener('change', () => { renderTrTargets(); hideTrPreview(); });
$('#trTargets').addEventListener('change', hideTrPreview);
$('#trOnlyMissing').addEventListener('change', hideTrPreview);

// ---------------------------------------------------------------------
// AI 設定：一般訂閱（Claude / ChatGPT / Gemini 網頁版）沒辦法讓網頁直接呼叫，
// 所以用「預覽 → 複製 → 自己貼過去 → 貼回結果」；也可以用瀏覽器內建的本機翻譯。
// 這兩個選項是個人偏好，存在這台電腦的瀏覽器裡，不寫進專案檔。
// ---------------------------------------------------------------------
const AI_SERVICES = {
  claude: { name: 'Claude', url: 'https://claude.ai/new' },
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
  other: { name: 'AI 聊天', url: '' },
};
const AI_PREF_KEY = 'mlsub.ai';
const aiPrefs = { mode: 'chat', service: 'claude' };
try { Object.assign(aiPrefs, JSON.parse(store.get(AI_PREF_KEY) || '{}')); } catch { /* 用預設值 */ }
if (!['chat', 'local'].includes(aiPrefs.mode)) aiPrefs.mode = 'chat';
if (!AI_SERVICES[aiPrefs.service]) aiPrefs.service = 'claude';
const saveAiPrefs = () => store.set(AI_PREF_KEY, JSON.stringify({ mode: aiPrefs.mode, service: aiPrefs.service }));
const hasLocalTranslator = () => 'Translator' in self;

let lastTrReq = null;               // 最近一次產生的翻譯請求（套用時用它的遮蔽詞換回原文）

function renderAiPanel() {
  const local = aiPrefs.mode === 'local';
  const svc = AI_SERVICES[aiPrefs.service];
  $('#aiMode').value = aiPrefs.mode;
  $('#aiService').value = aiPrefs.service;
  for (const el of $$('.ai-chat-only')) el.hidden = local;
  $('#trChatBox').hidden = local;
  $('#trLocalBox').hidden = !local;
  $('#trCopyOpenBtn').hidden = !svc.url;
  $('#trCopyOpenBtn').textContent = `複製並開啟 ${svc.name}`;
  $('#aiModeHint').textContent = local
    ? (hasLocalTranslator()
      ? '用 Chrome 內建的翻譯模型在你的電腦上翻譯，文字完全不會離開電腦。第一次翻譯某個語言時會下載語言包。品質比大型 AI 略差，適合先翻出初稿再自己潤飾。'
      : '⚠ 這個瀏覽器沒有內建翻譯功能（需要電腦版 Chrome 138 以上）。請改用「AI 聊天訂閱」。')
    : `適合有 ${svc.name} 一般訂閱、沒有 API 的人。網頁沒辦法登入你的訂閱帳號，所以流程是：產生請求並確認內容 → 複製貼到 ${svc.name} 的對話 → 把回覆貼回來。每次送出什麼，都由你親手決定。`;
  const a = P.ai;
  for (const el of $$('[data-ai]')) {
    const k = el.dataset.ai;
    if (el.type === 'checkbox') el.checked = !!a[k];
    else if (document.activeElement !== el) el.value = a[k] ?? '';
  }
  $('#aiRangeCustom').hidden = a.range !== 'custom';
  const priv = [...P.subtitles, ...P.comments].filter(x => x.private).length;
  $('#aiPrivateInfo').textContent = priv
    ? `${priv} 筆字幕／註解標記為不給外部 AI，不會出現在翻譯請求裡（本機翻譯仍會處理）。`
    : '在字幕或註解的編輯卡勾選「🔒 不給 AI」，那一筆就不會出現在翻譯請求裡。';
}

function hideTrPreview() {
  if ($('#trPreview').hidden) return;
  $('#trPreview').hidden = true;
  $('#trPreviewText').value = '';
  $('#trStatus').textContent = '';
}

$('#aiMode').addEventListener('change', e => { aiPrefs.mode = e.target.value; saveAiPrefs(); renderAiPanel(); $('#trStatus').textContent = ''; });
$('#aiService').addEventListener('change', e => { aiPrefs.service = e.target.value; saveAiPrefs(); renderAiPanel(); });
$('#tab-lang').addEventListener('input', e => {
  const el = e.target.closest('[data-ai]');
  if (!el) return;
  const k = el.dataset.ai;
  P.ai[k] = el.type === 'checkbox' ? el.checked : el.value;
  if (k === 'range') $('#aiRangeCustom').hidden = P.ai.range !== 'custom';
  hideTrPreview();                  // 設定變了，舊的預覽就不準了
  commitSoon();
});

function aiTimeRange() {
  const a = P.ai;
  if (a.range === 'seg') {
    const g = segAt(player.currentTime);
    return g ? [g.start, g.end, `第 ${S.segs.indexOf(g) + 1} 段（${fmtTime(g.start, false)}–${fmtTime(g.end, false)}）`] : [0, Infinity, '整支影片'];
  }
  if (a.range === 'custom') {
    const f = parseTime(a.from), t = parseTime(a.to);
    const from = Number.isFinite(f) ? f : 0, to = Number.isFinite(t) ? t : Infinity;
    return [from, to, `${fmtTime(from, false)}–${Number.isFinite(to) ? fmtTime(to, false) : '結尾'}`];
  }
  return [0, Infinity, '整支影片'];
}

// 依照語言、範圍與隱私設定挑出要翻譯的項目；external = 要交給外部 AI
function collectTrItems(external) {
  const src = $('#trSource').value;
  const targets = $$('#trTargets input:checked').map(i => i.value);
  const onlyMissing = $('#trOnlyMissing').checked;
  const [from, to, rangeLabel] = aiTimeRange();
  const pool = [...(P.ai.subs ? P.subtitles : []), ...(P.ai.cmts ? P.comments : [])];
  const items = [];
  let skippedPrivate = 0;
  for (const x of pool) {
    const text = itemText(x, src).trim();
    if (!text || x.end <= from || x.start >= to) continue;
    if (onlyMissing && targets.every(t => itemText(x, t).trim())) continue;
    if (external && x.private) { skippedPrivate++; continue; }
    items.push({ x, text });
  }
  let error = '';
  if (!targets.length) error = '請勾選要翻譯成哪些語言';
  else if (!P.ai.subs && !P.ai.cmts) error = '請在「隱私」區勾選要翻譯字幕或註解';
  else if (!items.length) error = skippedPrivate ? '範圍內的項目都標記了 🔒 不給 AI'
    : onlyMissing ? '這個範圍內沒有需要翻譯的項目（都已經翻好了）' : `這個範圍內「${langName(src)}」沒有文字可以翻譯`;
  return { src, targets, onlyMissing, items, skippedPrivate, rangeLabel, error };
}

// 遮蔽詞：一行一個，「原文」或「原文 = 譯文中要用的寫法」
function parseMasks(raw) {
  const out = [], seen = new Set();
  for (const line of String(raw || '').split('\n')) {
    const i = line.indexOf('=');
    const orig = (i >= 0 ? line.slice(0, i) : line).trim();
    const rep = i >= 0 ? line.slice(i + 1).trim() : '';
    if (!orig || seen.has(orig.toLowerCase())) continue;
    seen.add(orig.toLowerCase());
    out.push({ orig, rep });
  }
  return out;
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function makeMasker(masks) {
  if (!masks.length) return { mask: t => t, count: 0 };
  const index = new Map(masks.map((m, i) => [m.orig.toLowerCase(), i + 1]));
  // 長的詞先比對，一次掃過，避免短詞把長詞或代號拆壞
  const re = new RegExp([...masks].sort((a, b) => b.orig.length - a.orig.length).map(m => escapeRe(m.orig)).join('|'), 'gi');
  const m = { count: 0 };
  m.mask = t => t.replace(re, hit => { m.count++; return `⟦${index.get(hit.toLowerCase())}⟧`; });
  return m;
}

function unmaskText(text, masks) {
  return String(text).replace(/(?:⟦|\[\[)\s*(\d+)\s*(?:⟧|\]\])/g, (all, n) => {
    const m = masks[n - 1];
    return m ? (m.rep || m.orig) : all;
  });
}

function buildTranslationRequest() {
  const c = collectTrItems(true);
  if (c.error) { toast(c.error, true); return null; }
  const masks = parseMasks(P.ai.masks);
  const masker = makeMasker(masks);
  const items = c.items.map(({ x, text }) => ({ id: x.id, text: masker.mask(text) }));
  const targetDesc = c.targets.map(code => `${code} (${langName(code)})`).join(', ');
  const prompt =
`You are a professional subtitle translator.
Translate the "text" of every item below from ${langName(c.src)} (${c.src}) into each of these languages: ${targetDesc}.

Rules:
- These are video subtitles and on-screen comments. Keep translations natural, concise and easy to read on screen.
- Keep line breaks (\\n) where reasonable. Do not merge, split, skip or reorder items.
- Keep names, brands and numbers accurate.${masker.count ? `
- Tokens like ⟦1⟧ are placeholders for names. Copy them into every translation exactly as they are.` : ''}
- Reply with JSON only (no explanations), in exactly this shape:
{"translations": {"<language code>": {"<item id>": "<translated text>"}}}

Items (${items.length}):
${JSON.stringify(items, null, 1)}`;
  return {
    prompt, masks, count: items.length, masked: masker.count, skippedPrivate: c.skippedPrivate,
    chars: items.reduce((n, it) => n + it.text.length, 0), rangeLabel: c.rangeLabel,
  };
}

$('#trCopyBtn').addEventListener('click', () => {
  commit();
  const req = buildTranslationRequest();
  if (!req) return;
  lastTrReq = req;
  const parts = [`共 ${req.count} 筆、${req.chars} 字`, `範圍：${req.rangeLabel}`];
  parts.push(req.masked ? `已遮蔽 ${req.masked} 處` : (req.masks.length ? '遮蔽詞都沒有出現' : '未設定遮蔽詞'));
  if (req.skippedPrivate) parts.push(`🔒 已排除 ${req.skippedPrivate} 筆`);
  $('#trStats').textContent = parts.join('　·　');
  $('#trPreviewText').value = req.prompt;
  $('#trPreview').hidden = false;
  $('#trStatus').textContent = '請確認上面的內容，沒問題再複製。';
});

async function copyTrPrompt(openService) {
  const ta = $('#trPreviewText');
  const svc = AI_SERVICES[aiPrefs.service];
  let ok = false;
  try { await navigator.clipboard.writeText(ta.value); ok = true; } catch {
    ta.focus(); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
  }
  if (!ok) {
    ta.focus(); ta.select();
    $('#trStatus').textContent = '無法自動複製，文字已全選，請按 Ctrl+C（Mac 為 ⌘C）複製。';
    return;
  }
  $('#trStatus').textContent = `已複製 ${lastTrReq ? lastTrReq.count : ''} 筆。請貼到 ${svc.name} 的對話，再把回覆整段貼到下方。`;
  toast(`已複製！請貼到 ${svc.name}，再把回覆貼回來。`);
  if (openService && svc.url) window.open(svc.url, '_blank', 'noopener');
}
$('#trDoCopyBtn').addEventListener('click', () => copyTrPrompt(false));
$('#trCopyOpenBtn').addEventListener('click', () => copyTrPrompt(true));

$('#trApplyBtn').addEventListener('click', () => {
  const raw = $('#trPaste').value;
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
  let data;
  try {
    if (a < 0 || b < a) throw new Error();
    data = JSON.parse(raw.slice(a, b + 1));
  } catch {
    return toast('看不懂貼上的內容，請確認貼的是 AI 回覆的 JSON。', true);
  }
  const masks = lastTrReq ? lastTrReq.masks : parseMasks(P.ai.masks);
  const tr = data.translations || data;
  let n = 0;
  const unknown = [];
  for (const [code, map] of Object.entries(tr)) {
    if (!map || typeof map !== 'object') continue;
    let lang = P.languages.find(l => l.code.toLowerCase() === code.toLowerCase());
    if (!lang) {
      const preset = LANG_PRESETS.find(([c]) => c.toLowerCase() === code.toLowerCase());
      P.languages.push({ code: preset ? preset[0] : code, name: preset ? preset[1] : code });
      lang = P.languages[P.languages.length - 1];
    }
    for (const [id, text] of Object.entries(map)) {
      const it = findItem('sub', id) || findItem('cmt', id);
      if (!it) { unknown.push(id); continue; }
      it.text[lang.code] = unmaskText(text, masks);
      n++;
    }
  }
  if (!n) return toast('沒有套用任何翻譯：找不到對應的項目編號。', true);
  commit();
  renderAll();
  $('#trPaste').value = '';
  hideTrPreview();
  $('#trStatus').textContent = `已套用 ${n} 筆翻譯` + (unknown.length ? `，${unknown.length} 筆找不到對應項目` : '');
  toast(`已套用 ${n} 筆翻譯`);
});

// ---------------------------------------------------------------------
// 本機翻譯（Chrome 內建 Translator API，文字不離開電腦）
// ---------------------------------------------------------------------
const LOCAL_LANG = { 'zh-TW': 'zh-Hant', 'zh-HK': 'zh-Hant', 'zh-MO': 'zh-Hant', 'zh-Hant': 'zh-Hant', 'zh-CN': 'zh', 'zh-SG': 'zh', 'zh-Hans': 'zh' };
const localLangCode = c => LOCAL_LANG[c] || c.split('-')[0].toLowerCase();
let localRun = null;

$('#trLocalBtn').addEventListener('click', async () => {
  if (!hasLocalTranslator()) return toast('這個瀏覽器沒有內建翻譯功能（需要電腦版 Chrome 138 以上）', true);
  if (localRun) return;
  commit();
  const c = collectTrItems(false);
  if (c.error) return toast(c.error, true);
  const status = $('#trStatus');
  // 要在使用者按下按鈕的當下建立翻譯器（第一次需要下載語言包，必須由使用者操作觸發）
  const makers = c.targets.map(t => self.Translator.create({
    sourceLanguage: localLangCode(c.src),
    targetLanguage: localLangCode(t),
    monitor(m) {
      m.addEventListener('downloadprogress', e => { status.textContent = `下載「${langName(t)}」語言包… ${Math.round(e.loaded * 100)}%`; });
    },
  }).then(tr => ({ t, tr }), err => ({ t, err })));
  const run = localRun = { stop: false };
  const stopped = new Promise(r => { run.onStop = r; });
  $('#trLocalBtn').disabled = true;
  $('#trLocalStop').hidden = false;
  status.textContent = '準備翻譯模型…';
  let n = 0;
  const failed = [];
  try {
    // 下載語言包可能要等一陣子；按「停止」可以直接放棄等待
    const made = await Promise.race([Promise.all(makers), stopped.then(() => [])]);
    for (const { t, tr, err } of made) {
      if (err) { console.warn('本機翻譯不支援', t, err); failed.push(langName(t)); continue; }
      const todo = c.items.filter(({ x }) => !c.onlyMissing || !itemText(x, t).trim());
      for (let i = 0; i < todo.length && !run.stop; i++) {
        status.textContent = `翻譯成${langName(t)}… ${i + 1} / ${todo.length}`;
        try { todo[i].x.text[t] = await tr.translate(todo[i].text); n++; } catch (e) { console.warn('本機翻譯失敗', e); }
      }
      if (tr.destroy) tr.destroy();
      if (run.stop) break;
    }
  } finally {
    localRun = null;
    $('#trLocalBtn').disabled = false;
    $('#trLocalStop').hidden = true;
  }
  if (n) { commit(); renderAll(); }
  status.textContent = (run.stop ? `已停止，翻譯了 ${n} 筆` : `本機翻譯完成 ${n} 筆`) +
    (failed.length ? `；這些語言目前不支援本機翻譯：${failed.join('、')}（可改用 AI 聊天訂閱）` : '');
  if (n) toast(`本機翻譯完成 ${n} 筆`);
});
$('#trLocalStop').addEventListener('click', () => { if (localRun) { localRun.stop = true; localRun.onStop(); } });

// =====================================================================
// 樣式設定
// =====================================================================
function getPath(obj, path) { return path.split('.').reduce((o, k) => o && o[k], obj); }
function setPath(obj, path, v) {
  const ks = path.split('.');
  const last = ks.pop();
  ks.reduce((o, k) => o[k], obj)[last] = v;
}
function styleOutput(path, v) {
  if (path === 'sub.size' || path === 'cmt.size') return v + '%';
  if (path === 'sub.bottom') return v + '%';
  if (path === 'sub.outlineW' || path === 'sub.boxOpacity' || path === 'sub.size2') return v + '%';
  return v;
}
function renderStyleForm() {
  renderFontUI();
  for (const el of $$('[data-style]')) {
    const v = getPath(P.style, el.dataset.style);
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
    const out = el.nextElementSibling;
    if (out && out.tagName === 'OUTPUT') out.textContent = styleOutput(el.dataset.style, v);
  }
}
$('#tab-style').addEventListener('input', e => {
  const el = e.target;
  if (!el.dataset.style) return;
  const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
  setPath(P.style, el.dataset.style, v);
  const out = el.nextElementSibling;
  if (out && out.tagName === 'OUTPUT') out.textContent = styleOutput(el.dataset.style, v);
  if (el.dataset.style.endsWith('.font')) { renderFontUI(); if (S.sel && S.sel.kind === 'cmt') renderEditor(); }
  requestRender();
  commitSoon();
});

// =====================================================================
// 字幕檔匯入 / 匯出
// =====================================================================
function parseSubtitleFile(text) {
  text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const re = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
  const toSec = (h, m, s, ms) => (+h || 0) * 3600 + (+m) * 60 + (+s) + parseFloat('0.' + ms.padEnd(3, '0'));
  const cues = [];
  for (const block of text.split(/\n{2,}/)) {
    const lines = block.split('\n');
    const i = lines.findIndex(l => re.test(l));
    if (i < 0) continue;
    const m = re.exec(lines[i]);
    const start = toSec(m[1], m[2], m[3], m[4]);
    const end = toSec(m[5], m[6], m[7], m[8]);
    const body = lines.slice(i + 1).join('\n')
      .replace(/\{\\[^}]*\}/g, '')        // ASS 標籤，如 {\an8}
      .replace(/<[^>]+>/g, '')            // HTML / VTT 標籤
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .trim();
    if (body && end > start) cues.push({ start, end, text: body });
  }
  return cues;
}

function importCues(cues, lang) {
  let merged = 0, added = 0;
  for (const c of cues) {
    const match = P.subtitles.find(s => Math.abs(s.start - c.start) < 0.35 && Math.abs(s.end - c.end) < 0.35 && !itemText(s, lang).trim());
    if (match) { match.text[lang] = c.text; merged++; }
    else {
      P.subtitles.push({ id: newId('s'), start: c.start, end: c.end, text: { [lang]: c.text } });
      added++;
    }
  }
  sortItems();
  commit();
  renderAll();
  showTab('sub');
  toast(`匯入完成：新增 ${added} 句` + (merged ? `，合併到現有字幕 ${merged} 句` : ''));
}

function askLanguage(title) {
  return new Promise(resolve => {
    const dlg = $('#langDlg');
    $('#langDlgTitle').textContent = title;
    const used = new Set(P.languages.map(l => l.code));
    $('#langDlgSel').innerHTML =
      `<optgroup label="專案中的語言">${P.languages.map(l => `<option value="${escapeHtml(l.code)}">${escapeHtml(l.name)}</option>`).join('')}</optgroup>` +
      `<optgroup label="新增語言">${LANG_PRESETS.filter(([c]) => !used.has(c)).map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</optgroup>`;
    dlg.returnValue = '';
    dlg.addEventListener('close', function onClose() {
      dlg.removeEventListener('close', onClose);
      resolve(dlg.returnValue === 'ok' ? $('#langDlgSel').value : null);
    });
    dlg.showModal();
  });
}

async function importSubtitleFile(file) {
  if (!ready()) return toast('請先開啟影片');
  const cues = parseSubtitleFile(await file.text());
  if (!cues.length) return toast('這個檔案裡找不到字幕（支援 SRT、VTT）', true);
  const lang = await askLanguage(`「${file.name}」（${cues.length} 句）是什麼語言？`);
  if (!lang) return;
  if (!P.languages.some(l => l.code === lang)) {
    const p = LANG_PRESETS.find(([c]) => c === lang);
    P.languages.push({ code: lang, name: p ? p[1] : lang });
  }
  importCues(cues, lang);
}

function srtTime(t, sep) {
  const ms = Math.max(0, Math.round(t * 1000));
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${sep}${pad(ms % 1000, 3)}`;
}

function buildSubtitleFile(lang, fmt, applyCuts) {
  const cuts = applyCuts ? mergedCuts() : [];
  const out = [];
  for (const s of P.subtitles) {
    const txt = itemText(s, lang).trim();
    if (!txt) continue;
    const a = mapTime(s.start, cuts), b = mapTime(s.end, cuts);
    if (b - a < 0.05) continue;
    out.push({ a, b, txt });
  }
  if (fmt === 'vtt') {
    return 'WEBVTT\n\n' + out.map(c => `${srtTime(c.a, '.')} --> ${srtTime(c.b, '.')}\n${c.txt}`).join('\n\n') + '\n';
  }
  return out.map((c, i) => `${i + 1}\n${srtTime(c.a, ',')} --> ${srtTime(c.b, ',')}\n${c.txt}`).join('\n\n') + '\n';
}

// =====================================================================
// 輸出對話框
// =====================================================================
function openExport() {
  commit();
  if (!ready()) return toast('請先開啟影片');
  const hasCuts = P.cuts.length > 0;
  $('#exApplyCuts').checked = hasCuts;
  $('#exApplyCuts').disabled = !hasCuts;
  $('#exLangs').innerHTML = P.languages.map(l => {
    const n = P.subtitles.filter(s => itemText(s, l.code).trim()).length;
    return `<label class="inline"><input type="checkbox" value="${escapeHtml(l.code)}"${n ? ' checked' : ''}> ${escapeHtml(l.name)} <span class="muted">(${n})</span></label>`;
  }).join('');
  renderLangSelects();
  $('#exVPrimary').value = P.display.primary;
  $('#exVSecondary').value = P.display.secondary;

  const miss = [...missingMedia(), ...missingAudio()];
  if (miss.length) toast(`請先開啟所有影片與音檔才能輸出 MP4：${[...new Set(miss.map(m => m.name))].join('、')}`, true);
  const pendingGen = P.audio.some(a => a.src === 'gen' && !clipBuf(a));
  const { W: vw, H: vh } = S.out || outputSize();
  const short = Math.min(vw, vh);
  const opts = [[0, `原始（${vw}×${vh}）`]];
  for (const p of [1080, 720, 480]) if (p < short) opts.push([p, `${p}p`]);
  $('#exVRes').innerHTML = opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  const vol = $('#exVVolume');
  vol.nextElementSibling.textContent = vol.value + '%';

  const ok = MB && 'VideoEncoder' in window;
  $('#exVideoBtn').disabled = !ok || !!exportJob || miss.length > 0 || pendingGen;
  const noFilter = P.media.some(m => lookFilter(m) !== 'none') && !('filter' in document.createElement('canvas').getContext('2d'));
  $('#exVSupport').textContent = !ok ? '這個瀏覽器不支援影片輸出，請改用最新版 Chrome 或 Edge。'
    : pendingGen ? '內建配樂產生中，請稍候再開一次輸出視窗。'
    : noFilter ? '注意：這個瀏覽器輸出時無法套用畫面濾鏡。' : '';
  $('#exportDlg').showModal();
}

$('#exVVolume').addEventListener('input', e => { e.target.nextElementSibling.textContent = e.target.value + '%'; });

$('#exSubsBtn').addEventListener('click', () => {
  const langs = $$('#exLangs input:checked').map(i => i.value);
  if (!langs.length) return toast('請勾選至少一個語言', true);
  const fmt = $('input[name="exFmt"]:checked').value;
  const apply = $('#exApplyCuts').checked;
  let n = 0;
  langs.forEach((lang, i) => {
    const content = buildSubtitleFile(lang, fmt, apply);
    if (!content.trim() || content.trim() === 'WEBVTT') return;
    // 多個檔案依序下載，間隔一下避免瀏覽器擋下
    setTimeout(() => download(new Blob([content], { type: 'text/plain;charset=utf-8' }), `${baseName()}.${lang}.${fmt}`), i * 350);
    n++;
  });
  toast(n ? `下載 ${n} 個字幕檔` : '勾選的語言都沒有字幕內容', !n);
});

// ---------- 輸出影片 ----------
let exportJob = null;

$('#exVideoBtn').addEventListener('click', async () => {
  if (exportJob) return;
  const opt = {
    primary: $('#exVSubs').checked ? $('#exVPrimary').value : '',
    secondary: $('#exVSubs').checked ? $('#exVSecondary').value : '',
    subs: $('#exVSubs').checked,
    cmts: $('#exVCmts').checked,
    editor: false,
    res: parseInt($('#exVRes').value, 10) || 0,
    quality: $('#exVQuality').value,
    volume: parseInt($('#exVVolume').value, 10) / 100,
  };
  const suffix = opt.subs && opt.primary ? '.' + opt.primary + (opt.secondary ? '+' + opt.secondary : '') : '';
  const name = `${baseName()}${suffix}.mp4`;

  // 支援的瀏覽器直接寫入硬碟（大檔案不會吃光記憶體）；需在點擊當下詢問存檔位置
  let fileHandle = null;
  if (window.showSaveFilePicker) {
    try {
      fileHandle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'MP4 影片', accept: { 'video/mp4': ['.mp4'] } }] });
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      fileHandle = null;
    }
  }

  exportJob = { cancelled: false, output: null };
  $('#exVProgress').hidden = false;
  $('#exVideoBtn').disabled = true;
  $('#exCancelBtn').hidden = false;
  const bar = $('#exVProgress progress');
  const status = $('#exVStatus');
  bar.value = 0;
  const started = performance.now();
  try {
    const result = await exportVideo(opt, fileHandle, (p, msg) => {
      bar.value = p;
      const el = (performance.now() - started) / 1000;
      const eta = p > 0.02 ? el / p - el : NaN;
      status.textContent = msg || `處理中 ${(p * 100).toFixed(1)}%` + (Number.isFinite(eta) ? `，大約還要 ${fmtTime(eta, false)}` : '');
    });
    if (result === 'cancelled') {
      status.textContent = '已取消輸出';
    } else {
      bar.value = 1;
      status.textContent = `完成！花費 ${fmtTime((performance.now() - started) / 1000, false)}` + (fileHandle ? `，已儲存為 ${fileHandle.name}` : '，已開始下載');
      if (result instanceof Blob) download(result, name);
      toast('影片輸出完成');
    }
  } catch (err) {
    console.error(err);
    status.textContent = '輸出失敗：' + (err && err.message ? err.message : err);
    toast('輸出失敗：' + (err && err.message ? err.message : err), true);
  } finally {
    exportJob = null;
    $('#exVideoBtn').disabled = false;
    $('#exCancelBtn').hidden = true;
  }
});

$('#exCancelBtn').addEventListener('click', async () => {
  if (!exportJob) return;
  exportJob.cancelled = true;
  $('#exVStatus').textContent = '取消中…';
  try { if (exportJob.output) await exportJob.output.cancel(); } catch { /* ignore */ }
});

/** 輸出用：把圖片解碼成剛好夠用的大小（窗格大小再多留一點給放大效果） */
async function imageForExport(rt, w, h) {
  const img = new Image();
  img.src = rt.url;
  await img.decode();
  const iw = img.naturalWidth || w, ih = img.naturalHeight || h;
  const k = Math.min(1, Math.max(w / iw, h / ih) * 1.25);
  try {
    return await createImageBitmap(img, { resizeWidth: Math.max(1, Math.round(iw * k)), resizeHeight: Math.max(1, Math.round(ih * k)), resizeQuality: 'high' });
  } catch {
    return img;                     // 例如沒有尺寸的 SVG：直接畫
  }
}

/** 依序讀取一支影片的畫面（已縮放成窗格大小），可跳到任意時間 */
class FrameReader {
  constructor(track, w, h, fit) {
    this.sink = new MB.CanvasSink(track, { width: w, height: h, fit, poolSize: 4 });
    this.iter = null;
    this.cur = null;
    this.next = null;
  }
  async pull() {
    const r = await this.iter.next();
    return r.done ? null : r.value;
  }
  async restart(t) {
    if (this.iter) await this.iter.return();
    this.iter = this.sink.canvases(Math.max(0, t));
    this.cur = await this.pull();
    this.next = this.cur ? await this.pull() : null;
  }
  /** 回傳 t 秒（影片本身的時間）要顯示的畫面 */
  async frameAt(t) {
    const back = this.cur && t < this.cur.timestamp - 0.05;
    const jump = this.cur && this.next && t > this.next.timestamp + 2;
    if (!this.iter || back || jump) await this.restart(t);
    while (this.next && this.next.timestamp <= t + 1e-4) {
      this.cur = this.next;
      this.next = await this.pull();
    }
    return this.cur ? this.cur.canvas : null;
  }
  async close() { if (this.iter) await this.iter.return(); }
}

/** 依序讀取一支影片的聲音（轉成立體聲浮點數），供混音使用 */
class AudioReader {
  constructor(track) {
    this.sink = new MB.AudioSampleSink(track);
    this.iter = null;
    this.rate = track.sampleRate || 48000;
    this.L = new Float32Array(0);
    this.R = new Float32Array(0);
    this.bufStart = 0;
    this.fresh = true;
    this.done = false;
  }
  end() { return this.bufStart + this.L.length / this.rate; }
  async restart(t) {
    if (this.iter) await this.iter.return();
    this.iter = this.sink.samples(Math.max(0, t));
    this.L = new Float32Array(0);
    this.R = new Float32Array(0);
    this.bufStart = t;
    this.fresh = true;
    this.done = false;
  }
  /** 確保緩衝區涵蓋 [s0, s1]（影片本身的時間） */
  async ensure(s0, s1) {
    if (!this.iter || s0 < this.bufStart - 0.05 || s0 > this.end() + 1) await this.restart(s0);
    const drop = Math.floor((s0 - this.bufStart) * this.rate) - 8;
    if (drop > 0 && drop < this.L.length) {
      this.L = this.L.slice(drop);
      this.R = this.R.slice(drop);
      this.bufStart += drop / this.rate;
    }
    const addL = [], addR = [];
    let addLen = 0;
    while (!this.done && this.end() + addLen / this.rate < s1 + 2 / this.rate) {
      const r = await this.iter.next();
      if (r.done) { this.done = true; break; }
      const smp = r.value;
      if (this.fresh) { this.rate = smp.sampleRate; this.bufStart = smp.timestamp; this.fresh = false; }
      const n = smp.numberOfFrames;
      const gap = smp.timestamp - (this.end() + addLen / this.rate);
      let skip = 0;
      if (gap > 0.01) {
        const z = Math.round(gap * this.rate);
        addL.push(new Float32Array(z)); addR.push(new Float32Array(z)); addLen += z;
      } else if (gap < -0.01) {
        skip = Math.min(n, Math.round(-gap * this.rate));
      }
      const cnt = n - skip;
      if (cnt > 0) {
        const l = new Float32Array(cnt);
        smp.copyTo(l, { planeIndex: 0, format: 'f32-planar', frameOffset: skip, frameCount: cnt });
        let r2 = l;
        if (smp.numberOfChannels > 1) {
          r2 = new Float32Array(cnt);
          smp.copyTo(r2, { planeIndex: 1, format: 'f32-planar', frameOffset: skip, frameCount: cnt });
        }
        addL.push(l); addR.push(r2); addLen += cnt;
      }
      smp.close();
    }
    if (addLen) {
      const nl = new Float32Array(this.L.length + addLen), nr = new Float32Array(this.L.length + addLen);
      nl.set(this.L); nr.set(this.R);
      let o = this.L.length;
      for (let i = 0; i < addL.length; i++) { nl.set(addL[i], o); nr.set(addR[i], o); o += addL[i].length; }
      this.L = nl; this.R = nr;
    }
  }
  /** 把 s0 開始的 n 個輸出取樣（輸出取樣率 outRate）乘上音量後加進 data（平面立體聲）；inOff = 從影片第幾秒開始 */
  mixInto(data, n, s0, outRate, gain, dur, inOff = 0) {
    const L = this.L, R = this.R, len = L.length;
    if (!len) return;
    for (let i = 0; i < n; i++) {
      const st = s0 + i / outRate;
      if (st < 0 || st >= dur) continue;
      const pos = (st + inOff - this.bufStart) * this.rate;
      const i0 = Math.floor(pos);
      if (i0 < 0 || i0 >= len) continue;
      const i1 = i0 + 1 < len ? i0 + 1 : i0;
      const f = pos - i0;
      data[i] += (L[i0] + (L[i1] - L[i0]) * f) * gain;
      data[n + i] += (R[i0] + (R[i1] - R[i0]) * f) * gain;
    }
  }
  async close() { if (this.iter) await this.iter.return(); }
}

async function exportVideo(opt, fileHandle, onProgress) {
  const job = exportJob;
  onProgress(0, '讀取影片…');

  // 每支影片開啟一次（圖片不用，畫到的時候才解碼）
  const srcs = new Map();
  for (const L of S.layers) {
    if (srcs.has(L.m.id)) continue;
    const rt = S.files.get(L.m.id);
    if (!rt) throw new Error(`尚未開啟${isImageMedia(L.m) ? '圖片' : '影片'}「${L.m.name}」`);
    if (rt.isImage) { srcs.set(L.m.id, { image: rt, at: null }); continue; }
    const input = new MB.Input({ source: new MB.BlobSource(rt.file), formats: MB.ALL_FORMATS });
    const vt = await input.getPrimaryVideoTrack();
    if (!vt) throw new Error(`「${L.m.name}」找不到影像軌`);
    if (!(await vt.canDecode())) throw new Error(`這個瀏覽器無法解碼「${L.m.name}」的影像格式`);
    const at = await input.getPrimaryAudioTrack();
    const aOk = at && (await at.canDecode());
    const stats = await vt.computePacketStats(120);
    srcs.set(L.m.id, { vt, at: aOk ? at : null, fps: stats.averagePacketRate || 30 });
  }
  if (!srcs.size) throw new Error('沒有可以輸出的影片');

  // 輸出尺寸
  const { W: OW, H: OH } = S.out;
  let scale = 1;
  if (opt.res && Math.min(OW, OH) > opt.res) scale = opt.res / Math.min(OW, OH);
  const W = Math.max(2, Math.round(OW * scale / 2) * 2);
  const H = Math.max(2, Math.round(OH * scale / 2) * 2);

  let fps = Math.min(60, Math.max(...[...srcs.values()].filter(s => s.fps).map(s => s.fps)));
  if (Math.abs(fps - Math.round(fps)) < 0.02) fps = Math.round(fps);
  if (!(fps > 0)) fps = 30;

  const vCodec = await MB.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H });
  if (!vCodec) throw new Error('這個瀏覽器無法編碼影片（不支援 H.264 / VP9 / AV1）');
  const OUT_RATE = 48000;
  const audioLayers = opt.volume > 0 && P.mix.orig > 0 ? S.layers.filter(L => srcs.get(L.m.id).at && (L.m.volume ?? 100) > 0) : [];
  const clips = opt.volume > 0 ? P.audio.filter(a => clipBuf(a) && a.volume > 0) : [];
  const aCodec = audioLayers.length || clips.length
    ? await MB.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: OUT_RATE })
    : null;

  const quality = { high: MB.QUALITY_HIGH, medium: MB.QUALITY_MEDIUM, low: MB.QUALITY_LOW }[opt.quality] || MB.QUALITY_HIGH;
  let target, writable = null;
  if (fileHandle) {
    writable = await fileHandle.createWritable();
    target = new MB.StreamTarget(writable, { chunked: true });
  } else {
    target = new MB.BufferTarget();
  }
  const output = new MB.Output({
    format: new MB.Mp4OutputFormat(fileHandle ? {} : { fastStart: 'in-memory' }),
    target,
  });
  job.output = output;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const videoSource = new MB.CanvasSource(canvas, { codec: vCodec, bitrate: quality, keyFrameInterval: 2 });
  output.addVideoTrack(videoSource, { frameRate: fps });
  let audioSource = null;
  if (aCodec) {
    audioSource = new MB.AudioSampleSource({ codec: aCodec, bitrate: quality });
    output.addAudioTrack(audioSource);
  }
  await output.start();

  const ranges = keptRanges();
  const cuts = mergedCuts();
  const total = ranges.reduce((a, [s, e]) => a + (e - s), 0) || 1;
  const renderOpt = { primary: opt.primary, secondary: opt.secondary, subs: opt.subs, cmts: opt.cmts, editor: false };


  let vDone = 0, aDone = 0;
  const report = () => onProgress(Math.min(vDone, audioSource ? aDone : vDone) / total);

  const videoTask = async () => {
    const vls = S.layers.map(L => {
      const r = L.rect;
      const x = Math.round(r.x * W), y = Math.round(r.y * H);
      const w = Math.max(2, Math.round((r.x + r.w) * W) - x), h = Math.max(2, Math.round((r.y + r.h) * H) - y);
      const src = srcs.get(L.m.id);
      return { L, x, y, w, h, filter: lookFilter(L.m), image: src.image || null, bmp: null,
        reader: src.image ? null : new FrameReader(src.vt, w, h, L.fit) };
    });
    const release = async vl => {
      if (vl.reader) await vl.reader.close().catch(() => {});
      if (vl.bmp && vl.bmp.close) vl.bmp.close();
      vl.bmp = null;
    };
    // 交叉淡化：記住上一段最後一個畫面（不含字幕），下一段開頭疊在它上面慢慢浮現
    const crossOn = P.fx.trans === 'cross' && S.segs.length > 1;
    let snap = null, snapCtx = null, seg = null, segCtx = null;
    if (crossOn) {
      // snap：上一段最後一個畫面；seg：這一段先完整畫好，再整張以透明度疊上去（避免背景與各窗格的透明度疊加變暗）
      [snap, seg] = [0, 0].map(() => Object.assign(document.createElement('canvas'), { width: W, height: H }));
      snapCtx = snap.getContext('2d', { alpha: false });
      segCtx = seg.getContext('2d', { alpha: false });
    }
    try {
      for (const [a, b] of ranges) {
        const n = Math.max(1, Math.ceil((b - a) * fps - 1e-6));
        for (let k = 0; k < n; k++) {
          if (job.cancelled) return;
          const T = a + k / fps;
          const cur = segAt(T);
          const cross = crossOn ? crossAt(T) : null;
          const dc = cross ? segCtx : ctx;        // 這一格的影像先畫到哪裡
          dc.fillStyle = cur && cur.n > 1 ? P.grid.bg : '#000000';
          dc.fillRect(0, 0, W, H);
          for (const vl of vls) {
            if (vl.closed) continue;
            if (T >= vl.L.segEnd && !(cur && cur.id === vl.L.seg.id)) {
              // 段落結束：釋放解碼器 / 圖片
              vl.closed = true;
              await release(vl);
              continue;
            }
            if (!cur || cur.id !== vl.L.seg.id) continue;
            let local = T - vl.L.start;
            if (local < 0) continue;
            if (local >= vl.L.dur) {
              if (!vl.L.hold && T < S.duration - 1e-3) continue;
              local = Math.max(0, vl.L.dur - 0.001);
            }
            if (vl.image) {
              if (!vl.bmp) vl.bmp = await imageForExport(vl.image, vl.w, vl.h);
              drawImageLayer(dc, vl.bmp, vl.x, vl.y, vl.w, vl.h, vl.L.fit, motionAt(vl.L.it, local / vl.L.dur), vl.filter);
              continue;
            }
            const c = await vl.reader.frameAt(vl.L.in + local);
            if (!c) continue;
            if (vl.filter !== 'none') dc.filter = vl.filter;
            dc.drawImage(c, vl.x, vl.y, vl.w, vl.h);
            if (vl.filter !== 'none') dc.filter = 'none';
          }
          if (cross) {
            ctx.drawImage(snap, 0, 0);
            ctx.globalAlpha = cross.p;
            ctx.drawImage(seg, 0, 0);
            ctx.globalAlpha = 1;
          } else if (crossOn) snapCtx.drawImage(canvas, 0, 0);
          renderOverlay(ctx, W, H, T, renderOpt);
          const outT = mapTime(T, cuts);
          await videoSource.add(outT, 1 / fps);
          vDone = outT + 1 / fps;
          report();
        }
      }
      videoSource.close();
    } finally {
      for (const vl of vls) await release(vl);
    }
  };

  const audioTask = async () => {
    if (!audioSource) return;
    const als = audioLayers.map(L => ({ L, gain: (L.m.volume ?? 100) / 100 * P.mix.orig / 100 * opt.volume, reader: new AudioReader(srcs.get(L.m.id).at) }));
    const cls = clips.map(a => {
      const buf = clipBuf(a);
      return { a, rate: buf.sampleRate, L: buf.getChannelData(0), R: buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0) };
    });
    const fxOn = P.fx.fadeIn > 0 || P.fx.fadeOut > 0 || (P.fx.trans === 'black' && S.segs.length > 1);
    let music = new Float32Array(0);
    const CHUNK = 0.5;
    let outFrames = 0;
    try {
      for (const [a, b] of ranges) {
        for (let c0 = a; c0 < b - 1e-9; c0 += CHUNK) {
          if (job.cancelled) return;
          const c1 = Math.min(b, c0 + CHUNK);
          const n = Math.round(mapTime(c1, cuts) * OUT_RATE) - outFrames;
          if (n <= 0) continue;
          const data = new Float32Array(n * 2);
          for (const al of als) {
            const s0 = c0 - al.L.start, s1 = c1 - al.L.start;
            if (al.closed || s1 <= 0) continue;
            if (s0 >= al.L.dur) { al.closed = true; await al.reader.close().catch(() => {}); continue; }
            const inOff = al.L.in;
            await al.reader.ensure(inOff + Math.max(0, s0), inOff + Math.min(al.L.dur, s1));
            al.reader.mixInto(data, n, s0, OUT_RATE, al.gain, al.L.dur, inOff);
          }
          // 音樂 / 音效另外混，轉場時只壓低影片原音
          if (music.length < n * 2) music = new Float32Array(n * 2); else music.fill(0, 0, n * 2);
          for (const c of cls) {
            const a = c.a, dur = a.end - a.start;
            if (c1 <= a.start || c0 >= a.end) continue;
            const len = c.L.length, inS = Math.floor(a.in * c.rate), span = Math.max(1, len - inS);
            for (let i = 0; i < n; i++) {
              const local = c0 + i / OUT_RATE - a.start;
              if (local < 0 || local >= dur) continue;
              let k = Math.floor(local * c.rate);
              if (a.loop) k %= span;
              k += inS;
              if (k >= len) continue;
              const g = clipEnv(a, local) * opt.volume;
              music[i] += c.L[k] * g;
              music[n + i] += c.R[k] * g;
            }
          }
          if (fxOn) {
            for (let i = 0; i < n; i += 64) {
              const f = fxAt(c0 + i / OUT_RATE, cuts);
              const gm = f.master * f.media, gc = f.master;
              for (let j = i; j < Math.min(n, i + 64); j++) {
                data[j] *= gm; data[n + j] *= gm;
                music[j] *= gc; music[n + j] *= gc;
              }
            }
          }
          for (let i = 0; i < data.length; i++) {
            const v = data[i] + music[i];
            data[i] = v > 1 ? 1 : v < -1 ? -1 : v;
          }
          const smp = new MB.AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: OUT_RATE, timestamp: outFrames / OUT_RATE });
          await audioSource.add(smp);
          smp.close();
          outFrames += n;
          aDone = outFrames / OUT_RATE;
          report();
        }
      }
      audioSource.close();
    } finally {
      for (const al of als) await al.reader.close().catch(() => {});
    }
  };

  try {
    await Promise.all([videoTask(), audioTask()]);
    if (job.cancelled) {
      try { await output.cancel(); } catch { /* ignore */ }
      return 'cancelled';
    }
    onProgress(1, '寫入檔案…');
    await output.finalize();
  } catch (err) {
    if (job.cancelled) return 'cancelled';
    try { await output.cancel(); } catch { /* ignore */ }
    if (writable) { try { await writable.abort(); } catch { /* ignore */ } }
    throw err;
  }
  if (fileHandle) return 'saved';
  return new Blob([target.buffer], { type: 'video/mp4' });
}

// =====================================================================
// 全部重繪
// =====================================================================
function renderAll() {
  ensureGenBuffers();
  renderMediaPanel();
  renderFxPanel();
  renderLangSelects();
  renderLangTable();
  renderAiPanel();
  renderStyleForm();
  renderEditor();
  renderLists();
  renderTimeline();
  updateUndoButtons();
  requestRender();
}

// =====================================================================
// 事件綁定
// =====================================================================
bindEditor($('#subEditor'));
bindEditor($('#cmtEditor'));
bindEditor($('#audEditor'));

$('#openVideoBtn').addEventListener('click', () => $('#videoInput').click());
$('#openProjBtn').addEventListener('click', () => $('#projInput').click());
$('#saveProjBtn').addEventListener('click', saveProject);
$('#videoInput').addEventListener('change', e => {
  const relink = S.relinkId;
  S.relinkId = null;
  e.target.multiple = true;
  addMediaFiles(e.target.files, relink);
  e.target.value = '';
});
$('#projInput').addEventListener('change', e => { if (e.target.files[0]) openProjectFile(e.target.files[0]); e.target.value = ''; });
$('#subInput').addEventListener('change', e => { if (e.target.files[0]) importSubtitleFile(e.target.files[0]); e.target.value = ''; });
$('#importSubBtn').addEventListener('click', () => { if (!ready()) return toast('請先開啟影片'); $('#subInput').click(); });
$('#undoBtn').addEventListener('click', undo);
$('#redoBtn').addEventListener('click', redo);
$('#exportBtn').addEventListener('click', openExport);
$('#helpBtn').addEventListener('click', () => $('#helpDlg').showModal());
$('#playBtn').addEventListener('click', togglePlay);
$('#prevCueBtn').addEventListener('click', () => gotoCue(-1));
$('#nextCueBtn').addEventListener('click', () => gotoCue(1));
$('#addSubBtn').addEventListener('click', () => addSubtitle());
$('#addSubBtn2').addEventListener('click', () => addSubtitle());
$('#addCmtBtn').addEventListener('click', () => addComment());
$('#addCmtBtn2').addEventListener('click', () => addComment());
$('#markInBtn').addEventListener('click', () => setMark('in'));
$('#markOutBtn').addEventListener('click', () => setMark('out'));
$('#cutBtn').addEventListener('click', cutRange);
$('#keepBtn').addEventListener('click', keepRange);
$('#zoomInBtn').addEventListener('click', () => setZoom(S.zoom * 1.5));
$('#zoomOutBtn').addEventListener('click', () => setZoom(S.zoom / 1.5));
$('#zoomFitBtn').addEventListener('click', zoomFit);
$('#subSearch').addEventListener('input', renderLists);
$('#dispPrimary').addEventListener('change', e => { P.display.primary = e.target.value; commit(); renderAll(); });
$('#dispSecondary').addEventListener('change', e => { P.display.secondary = e.target.value; commit(); renderAll(); });
for (const b of $$('#tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));

// 點按鈕後移除焦點，避免空白鍵再次觸發按鈕
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('button');
  if (b && !b.closest('dialog')) b.blur();
});

// 拖曳檔案進視窗：影片 → 開啟；.json → 專案；.srt/.vtt → 匯入字幕
let dragDepth = 0;
const hasFiles = e => Array.from(e.dataTransfer?.types || []).includes('Files');
window.addEventListener('dragenter', e => { if (hasFiles(e)) { dragDepth++; document.body.classList.add('dragging'); } });
window.addEventListener('dragleave', e => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
/** 拖進來的檔案；資料夾會展開成裡面所有的檔案（依路徑排序）。
 *  handle / entry 要在 drop 事件當下取得；直接雙擊開啟（file://）時舊的 entry 讀法會失敗，所以優先用 getAsFileSystemHandle */
function droppedFiles(dt) {
  const list = Array.from(dt.items || []).filter(i => i.kind === 'file');
  const handleP = list.map(i => (i.getAsFileSystemHandle ? i.getAsFileSystemHandle().catch(() => null) : Promise.resolve(null)));
  const entries = list.map(i => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null));
  const files = Array.from(dt.files);
  if (!entries.some(en => en && en.isDirectory)) return Promise.resolve({ files, folder: false });
  const out = [];
  const walkHandle = async (dir, prefix) => {
    for await (const [name, h] of dir.entries()) {
      if (name.startsWith('.')) continue;
      if (h.kind === 'directory') await walkHandle(h, prefix + '/' + name);
      else out.push({ f: await h.getFile(), path: prefix + '/' + name });
    }
  };
  const walkEntry = async (en, prefix) => {
    if (en.name.startsWith('.')) return;
    if (en.isFile) {
      const f = await new Promise((res, rej) => en.file(res, rej)).catch(() => null);
      if (f) out.push({ f, path: prefix + en.name });
      return;
    }
    const reader = en.createReader();
    for (;;) {
      const batch = await new Promise((res, rej) => reader.readEntries(res, rej)).catch(() => []);
      if (!batch.length) break;
      for (const x of batch) await walkEntry(x, prefix + en.name + '/');
    }
  };
  return (async () => {
    const handles = await Promise.all(handleP);
    for (let k = 0; k < list.length; k++) {
      const h = handles[k], en = entries[k];
      try {
        if (h && h.kind === 'directory') { await walkHandle(h, h.name); continue; }
        if (h && h.kind === 'file') { out.push({ f: await h.getFile(), path: h.name }); continue; }
      } catch { /* 改用舊的讀法 */ }
      if (en) await walkEntry(en, '');
      else if (files[k]) out.push({ f: files[k], path: files[k].name });
    }
    if (!out.length) toast('瀏覽器讀不到拖進來的資料夾內容，請改用「＋ 加入影片 / 圖片」選取檔案', true);
    out.sort((a, b) => fileCollator.compare(a.path, b.path));
    return { files: out.map(x => x.f), folder: true };
  })();
}

window.addEventListener('drop', async e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  const toAudio = e.target.closest && e.target.closest('#tab-audio');
  const { files, folder } = await droppedFiles(e.dataTransfer);
  for (const f of files) {
    if (/\.json$/i.test(f.name)) openProjectFile(f);
    else if (/\.(srt|vtt)$/i.test(f.name)) importSubtitleFile(f);
  }
  const fonts = files.filter(f => /\.(ttf|otf|woff2?)$/i.test(f.name));
  if (fonts.length) importFontFiles(fonts);
  // 拖到「音訊」分頁的影片也當成音檔（只取聲音）
  const auds = files.filter(f => isAudioFile(f) || (toAudio && isVideoFile(f)));
  const vids = files.filter(f => isVisualFile(f) && !auds.includes(f));
  if (folder && files.length && !vids.length && !auds.length) toast('資料夾裡沒有可以使用的影片、圖片或音檔', true);
  if (vids.length) addMediaFiles(vids, null, folder).then(() => { if (auds.length) addAudioFiles(auds); });
  else if (auds.length) addAudioFiles(auds);
});

// 快捷鍵
document.addEventListener('keydown', e => {
  const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
  const mod = e.ctrlKey || e.metaKey;
  if ($('dialog[open]')) return;

  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(); return; }
  if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); $('#videoInput').click(); return; }
  if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); openExport(); return; }
  if (typing) return;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod || e.altKey) return;

  const t = player.currentTime;
  switch (e.key) {
    case ' ': e.preventDefault(); togglePlay(); break;
    case 'ArrowLeft': e.preventDefault(); seek(t - (e.shiftKey ? 5 : 1)); break;
    case 'ArrowRight': e.preventDefault(); seek(t + (e.shiftKey ? 5 : 1)); break;
    case ',': player.pause(); seek(t - FRAME); break;
    case '.': player.pause(); seek(t + FRAME); break;
    case 'ArrowUp': e.preventDefault(); gotoCue(-1); break;
    case 'ArrowDown': e.preventDefault(); gotoCue(1); break;
    case 'Home': seek(0); break;
    case 'End': seek(S.duration); break;
    case 'n': case 'N': e.preventDefault(); addSubtitle(); break;
    case 'c': case 'C': e.preventDefault(); addComment(); break;
    case 'i': case 'I': setMark('in'); break;
    case 'o': case 'O': setMark('out'); break;
    case 'x': case 'X': cutRange(); break;
    case 's': case 'S': splitSegment(); break;
    case '[': setSelectedEdge('start'); break;
    case ']': setSelectedEdge('end'); break;
    case 'Enter': if (S.sel) { e.preventDefault(); focusEditorText(); } break;
    case 'Delete': case 'Backspace': if (S.sel) { e.preventDefault(); deleteSelected(); } break;
    case 'Escape':
      if (S.mark.in != null || S.mark.out != null) { S.mark = { in: null, out: null }; renderMark(); }
      else if (S.sel) { S.sel = null; renderAll(); }
      break;
    case '+': case '=': setZoom(S.zoom * 1.5); break;
    case '-': setZoom(S.zoom / 1.5); break;
    case '?': $('#helpDlg').showModal(); break;
  }
});

window.addEventListener('beforeunload', e => {
  commit();
  autosave();
  if (S.dirty && (P.subtitles.length || P.comments.length)) { e.preventDefault(); e.returnValue = ''; }
});

new ResizeObserver(layoutStage).observe(stage);
new ResizeObserver(() => { renderTimeline(); }).observe(tlScroll);

if (!MB) toast('找不到 lib/mediabunny 檔案：波形與影片輸出功能無法使用', true);
computeLayers();
segSnapshot();
renderAudioLibrary();
renderAll();
layoutStage();
loadStoredFonts();

// 測試用
window.__editor = { get P() { return P; }, S, player, afterMediaChange, splitSegment, mergeWithPrev, moveSegment, AE, audioCache, clipBuf, fxAt, lookFilter, addGenSound, addAudioFiles, importFontFiles, userFonts, computeLayers, gridRects, renderAll, commit, mapTime, mergedCuts, keptRanges, buildSubtitleFile, parseSubtitleFile, wrapText, parseMasks, makeMasker, unmaskText, buildTranslationRequest, aiPrefs, seek, crossAt, motionAt, fitImagesToMusic, exportVideo };
})();
