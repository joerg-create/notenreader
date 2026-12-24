import { db } from './db.js';
import * as pdfjsLib from './vendor/pdf.min.mjs';
import { indexBackup, collectDocs, collectSetlists, fsList } from './forscore.js';
import { loadPhoto, rotateCanvas, warpQuad, enhance, makePdf, canvasToJpeg } from './scan.js';
import { initPractice } from './practice.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;

const APP_VERSION = '2.5.1';

/* ---------- Hilfsfunktionen ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : String(kid));
  }
  return el;
}

const ICONS = {
  note: '<path d="M10 17.5V3.5c2.2 1.6 6.6 3 6.8 7.2"/><ellipse cx="7" cy="17.8" rx="3.2" ry="2.5" transform="rotate(-20 7 17.8)"/>',
  lines: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  cloud: '<path d="M7 18.5h10.5a4 4 0 00.6-7.95A6 6 0 006.4 9.2 4.7 4.7 0 007 18.5z"/>',
  toolbox: '<rect x="3" y="7.5" width="18" height="12.5" rx="2"/><path d="M8.5 7.5V5.5a1.5 1.5 0 011.5-1.5h4a1.5 1.5 0 011.5 1.5v2"/><path d="M3 13h18"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/>',
  share: '<path d="M12 3.5v11"/><path d="M8 7.5l4-4 4 4"/><path d="M6 11H5.5a1.5 1.5 0 00-1.5 1.5v6A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5v-6a1.5 1.5 0 00-1.5-1.5H18"/>',
  morec: '<circle cx="12" cy="12" r="10" fill="currentColor" stroke="none" opacity=".9"/><circle cx="7.5" cy="12" r="1.3" fill="#222" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="#222" stroke="none"/><circle cx="16.5" cy="12" r="1.3" fill="#222" stroke="none"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  clefturn: '<path d="M10.2 21.2c1.2.3 2.1-.4 2-1.6L10.6 4.6c-.1-1.7 1.8-2.3 2.4-.9.8 1.9-1 3.9-3 5.4-1.9 1.5-2.7 3-2.3 4.6.5 1.9 2.4 2.7 4.2 2.2 1.6-.5 2.3-2 1.9-3.3-.4-1.3-1.9-1.9-3.1-1.2"/><path d="M17 4.5a7 7 0 0 1 3 5.5"/><path d="M20.8 7.6 20 10l-2.3-.9"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
  chev: '<path d="M9 18l6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
  cover: '<rect x="3" y="7" width="18" height="10" rx="1.5" fill="currentColor" fill-opacity=".85"/>',
  pointer: '<path d="M5 3l14 8-6 1.5L10 19z"/>',
  marker: '<path d="M9 11l-6 6v3h9l3-3"/><path d="M22 12l-4.6 4.6a2 2 0 01-2.8 0l-5.2-5.2a2 2 0 010-2.8L14 4"/>',
  eraser: '<path d="M20 20H9L4 15a2 2 0 010-2.8L13.2 3a2 2 0 012.8 0l4 4a2 2 0 010 2.8L11 19"/><path d="M8 10l6 6"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 000 11H13"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-9 9"/>',
  ruler: '<rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M6 8v3M9.5 8v4M13 8v3M16.5 8v4"/>',
  line: '<path d="M4 20L20 4"/>',
  staff: '<path d="M3 5h18M3 9.5h18M3 14h18M3 18.5h18" stroke-width="1.6"/>',
  brush: '<path d="M14 4l6 6-8.5 8.5a3 3 0 01-4.2 0l-1.8-1.8a3 3 0 010-4.2z"/><path d="M4 20l2.5-2.5"/>',
  lasso: '<path d="M7 18c-3-1.5-4-4-4-6.5C3 7 7 4 12 4s9 3 9 7-4 7-9 7c-1.2 0-2.3-.1-3.3-.4" stroke-dasharray="3 2.5"/><path d="M8.7 17.6L7 21"/>',
  metronome: '<path d="M9 3h6l4 18H5z"/><path d="M12 15l5-9"/><path d="M7.5 15h9"/>',
  rotate: '<path d="M20 12a8 8 0 11-2.3-5.7"/><path d="M20 4v5h-5"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  book: '<path d="M2 4h7a3 3 0 013 3v13a2 2 0 00-2-2H2z"/><path d="M22 4h-7a3 3 0 00-3 3v13a2 2 0 012-2h8z"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
  up: '<path d="M18 15l-6-6-6 6"/>',
  grip: '<path d="M5 8h14M5 12h14M5 16h14"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  rows: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  jump: '<path d="M4 17V9a5 5 0 015-5h6"/><path d="M12 1l3 3-3 3"/><path d="M14 13h6v6"/><path d="M20 13l-8 8"/>',
  moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
  parts: '<rect x="7" y="3" width="13" height="15" rx="1.5"/><path d="M4 7v12.5A1.5 1.5 0 005.5 21H15"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"/>',
  mic: '<rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M8.5 21h7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 017.8-1.2"/>',
  clock: '<circle cx="12" cy="12" r="9.5"/><path d="M12 7v5l3 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 2h6l1-2h5"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L2 12V2h10l8.6 8.6a2 2 0 010 2.8z"/><circle cx="7" cy="7" r="1.5"/>',
};
function icon(name) {
  const span = document.createElement('span');
  span.className = 'ic';
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  return span;
}
function hydrateIcons(root = document) {
  for (const el of $$('.ic[data-icon]', root)) {
    el.replaceWith(icon(el.dataset.icon));
  }
}

const DEFAULT_SETTINGS = { sort: 'title', view: 'auto', penSize: 2, hintClosed: false, libView: 'list', keepAwake: 'reading' };
const settings = (() => {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('nr-settings') || '{}') }; }
  catch { return { ...DEFAULT_SETTINGS }; }
})();
function saveSettings() { try { localStorage.setItem('nr-settings', JSON.stringify(settings)); } catch { /* egal */ } }

function toast(msg, ms = 2400) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- Dialoge ---------- */
function dialog({ title, body, actions = [], onOpen }) {
  return new Promise((resolve) => {
    const d = $('#dlg');
    let result = null;
    const close = (value) => { result = value; resolve(value); d.close(); };
    const primary = actions.find((a) => a.primary);
    const form = h('form', {
      class: 'dlg',
      onsubmit: (e) => { e.preventDefault(); if (primary) close(primary.value); },
    },
    title ? h('h2', {}, title) : null,
    h('div', { class: 'dlg-body' }, body),
    actions.length ? h('div', { class: 'dlg-actions' }, actions.map((a) => h('button', {
      type: 'button', class: `btn ${a.primary ? 'primary' : ''} ${a.danger ? 'danger' : ''}`,
      onclick: () => close(a.value),
    }, a.label))) : null);
    d.replaceChildren(form);
    d.onclose = () => { if (!d.open) resolve(result); }; // verspätetes close-Ereignis eines vorigen Dialogs ignorieren
    d.onclick = (e) => { if (e.target === d) close(null); };
    d.closeWith = close;
    zoomForget(); // 2.3.2: offene Finger vergessen, wenn ein Dialog aufgeht
    d.showModal();
    onOpen?.(d);
  });
}
async function confirmDialog(title, text, okLabel = 'Löschen') {
  const r = await dialog({
    title, body: h('p', {}, text),
    actions: [{ label: 'Abbrechen', value: null }, { label: okLabel, value: 'ok', primary: true, danger: true }],
  });
  return r === 'ok';
}
function field(label, input) { return h('label', { class: 'field' }, h('span', {}, label), input); }

/* ---------- Daten ---------- */
let scores = [];
let practice = null;
let setlists = [];
const state = { tab: 'library', query: '', openSetlist: null, filter: { instruments: '', genre: '', tags: '', composer: '' }, lib: 'all', selecting: false, selected: new Set() };

async function loadData() {
  [scores, setlists] = await Promise.all([db.all('scores'), db.all('setlists')]);
  await migrateScores();
  await syncBaseline();
}
const scoreById = (id) => scores.find((s) => s.id === id);

/* ---------- Import ---------- */
async function renderThumb(doc) {
  const page = await doc.getPage(1);
  const vp1 = page.getViewport({ scale: 1 });
  const scale = 320 / vp1.width;
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const url = c.toDataURL('image/jpeg', 0.78);
  c.width = c.height = 0;
  return url;
}

function titleFromFilename(name) {
  return name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Ohne Titel';
}

/* ---------- Tabellen (CSV/TSV) ---------- */
async function readTextSmart(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) {
    try { text = new TextDecoder('windows-1252').decode(buf); } catch { /* bleibt UTF-8 */ }
  }
  return text.replace(/^﻿/, '');
}
function parseTable(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const counts = { '\t': 0, ';': 0, ',': 0 };
  for (const ch of firstLine) if (ch in counts) counts[ch]++;
  const delim = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ',';
  const rows = [];
  let row = [], cell = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
      else cell += c;
    } else if (c === '"' && cell === '') inQ = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  const header = (rows.shift() || []).map((h0, i) => h0.trim() || `Spalte ${i + 1}`);
  return { header, rows: rows.map((r) => Object.fromEntries(header.map((k, i) => [k, (r[i] ?? '').trim()]))) };
}

// Zielfelder und typische Spaltennamen (deutsch, englisch, forScore)
const TABLE_FIELDS = [
  { key: 'file', label: 'Dateiname', multi: false, guess: ['file', 'filename', 'file name', 'datei', 'dateiname', 'path', 'pfad', 'pdf'] },
  { key: 'title', label: 'Titel', multi: false, guess: ['title', 'titel', 'name', 'stück', 'stueck'] },
  { key: 'ref', label: 'ID', multi: false, guess: ['id', 'reference', 'referenz', 'ref', 'nummer', 'nr', 'number', 'archivnummer', 'signatur'] },
  { key: 'composer', label: 'Komponist', multi: false, guess: ['composer', 'composers', 'komponist', 'komponisten', 'author', 'autor', 'artist', 'interpret'] },
  { key: 'instruments', label: 'Instrument(e)', multi: true, guess: ['instrument', 'instruments', 'instrumente', 'besetzung', 'stimme'] },
  { key: 'genre', label: 'Genre', multi: false, guess: ['genre', 'genres', 'gattung', 'stil', 'style', 'kategorie', 'category'] },
  { key: 'tags', label: 'Tags', multi: true, guess: ['tags', 'tag', 'schlagwörter', 'schlagworte', 'stichwörter', 'keywords', 'labels', 'label'] },
];
function guessMapping(header) {
  const norm = (s) => s.toLowerCase().replace(/[^a-zäöüß0-9 ]/g, '').trim();
  const map = {};
  const used = new Set();
  for (const f of TABLE_FIELDS) {
    const hits = header.filter((h0) => f.guess.includes(norm(h0)) && !used.has(h0));
    hits.forEach((h0) => used.add(h0));
    map[f.key] = f.multi ? hits : (hits[0] || '');
  }
  return map;
}
const splitMulti = (v) => splitList(String(v || '').replace(/[;|\n]/g, ','));
function normName(n) {
  return String(n || '').split(/[\\/]/).pop().normalize('NFC').toLowerCase()
    .replace(/\.(pdf|4sc)$/i, '').replace(/[_\s]+/g, ' ').trim();
}
function metaFromRow(row, map) {
  const one = (k) => (map[k] ? row[map[k]] || '' : '');
  const many = (k) => splitMulti((map[k] || []).map((col) => row[col]).join(','));
  const m = {
    title: one('title'), ref: one('ref'), composer: splitMulti(one('composer')).join(', '),
    genre: splitMulti(one('genre')).join(', '), instruments: many('instruments'), tags: many('tags'),
  };
  return m;
}

async function mappingDialog(table, pdfNames) {
  const map = guessMapping(table.header);
  const body = h('div', {});
  const draw = () => {
    const opts = (sel) => [h('option', { value: '' }, '– nicht verwenden –'), ...table.header.map((c) => h('option', { value: c, selected: c === sel }, c))];
    const rows = TABLE_FIELDS.map((f) => {
      if (!f.multi) {
        const s = h('select', { onchange: () => { map[f.key] = s.value; draw(); } }, opts(map[f.key]));
        return h('label', { class: 'map-row' }, h('span', {}, f.label), s);
      }
      return h('div', { class: 'map-row' }, h('span', {}, f.label),
        h('div', { class: 'chips' }, table.header.map((c) => h('button', {
          type: 'button', class: `chip${map[f.key].includes(c) ? ' on' : ''}`,
          onclick: () => { map[f.key] = map[f.key].includes(c) ? map[f.key].filter((x) => x !== c) : [...map[f.key], c]; draw(); },
        }, c))));
    });
    // Vorschau: Zuordnung der Zeilen zu PDFs bzw. vorhandenen Stücken
    const key = map.file || map.title;
    const names = new Set(pdfNames.map(normName));
    const known = new Set(scores.flatMap((s) => [normName(s.file || ''), normName(s.title)]));
    let hit = 0;
    for (const r of table.rows) { const n = normName(r[key]); if (n && (names.has(n) || known.has(n))) hit++; }
    const sample = table.rows[0] ? metaFromRow(table.rows[0], map) : null;
    body.replaceChildren(
      h('p', { class: 'note' }, `${table.rows.length} Zeilen gefunden. Ordne die Spalten den Feldern zu. Die Zeilen werden über den Dateinamen (oder sonst den Titel) mit den PDFs verbunden.`),
      ...rows,
      h('p', { class: `note match ${hit ? 'ok' : 'warn'}` }, key
        ? `${hit} von ${table.rows.length} Zeilen passen zu einem PDF.`
        : 'Bitte „Dateiname“ oder „Titel“ zuordnen.'),
      sample ? h('p', { class: 'note' }, 'Beispiel erste Zeile: ', h('b', {}, [sample.ref, sample.title, sample.composer, sample.instruments.join(', '), sample.genre, sample.tags.join(', ')].filter(Boolean).join(' · '))) : null,
    );
  };
  draw();
  const r = await dialog({
    title: 'Tabelle zuordnen', body,
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Übernehmen', value: 'ok', primary: true }],
  });
  return r === 'ok' && (map.file || map.title) ? map : null;
}

function applyMeta(s, m) {
  if (m.title) s.title = m.title;
  if (m.ref) s.ref = m.ref;
  if (m.composer) s.composer = m.composer;
  if (m.genre) s.genre = m.genre;
  if (m.instruments.length) s.instruments = m.instruments;
  if (m.tags.length) s.tags = m.tags;
}

/* ---------- Import ---------- */
const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isTable = (f) => /\.(csv|tsv|txt)$/i.test(f.name) || f.type === 'text/csv';

async function importFiles(fileList) {
  const all = [...fileList].filter((f) => !f.name.startsWith('.'));
  const fsFiles = all.filter(isForScoreBackup);
  if (fsFiles.length) { await importForScore(fsFiles); return; }
  const files = all.filter(isPdf);
  const tables = all.filter(isTable);
  const photos = all.filter(isImageFile);
  if (photos.length && !files.length && !tables.length) { scanFlow(photos); return; }
  if (!files.length && !tables.length) { toast('Bitte PDF-Dateien oder eine Tabelle (CSV) auswählen'); return; }
  try { await navigator.storage?.persist?.(); } catch { /* nicht unterstützt */ }

  // Tabelle mit Schlagwörtern einlesen und zuordnen lassen
  let lookup = null;
  if (tables.length) {
    try {
      const table = parseTable(await readTextSmart(tables[0]));
      if (!table.rows.length) throw new Error('leer');
      const map = await mappingDialog(table, files.map((f) => f.name));
      if (map) {
        const key = map.file || map.title;
        lookup = new Map();
        for (const r of table.rows) { const n = normName(r[key]); if (n && !lookup.has(n)) lookup.set(n, metaFromRow(r, map)); }
      } else if (!files.length) return;
    } catch (e) {
      console.error(e);
      toast(`„${tables[0].name}“ konnte nicht gelesen werden`);
      if (!files.length) return;
    }
  }

  // Nur Tabelle: vorhandene Stücke aktualisieren
  if (!files.length && lookup) {
    let n = 0;
    for (const s of scores) {
      const m = lookup.get(normName(s.file || '')) || lookup.get(normName(s.title));
      if (m) { applyMeta(s, m); await db.put('scores', s); n++; }
    }
    renderLibrary();
    toast(n ? `Schlagwörter für ${n} ${n === 1 ? 'Stück' : 'Stücke'} übernommen` : 'Keine Zeile passte zu einem vorhandenen Stück', 4000);
    return;
  }

  // Doppelte überspringen (gleicher Dateiname und gleiche Größe)
  const existing = new Set(scores.filter((s) => s.file).map((s) => `${normName(s.file)}|${s.size}`));
  const todo = files.filter((f) => !existing.has(`${normName(f.name)}|${f.size}`));
  const skipped = files.length - todo.length;

  let ok = 0, failed = 0, matched = 0;
  const newIds = [];
  importCancel = false;
  showProgress(0, todo.length);
  for (const [i, f] of todo.entries()) {
    if (importCancel) break;
    showProgress(i, todo.length, f.name);
    try {
      const buf = await f.arrayBuffer();
      const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
      let composer = '';
      try {
        const meta = await doc.getMetadata();
        const author = meta?.info?.Author;
        if (typeof author === 'string' && author.trim().length < 80) composer = author.trim();
      } catch { /* keine Metadaten */ }
      const thumb = await renderThumb(doc);
      const id = uid();
      await db.put('files', { id, data: buf });
      const s = { id, title: titleFromFilename(f.name), composer, ref: '', instruments: [], genre: '', tags: [], file: f.name, size: f.size, pages: doc.numPages, added: Date.now(), opened: 0, lastPage: 1, thumb };
      const m = lookup && (lookup.get(normName(f.name)) || lookup.get(normName(titleFromFilename(f.name))));
      if (m) { applyMeta(s, m); matched++; s.inbox = !(s.instruments.length || s.genre || s.tags.length); } else s.inbox = true;
      if (!s.ref) s.ref = nextRef();
      await db.put('scores', s);
      scores.push(s);
      newIds.push(id);
      ok++;
      await doc.destroy();
    } catch (e) {
      console.error(e);
      failed++;
    }
    if (i % 10 === 9) renderLibrary();
  }
  hideProgress();
  renderLibrary();

  const parts = [ok === 1 ? '1 Stück importiert' : `${ok} Stücke importiert`];
  if (lookup && ok) parts.push(`${matched} mit Schlagwörtern aus der Tabelle`);
  if (skipped) parts.push(`${skipped} schon vorhanden`);
  if (failed) parts.push(`${failed} nicht lesbar`);
  if (importCancel) parts.push('abgebrochen');
  if (!ok) { toast(parts.slice(1).join(', ') || 'Nichts importiert', 5000); return; }
  if (lookup || importCancel) { toast(parts.join(', '), 6000); if (state.tab === 'inbox') renderInbox(); return; }
  toast(parts.join(', ') + ' – bitte jetzt verschlagworten', 4000);
  setTab('inbox');
  const first = inboxList().findIndex((x) => x.id === newIds[0]);
  if (first >= 0) { inboxIndex = first; renderInbox(); }
}

let importCancel = false;
function showProgress(i, n, name = '') {
  const el = $('#progress');
  el.hidden = false;
  $('#progress-text').textContent = n ? `Importiere ${Math.min(i + 1, n)} von ${n}` : 'Importiere …';
  $('#progress-name').textContent = name;
  $('#progress-bar').style.width = n ? `${Math.round((i / n) * 100)}%` : '0%';
}
function hideProgress() { $('#progress').hidden = true; }

/* ---------- forScore-Sicherung (.4sb) ---------- */
const isForScoreBackup = (f) => /\.4s[bc]$/i.test(f.name);
const stripDir = (n) => n.replace(/^\{%[A-Z_]+%\}\//, '').replace(/^.*\//, '');

function parseRect(str) {
  const nums = String(str || '').match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi);
  return nums && nums.length >= 4 ? nums.map(Number) : null;
}

async function importForScore(files) {
  if (!Array.isArray(files)) files = [files];
  importCancel = false;
  showProgress(0, 0, 'forScore-Sicherung wird gelesen …');
  $('#progress-text').textContent = 'forScore-Sicherung wird gelesen …';
  let bk;
  try {
    bk = { entries: [], meta: {} };
    for (const [i, file] of files.entries()) {
      const one = await indexBackup(file, (f) => { $('#progress-bar').style.width = `${Math.round(((i + f) / files.length) * 100)}%`; });
      bk.entries.push(...one.entries);
      Object.assign(bk.meta, one.meta);
    }
    bk.read = (e) => e.read();
  } catch (e) {
    console.error(e);
    hideProgress();
    toast(e.message || 'Die Sicherung konnte nicht gelesen werden', 6000);
    return;
  }
  hideProgress();

  const docs = collectDocs(bk.meta);
  const fsSets = collectSetlists(bk.meta);
  const pdfEntries = bk.entries.filter((e) => /\.pdf$/i.test(e.name));
  const pngByFile = new Map();
  for (const e of bk.entries) {
    const m = stripDir(e.name).match(/^(.*)\|(\d+)\.png$/i);
    if (!m) continue;
    if (!pngByFile.has(m[1])) pngByFile.set(m[1], []);
    pngByFile.get(m[1]).push({ page: +m[2], entry: e });
  }
  const known = new Set(scores.filter((s) => s.file).map((s) => s.file.normalize('NFC')));
  const fresh = pdfEntries.filter((e) => !known.has(stripDir(e.name)));
  const annoPages = [...pngByFile.values()].reduce((a, l) => a + l.length, 0);
  const instruments = new Set(), genres = new Set(), libs = new Set();
  for (const d of docs.values()) {
    fsList(d.labels).forEach((x) => instruments.add(x));
    fsList(d.genre).forEach((x) => genres.add(x));
    fsList(d.libraries).forEach((x) => libs.add(x));
  }

  const optAnno = h('input', { type: 'checkbox', checked: true });
  const optSets = h('input', { type: 'checkbox', checked: true });
  const optLibs = h('input', { type: 'checkbox', checked: true });
  const preview = (set) => [...set].slice(0, 6).join(', ') + (set.size > 6 ? ' …' : '');
  const r = await dialog({
    title: files.length > 1 ? `${files.length} forScore-Dateien importieren` : 'forScore-Daten importieren',
    body: [
      h('p', {}, h('b', {}, `${pdfEntries.length} Stücke`), `, ${fsSets.length} Setlists und ${annoPages} Seiten mit Anmerkungen gefunden.`,
        known.size && fresh.length < pdfEntries.length ? ` ${pdfEntries.length - fresh.length} davon sind schon im Notenreader und werden übersprungen.` : ''),
      h('div', { class: 'section-title' }, 'So werden die Felder übernommen'),
      h('div', { class: 'map-table' },
        h('div', {}, h('span', {}, 'Titel, Komponist'), h('span', {}, '→ Titel, Komponist')),
        h('div', {}, h('span', {}, 'Labels'), h('span', {}, `→ Instrument (${preview(instruments) || '–'})`)),
        h('div', {}, h('span', {}, 'Genre'), h('span', {}, `→ Genre (${preview(genres) || '–'})`)),
        h('div', {}, h('span', {}, 'Referenz'), h('span', {}, '→ ID')),
        h('div', {}, h('span', {}, 'Schlagwörter'), h('span', {}, '→ Suchbegriffe (werden bei der Suche gefunden)')),
        h('div', {}, h('span', {}, 'Bewertung, Schwierigkeit'), h('span', {}, '→ werden mitgespeichert'))),
      h('label', { class: 'check-row' }, optLibs, h('span', {}, `Bibliotheken als Tags übernehmen (${preview(libs) || '–'})`)),
      h('label', { class: 'check-row' }, optSets, h('span', {}, `Setlists übernehmen (${fsSets.length})`)),
      h('label', { class: 'check-row' }, optAnno, h('span', {}, `Anmerkungen übernehmen (${annoPages} Seiten)`)),
      h('p', { class: 'note' }, 'Der Import kann bei vielen Stücken einige Minuten dauern. Du kannst ihn abbrechen und später erneut starten, schon übernommene Stücke werden dann übersprungen.'),
    ],
    actions: [{ label: 'Abbrechen', value: null }, { label: fresh.length ? `${fresh.length} Stücke importieren` : 'Nur Setlists aktualisieren', value: 'ok', primary: true }],
  });
  if (r !== 'ok') return;

  try { await navigator.storage?.persist?.(); } catch { /* egal */ }
  const fileToId = new Map(scores.filter((s) => s.file).map((s) => [s.file.normalize('NFC'), s.id]));
  let ok = 0, failed = 0, annos = 0;
  showProgress(0, fresh.length);
  for (const [i, e] of fresh.entries()) {
    if (importCancel) break;
    const fname = stripDir(e.name);
    showProgress(i, fresh.length, fname);
    try {
      const data = await bk.read(e);
      const doc = await pdfjsLib.getDocument({ data: data.slice(0) }).promise;
      const thumb = await renderThumb(doc);
      const m = docs.get(fname) || {};
      const id = uid();
      const added = m.added instanceof Date && !isNaN(m.added) ? m.added.getTime() : Date.now();
      const s = {
        id,
        title: String(m.title || '').trim() || titleFromFilename(fname),
        composer: fsList(m.composer).join(', '),
        ref: m.reference != null ? String(m.reference).trim() : '',
        instruments: fsList(m.labels),
        genre: fsList(m.genre).join(', '),
        tags: optLibs.checked ? fsList(m.libraries) : [],
        keywords: fsList(m.keywords).join(', '),
        rating: +m.rating || 0, difficulty: +m.difficulty || 0,
        file: fname, size: data.length, pages: doc.numPages, added, opened: 0, lastPage: 1, thumb, source: 'forScore',
      };
      await db.put('files', { id, data: data.buffer.byteLength === data.length ? data.buffer : data.slice().buffer });
      if (optAnno.checked) {
        for (const { page, entry } of pngByFile.get(fname) || []) {
          if (page < 1 || page > doc.numPages) continue;
          const png = await bk.read(entry);
          const pm = m.pages?.[page] || {};
          const rect = parseRect(pm.rect);
          const fs = rect && pm.zoom ? { zoom: +pm.zoom, rx: rect[0], ry: rect[1] } : {};
          await db.put('annos', { key: `${id}|${page}`, strokes: [], img: new Blob([png], { type: 'image/png' }), fs });
          annos++;
        }
      }
      await db.put('scores', s);
      scores.push(s);
      fileToId.set(fname, id);
      ok++;
      await doc.destroy();
    } catch (err) {
      console.error(fname, err);
      failed++;
    }
    if (i % 20 === 19) renderLibrary();
  }
  hideProgress();

  let setsAdded = 0;
  if (optSets.checked) {
    const names = new Set(setlists.map((sl) => sl.name.toLowerCase()));
    for (const fsSet of fsSets) {
      if (!fsSet.name || names.has(fsSet.name.toLowerCase())) continue;
      const items = fsSet.files.map((f) => fileToId.get(f)).filter(Boolean);
      if (!items.length) continue;
      const sl = { id: uid(), name: fsSet.name, items, created: Date.now(), source: 'forScore' };
      setlists.push(sl);
      await db.put('setlists', sl);
      names.add(fsSet.name.toLowerCase());
      setsAdded++;
    }
  }
  renderLibrary();
  if (state.tab === 'setlists') renderSetlists();
  const parts = [`${ok} Stücke importiert`];
  if (annos) parts.push(`${annos} Seiten mit Anmerkungen`);
  if (setsAdded) parts.push(`${setsAdded} Setlists`);
  if (failed) parts.push(`${failed} nicht lesbar`);
  if (importCancel) parts.push('abgebrochen, erneut starten zum Fortsetzen');
  await dialog({ title: 'forScore-Import fertig', body: h('p', {}, parts.join(', ') + '.'), actions: [{ label: 'OK', value: null, primary: true }] });
}

// Jede Auswahl ist ein <label> mit eigenem Datei-Feld darin. So öffnet der Browser den Datei-Dialog
// direkt durch den Klick (Safari blockiert sonst per Skript geöffnete Dialoge).
function pickOption({ iconName, title, sub, accept, multiple = false, directory = false, capture = null, onFiles }) {
  const input = h('input', { type: 'file', class: 'vh', accept: accept || null, multiple: multiple || null, webkitdirectory: directory || null, capture });
  input.addEventListener('change', () => {
    const files = [...(input.files || [])];
    const d = $('#dlg');
    if (d.open) d.closeWith(null);
    if (files.length) onFiles(files);
  });
  return h('label', { class: 'btn pick' }, input, icon(iconName),
    h('span', {}, h('b', {}, title), h('small', { class: 'sub' }, sub)));
}

async function importMenu() {
  const isTouchApple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const supportsDir = 'webkitdirectory' in document.createElement('input') && !isTouchApple;
  await dialog({
    title: 'Importieren',
    body: [
      h('div', { class: 'menu' },
        pickOption({ iconName: 'upload', title: 'forScore-Sicherung oder -Datei (.4sb, .4sc)', sub: 'Noten mit Schlagwörtern, Setlists und Anmerkungen aus forScore', multiple: true, onFiles: (f) => importFiles(f) }),
        scanCapture('Noten fotografieren', 'Mit der Kamera, auch mehrere Seiten zu einem Stück', (f) => scanFlow(f)),
        scanLibrary('Fotos von Noten', 'Aus der Fotos-App, Ecken anpassen und gerade ziehen', (f) => scanFlow(f)),
        pickOption({ iconName: 'plus', title: 'PDF-Dateien', sub: 'Eine oder viele Dateien, optional zusammen mit einer CSV-Tabelle', accept: 'application/pdf,.pdf,.csv,.tsv,text/csv,.4sb,.4sc', multiple: true, onFiles: (f) => importFiles(f) }),
        supportsDir ? pickOption({ iconName: 'folder', title: 'Ganzer Ordner', sub: 'Alle PDFs darin, auch in Unterordnern. Liegt eine CSV-Tabelle dabei, werden ihre Schlagwörter übernommen.', directory: true, multiple: true, onFiles: (f) => importFiles(f) }) : null,
        pickOption({ iconName: 'list', title: 'Nur Schlagwörter aus Tabelle', sub: 'CSV-Datei, z. B. Metadaten-Export aus forScore, für schon importierte Stücke', accept: '.csv,.tsv,.txt,text/csv', onFiles: (f) => importFiles(f) }),
        pickOption({ iconName: 'download', title: 'Notenreader-Sicherung', sub: 'Von einem anderen Gerät', accept: '.zip,.json,application/zip,application/json', onFiles: (f) => importBackup(f[0]) })),
      isTouchApple ? null : h('p', { class: 'note drop-hint' }, 'Tipp: Du kannst Dateien (PDFs, CSV, .4sb) auch einfach aus dem Finder in dieses Fenster ziehen.'),
    ],
    actions: [{ label: 'Abbrechen', value: null }],
  });
}

/* ---------- Schlagwörter ---------- */
const splitList = (v) => {
  const seen = new Set();
  return String(v || '').split(',').map((t) => t.trim()).filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
};
function valuesOf(s, key) {
  if (key === 'genre' || key === 'composer') return s[key] ? [s[key]] : [];
  return s[key] || [];
}
function allValues(key) {
  const m = new Map();
  for (const s of scores) for (const v of valuesOf(s, key)) if (!m.has(v.toLowerCase())) m.set(v.toLowerCase(), v);
  return [...m.values()].sort(collator.compare);
}
function nextRef() {
  let max = 0;
  for (const s of scores) if (/^\d+$/.test(s.ref || '')) max = Math.max(max, parseInt(s.ref, 10));
  return String(max + 1).padStart(4, '0');
}
function matchesQuery(s, q) {
  if (!q) return true;
  const hay = [s.title, s.composer, s.ref, s.genre, s.keywords, ...(s.instruments || []), ...(s.tags || [])].join(' ').toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}
function metaLine(s) {
  return [...(s.instruments || []), s.genre].filter(Boolean).join(' · ');
}
// Vorschlags-Chips unter einem Komma-Listen-Feld
function suggestChips(input, values) {
  if (!values.length) return null;
  return h('div', { class: 'chips' }, values.slice(0, 30).map((v) => h('button', {
    type: 'button', class: 'chip',
    onclick: () => {
      const list = splitList(input.value);
      if (!list.some((x) => x.toLowerCase() === v.toLowerCase())) list.push(v);
      input.value = list.join(', ');
    },
  }, v)));
}
function datalist(id, values) {
  return h('datalist', { id }, values.map((v) => h('option', { value: v })));
}

/* ---------- Bibliothek ---------- */
/* 2.0: Hauptseite mit Seitenleiste (Jörgs Wahl, Vorschlag B): links Bereiche, rechts die Liste */
const SIDE_PICKS = [['composer', 'Komponisten', 'user'], ['genre', 'Genres', 'book'], ['tags', 'Tags', 'tag'], ['instruments', 'Instrumente', 'music']];
const SORT_SEG = [['title', 'Titel'], ['composer', 'Komponist'], ['ref', 'ID'], ['genre', 'Genre'], ['opened', 'Zuletzt'], ['added', 'Neu']];
const NO_FILTER = () => ({ instruments: '', genre: '', tags: '', composer: '' });
const isWideSide = () => innerWidth >= 900;
function sideOpen(on) {
  document.body.classList.toggle('side-open', on);
  $('#side-backdrop').hidden = !on || isWideSide();
}
function activeFilter() { return Object.entries(state.filter).find(([, v]) => v) || null; }
function goLib(sec, filterKey, value) {
  state.lib = sec;
  state.filter = NO_FILTER();
  if (filterKey) state.filter[filterKey] = value;
  if (state.tab !== 'library') setTab('library');
  if (!isWideSide()) sideOpen(false);
  renderLibrary();
  window.scrollTo(0, 0);
}
function renderSide() {
  const side = $('#side');
  if (!side) return;
  const cur = state.tab === 'inbox' ? 'inbox' : state.lib || 'all';
  const fk = activeFilter()?.[0];
  const item = (label, ic, n, onclick, on) => h('button', { type: 'button', class: `side-it${on ? ' on' : ''}`, onclick },
    icon(ic), h('span', { class: 'side-l' }, label), n != null ? h('span', { class: 'side-n' }, String(n)) : null);
  side.replaceChildren(
    h('div', { class: 'side-h' }, 'Bibliothek'),
    item('Alle Noten', 'note', scores.length, () => goLib('all'), cur === 'all' && !fk),
    item('Zuletzt gespielt', 'clock', scores.filter((s) => s.opened).length, () => goLib('recent'), cur === 'recent'),
    item('Eingang', 'inbox', inboxList().length, () => { setTab('inbox'); if (!isWideSide()) sideOpen(false); }, cur === 'inbox'),
    item('Setlists', 'lines', setlists.length, () => goLib('setlists'), cur === 'setlists'),
    h('div', { class: 'side-h' }, 'Sortiert nach'),
    ...SIDE_PICKS.map(([k, l, ic]) => item(l, ic, allValues(k).length, () => goLib('pick:' + k), cur === 'pick:' + k || fk === k)),
    h('div', { class: 'side-foot' }, `Notenreader ${APP_VERSION}`));
}
function renderSortSeg(show) {
  const box = $('#sort-seg');
  box.hidden = !show;
  if (!show) return;
  box.replaceChildren(...SORT_SEG.map(([k, l]) => h('button', { type: 'button', class: settings.sort === k ? 'on' : '', onclick: () => {
    settings.sort = k; $('#sort').value = k; saveSettings(); renderLibrary(); window.scrollTo(0, 0);
  } }, l)));
}
// Setlists oder Werte-Liste (Komponisten, Genres, Tags, Instrumente) statt der Notenliste
function renderLibSection(sec) {
  const grid = $('#score-grid');
  grid.className = 'lib-list';
  renderSortSeg(false);
  $('#view-toggle').hidden = true; $('#btn-select').hidden = true; $('#lib-clear').hidden = true;
  $('#empty-library').hidden = true; $('#no-results').hidden = true;
  if (sec === 'setlists') {
    $('#lib-title').textContent = 'Setlists';
    $('#lib-count').textContent = setlists.length ? `${setlists.length}` : '';
    const sorted = setlists.slice().sort((a, b) => collator.compare(a.name, b.name));
    grid.replaceChildren(...[
      h('div', { class: 'sec-actions' }, h('button', { type: 'button', class: 'lib-clear', onclick: async () => { const sl = await createSetlistInPlace(); if (sl) editSetlist(sl, () => renderLibrary()); else renderLibrary(); } }, icon('plus'), 'Neue Setlist')),
      h('div', { class: 'rows' }, sorted.map((sl) => addSwipeRemove(h('div', { class: 'row-item' },
        h('button', { class: 'row-open', onclick: () => playSetlist(sl, 0), disabled: !slCount(sl) },
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, sl.name), h('span', { class: 'row-sub' }, stLabel(slCount(sl))))),
        h('button', { class: 'btn row-more', 'aria-label': `„${sl.name}“ bearbeiten`, title: 'Bearbeiten', onclick: () => editSetlist(sl, () => renderLibrary()) }, icon('edit'))),
      async () => { await deleteSetlist(sl); renderLibrary(); }, 'Löschen'))),
      !sorted.length ? h('p', { class: 'empty-small' }, 'Noch keine Setlists. Mit „Neue Setlist“ eine anlegen.') : null].filter(Boolean));
    renderAzBar([]);
    return;
  }
  const key = sec.slice(5);
  const label = SIDE_PICKS.find(([k]) => k === key)?.[1] || '';
  const counts = new Map();
  for (const s of scores) for (const v of valuesOf(s, key)) { const k = v.toLowerCase(); counts.set(k, (counts.get(k) || 0) + 1); }
  const q = state.query.trim().toLowerCase();
  const vals = allValues(key).filter((v) => !q || v.toLowerCase().includes(q));
  $('#lib-title').textContent = label;
  $('#lib-count').textContent = String(vals.length);
  const groups = [];
  for (const v of vals) { const l = initial(v); let g = groups[groups.length - 1]; if (!g || g.letter !== l) { g = { key: l, label: l, letter: l, items: [] }; groups.push(g); } g.items.push(v); }
  grid.replaceChildren(...groups.map((g) => h('section', { class: 'lib-group', 'data-letter': g.letter },
    h('h3', { class: 'group-head' }, h('span', {}, g.label)),
    h('div', { class: 'rows' }, g.items.map((v) => h('div', { class: 'row-item' },
      h('button', { class: 'row-open', onclick: () => goLib('all', key, v) },
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, v)),
        h('span', { class: 'row-ref' }, String(counts.get(v.toLowerCase()) || 0)))))))));
  if (!vals.length) grid.append(h('p', { class: 'empty-small' }, `Keine ${label}`));
  renderAzBar(vals.length > 30 ? groups : []);
}
function filteredScores() {
  const q = state.query.trim().toLowerCase();
  const f = state.filter;
  const eq = (arr, v) => !v || arr.some((x) => x.toLowerCase() === v.toLowerCase());
  const list = scores.filter((s) => matchesQuery(s, q)
    && eq(valuesOf(s, 'instruments'), f.instruments) && eq(valuesOf(s, 'genre'), f.genre) && eq(valuesOf(s, 'tags'), f.tags) && eq(valuesOf(s, 'composer'), f.composer || '')
    && (state.lib !== 'recent' || s.opened));
  const sorters = {
    title: (a, b) => collator.compare(a.title, b.title),
    composer: (a, b) => collator.compare(a.composer || '￿', b.composer || '￿') || collator.compare(a.title, b.title),
    ref: (a, b) => collator.compare(a.ref || '￿', b.ref || '￿'),
    genre: (a, b) => collator.compare(a.genre || '￿', b.genre || '￿') || collator.compare(a.title, b.title),
    opened: (a, b) => (b.opened || 0) - (a.opened || 0) || collator.compare(a.title, b.title),
    added: (a, b) => b.added - a.added,
  };
  return list.sort(state.lib === 'recent' ? sorters.opened : sorters[settings.sort] || sorters.title);
}

function toggleSelect(s) {
  if (state.selected.has(s.id)) state.selected.delete(s.id); else state.selected.add(s.id);
  renderLibrary();
}
function openOrSelect(s) {
  if (state.selecting) toggleSelect(s);
  else openReader([s.id], 0);
}

function scoreCard(s) {
  const selected = state.selected.has(s.id);
  return h('article', { class: `card${state.selecting ? ' selecting' : ''}${selected ? ' selected' : ''}${state.markId === s.id ? ' marked' : ''}`, 'data-id': s.id },
    h('button', {
      class: 'card-open', 'aria-label': state.selecting ? `${s.title} auswählen` : `${s.title} öffnen`, 'aria-pressed': state.selecting ? String(selected) : null,
      onclick: () => openOrSelect(s),
    },
    h('div', { class: 'thumb' },
      s.thumb ? h('img', { src: s.thumb, alt: '', loading: 'lazy', decoding: 'async' }) : null,
      s.ref ? h('span', { class: 'ref-badge' }, s.ref) : null,
      state.selecting ? h('span', { class: 'check' }, selected ? icon('check') : null) : null),
    h('div', { class: 'meta' },
      h('div', { class: 'title' }, s.title),
      h('div', { class: 'composer' }, s.composer || ' '),
      h('div', { class: 'info' }, metaLine(s) || `${s.pages} ${s.pages === 1 ? 'Seite' : 'Seiten'}`),
      s.tags?.length ? h('div', { class: 'tagline' }, s.tags.map((t) => h('span', { class: 'tag' }, t))) : null)),
    state.selecting ? null : h('button', { class: 'btn card-more', 'aria-label': `Optionen für ${s.title}`, onclick: (e) => { e.stopPropagation(); scoreMenu(s); } }, icon('more')));
}

// Kompakte Zeile für die Listenansicht
function scoreRow(s) {
  const selected = state.selected.has(s.id);
  return h('div', { class: `row-item${selected ? ' selected' : ''}${state.markId === s.id ? ' marked' : ''}`, 'data-id': s.id },
    h('button', {
      class: 'row-open', 'aria-label': state.selecting ? `${s.title} auswählen` : `${s.title} öffnen`, 'aria-pressed': state.selecting ? String(selected) : null,
      onclick: () => openOrSelect(s),
    },
    state.selecting ? h('span', { class: 'check' }, selected ? icon('check') : null) : null,
    h('span', { class: 'row-thumb' }, s.thumb ? h('img', { src: s.thumb, alt: '', loading: 'lazy', decoding: 'async' }) : null),
    h('span', { class: 'row-main' },
      h('span', { class: 'row-title' }, s.title),
      h('span', { class: 'row-sub' }, [s.composer, metaLine(s)].filter(Boolean).join(' · ') || `${s.pages} ${s.pages === 1 ? 'Seite' : 'Seiten'}`)),
    // ID rechts, damit alle Titel bündig untereinander stehen
    s.ref ? h('span', { class: 'row-ref', title: 'ID' }, s.ref) : null,
    s.tags?.length ? h('span', { class: 'row-tags' }, s.tags.slice(0, 3).map((t) => h('span', { class: 'tag' }, t)), s.tags.length > 3 ? h('span', { class: 'tag more' }, `+${s.tags.length - 3}`) : null) : null),
    state.selecting ? null : h('button', { class: 'btn row-more', 'aria-label': `Optionen für ${s.title}`, onclick: (e) => { e.stopPropagation(); scoreMenu(s); } }, icon('info')));
}

// Anfangsbuchstabe für Gruppen und Sprungleiste (Umlaute zum Grundbuchstaben)
function initial(v) {
  const c = String(v || '').trim().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
}
// Gruppen je nach Sortierung: [{ key, label, letter, items }]
function groupScores(list) {
  const sort = settings.sort;
  let keyOf;
  if (sort === 'title') keyOf = (s) => { const l = initial(s.title); return [l, l]; };
  else if (sort === 'composer') keyOf = (s) => (s.composer ? [s.composer, initial(s.composer)] : ['Ohne Komponist', '#']);
  else if (sort === 'genre') keyOf = (s) => (s.genre ? [s.genre, initial(s.genre)] : ['Ohne Genre', '#']);
  else if (sort === 'ref') keyOf = (s) => { const l = initial(s.ref); return s.ref ? [l === '#' ? '0–9' : l, l] : ['Ohne ID', '#']; };
  else return [{ key: '', label: '', letter: '', items: list }];
  const groups = [];
  let cur = null;
  for (const s of list) {
    const [label, letter] = keyOf(s);
    if (!cur || cur.label.toLowerCase() !== label.toLowerCase()) { cur = { key: label, label, letter, items: [] }; groups.push(cur); }
    cur.items.push(s);
  }
  return groups;
}

function renderFilters() {
  const box = $('#filters');
  const defs = [['instruments', 'Alle Instrumente'], ['genre', 'Alle Genres'], ['tags', 'Alle Tags']];
  const selects = [];
  for (const [key, label] of defs) {
    const counts = new Map();
    for (const s of scores) for (const v of valuesOf(s, key)) { const k = v.toLowerCase(); counts.set(k, (counts.get(k) || 0) + 1); }
    const vals = allValues(key);
    if (!vals.length) { state.filter[key] = ''; continue; }
    if (state.filter[key] && !vals.some((v) => v.toLowerCase() === state.filter[key].toLowerCase())) state.filter[key] = '';
    const sel = h('select', {
      'aria-label': label, class: state.filter[key] ? 'active' : '',
      onchange: () => { state.filter[key] = sel.value; renderLibrary(); window.scrollTo(0, 0); },
    }, h('option', { value: '' }, label), vals.map((v) => h('option', { value: v }, `${v} (${counts.get(v.toLowerCase()) || 0})`)));
    sel.value = state.filter[key];
    selects.push(sel);
  }
  const any = Object.values(state.filter).some(Boolean);
  box.replaceChildren(...selects);
  if (any) box.append(h('button', { class: 'btn small ghost', onclick: () => { state.filter = NO_FILTER(); renderLibrary(); } }, 'Filter zurücksetzen'));
  box.hidden = !selects.length;
}

function renderLibrary() {
  updateInboxBadge();
  renderFilters();
  renderSide();
  const sec = state.lib || 'all';
  if (sec === 'setlists' || sec.startsWith('pick:')) { renderLibSection(sec); return; }
  const af = activeFilter();
  $('#lib-title').textContent = af ? af[1] : sec === 'recent' ? 'Zuletzt gespielt' : 'Alle Noten';
  $('#lib-clear').hidden = !af;
  $('#view-toggle').hidden = false;
  renderSortSeg(sec !== 'recent');
  const list = filteredScores();
  const asList = settings.libView !== 'grid';
  const groups = sec === 'recent' ? [{ key: '', label: '', letter: '', items: list }] : groupScores(list);
  const grouped = groups.length > 1 || (groups[0] && groups[0].label);
  const container = $('#score-grid');
  container.className = asList ? 'lib-list' : 'lib-grid';
  container.replaceChildren(...groups.map((g) => h('section', { class: 'lib-group', id: g.label ? `grp-${encodeURIComponent(g.key)}` : null, 'data-letter': g.letter },
    grouped ? h('h3', { class: 'group-head' }, h('span', {}, g.label), h('span', { class: 'group-count' }, g.items.length)) : null,
    h('div', { class: asList ? 'rows' : 'grid' }, g.items.map(asList ? scoreRow : scoreCard)))));
  const filtered = state.query.trim() || Object.values(state.filter).some(Boolean);
  $('#lib-count').textContent = !scores.length ? '' : filtered || sec === 'recent' ? `${list.length} von ${scores.length} Stücken` : `${scores.length} Stücke`;
  for (const b of $$('#view-toggle button')) b.classList.toggle('active', b.dataset.view === (asList ? 'list' : 'grid'));
  renderAzBar(grouped && list.length > 30 ? groups : []);
  $('#empty-library').hidden = scores.length > 0;
  $('#no-results').hidden = !(scores.length && !list.length);
  $('#btn-select').hidden = !scores.length;
  $('#btn-select').textContent = state.selecting ? 'Fertig' : 'Auswählen';
  const bar = $('#select-bar');
  bar.hidden = !state.selecting;
  if (state.selecting) {
    for (const id of [...state.selected]) if (!scoreById(id)) state.selected.delete(id);
    const n = state.selected.size;
    $('#sel-count').textContent = n === 1 ? '1 ausgewählt' : `${n} ausgewählt`;
    $('#sel-all').textContent = list.length && list.every((s) => state.selected.has(s.id)) ? 'Keine' : 'Alle';
    for (const b of $$('#select-bar [data-needs-sel]')) b.disabled = !n;
  }
  document.body.classList.toggle('has-select-bar', state.selecting);
  if (state.reveal && $('#reader').hidden) revealMarked();
  renderResumeBar();
}

// Sprungleiste A–Z am rechten Rand
const AZ = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
function renderAzBar(groups) {
  const bar = $('#az-bar');
  const present = new Set(groups.map((g) => g.letter));
  bar.hidden = !groups.length;
  document.body.classList.toggle('has-az', !!groups.length);
  if (!groups.length) return;
  bar.replaceChildren(...AZ.map((l) => h('span', { class: present.has(l) ? 'on' : '', 'data-l': l }, l)));
}
function jumpToLetter(l) {
  const secs = $$('#score-grid .lib-group');
  let target = secs.find((s) => s.dataset.letter === l);
  if (!target) { // nächster vorhandener Buchstabe
    const i = AZ.indexOf(l);
    target = secs.find((s) => AZ.indexOf(s.dataset.letter) >= i) || secs[secs.length - 1];
  }
  if (!target) return;
  const top = target.getBoundingClientRect().top + window.scrollY - $('.topbar').offsetHeight - ($('#lib-head')?.offsetHeight || 0) + 1;
  window.scrollTo(0, Math.max(0, top));
  const bubble = $('#az-bubble');
  bubble.textContent = l; bubble.hidden = false;
  clearTimeout(jumpToLetter.t);
  jumpToLetter.t = setTimeout(() => { bubble.hidden = true; }, 600);
}
function bindAzBar() {
  const bar = $('#az-bar');
  let active = false;
  const at = (e) => {
    const r = bar.getBoundingClientRect();
    const i = Math.floor(((e.clientY - r.top) / r.height) * AZ.length);
    const l = AZ[Math.max(0, Math.min(AZ.length - 1, i))];
    if (l !== at.last) { at.last = l; jumpToLetter(l); }
  };
  bar.addEventListener('pointerdown', (e) => { active = true; at.last = null; bar.setPointerCapture(e.pointerId); e.preventDefault(); at(e); });
  bar.addEventListener('pointermove', (e) => { if (active) at(e); });
  const end = () => { active = false; };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
}

function setSelecting(on) {
  state.selecting = on;
  state.selected.clear();
  renderLibrary();
}

async function scoreMenu(s) {
  const r = await dialog({
    title: s.title,
    body: h('div', { class: 'menu' },
      h('button', { type: 'button', class: 'btn', onclick: () => $('#dlg').closeWith('edit') }, icon('edit'), 'Titel und Schlagwörter bearbeiten'),
      h('button', { type: 'button', class: 'btn', onclick: () => $('#dlg').closeWith('retag') }, icon('tag'), 'Neu taggen im Eingang'),
      h('button', { type: 'button', class: 'btn', onclick: () => $('#dlg').closeWith('setlist') }, icon('list'), 'Zu Setlist hinzufügen'),
      h('button', { type: 'button', class: 'btn danger', onclick: () => $('#dlg').closeWith('delete') }, icon('trash'), 'Löschen')),
    actions: [{ label: 'Schließen', value: null }],
  });
  if (r === 'edit') editScore(s);
  else if (r === 'setlist') addToSetlistDialog([s.id]);
  else if (r === 'retag') sendToInbox([s.id]);
  else if (r === 'delete') deleteScore(s);
}

function refConflict(ref, exceptId) {
  if (!ref) return null;
  return scores.find((x) => x.id !== exceptId && (x.ref || '').toLowerCase() === ref.toLowerCase()) || null;
}

/* ---------- Stimmen verknüpfen: Stücke mit gleicher score.group gehören zusammen ---------- */
const partsOf = (s) => (s?.group ? scores.filter((x) => x.group === s.group) : []);
const partLabel = (x) => [x.title, (x.instruments || []).join(', ')].filter(Boolean).join(' · ');
async function savePartGroup(s, memberIds) {
  const members = memberIds.map(scoreById).filter((x) => x && x !== s);
  const old = partsOf(s);
  if (!members.length) {
    if (s.group) {
      s.group = ''; await db.put('scores', s);
      const rest = old.filter((x) => x !== s);
      if (rest.length === 1) { rest[0].group = ''; await db.put('scores', rest[0]); }
    }
    return;
  }
  const gid = s.group || members.find((m) => m.group)?.group || 'g' + uid();
  // Bisherige Gruppen der neuen Mitglieder zusammenführen
  const all = new Set([s, ...members]);
  for (const m of members) for (const x of partsOf(m)) all.add(x);
  for (const x of old) if (!all.has(x)) { x.group = ''; await db.put('scores', x); }
  for (const x of all) if (x.group !== gid) { x.group = gid; await db.put('scores', x); }
}
function partsEditor(s) {
  let ids = partsOf(s).filter((x) => x !== s).map((x) => x.id);
  const box = h('div', { class: 'parts-ed' });
  const opts = scores.filter((x) => x !== s).sort((a, b) => collator.compare(a.title, b.title));
  const optLabel = (x) => `${x.title}${x.instruments?.length ? ' · ' + x.instruments.join(', ') : ''}${x.ref ? ' · ID ' + x.ref : ''}`;
  const dlId = 'dl-parts-' + s.id;
  const input = h('input', { list: dlId, autocomplete: 'off', placeholder: 'Titel eingeben und auswählen' });
  const add = () => {
    const v = input.value.trim();
    const hit = opts.find((x) => optLabel(x) === v) || opts.find((x) => x.title.toLowerCase() === v.toLowerCase());
    if (!hit) { toast('Stück nicht gefunden'); return; }
    if (!ids.includes(hit.id)) ids.push(hit.id);
    input.value = '';
    draw();
  };
  input.addEventListener('change', () => { if (opts.some((x) => optLabel(x) === input.value.trim())) add(); });
  const draw = () => box.replaceChildren(
    ids.length ? h('div', { class: 'chips' }, ids.map(scoreById).filter(Boolean).map((x) => h('span', { class: 'chip on' }, partLabel(x),
      h('button', { type: 'button', class: 'chip-x', 'aria-label': 'Entfernen', onclick: () => { ids = ids.filter((i) => i !== x.id); draw(); } }, '×'))))
      : h('p', { class: 'dlg-note' }, 'Andere Stimmen oder Fassungen desselben Stücks (z. B. Tenorhorn und Bariton, Partitur und Einzelstimme). In der Leseansicht wechselst du dann mit einem Tipp, auf derselben Seite.'),
    h('div', { class: 'parts-add' }, input, h('button', { type: 'button', class: 'btn small', onclick: add }, 'Verknüpfen')),
    h('datalist', { id: dlId }, opts.map((x) => h('option', { value: optLabel(x) }))));
  draw();
  return { el: box, ids: () => ids };
}
async function chooseParts() {
  const list = partsOf(R.score);
  if (list.length < 2) return;
  showChrome(true, false);
  const r = await dialog({
    title: 'Stimme wechseln',
    body: h('div', { class: 'menu' }, list.map((x) => h('button', {
      type: 'button', class: `btn pick${x === R.score ? ' current' : ''}`, onclick: () => $('#dlg').closeWith(x.id),
    }, icon(x === R.score ? 'check' : 'parts'), h('span', {}, h('b', {}, x.title), h('small', { class: 'sub' }, (x.instruments || []).join(', ') || (x === R.score ? 'gerade offen' : '')))))),
    actions: [{ label: 'Abbrechen', value: null }],
  });
  showChrome(true);
  if (!r || r === R.score.id) return;
  const page = R.page;
  R.queue[R.qi] = r;
  await loadScore(r, page);
  toast(`Stimme: ${partLabel(R.score)}`);
}

async function editScore(s) {
  const title = h('input', { value: s.title, autocomplete: 'off' });
  const ref = h('input', { value: s.ref || '', autocomplete: 'off', placeholder: nextRef() });
  const composer = h('input', { value: s.composer || '', autocomplete: 'off', placeholder: 'z. B. J. S. Bach', list: 'dl-composer' });
  const instruments = h('input', { value: (s.instruments || []).join(', '), autocomplete: 'off', placeholder: 'z. B. Klavier, Violine' });
  const genre = h('input', { value: s.genre || '', autocomplete: 'off', placeholder: 'z. B. Barock, Jazz, Kirchenmusik', list: 'dl-genre' });
  const tags = h('input', { value: (s.tags || []).join(', '), autocomplete: 'off', placeholder: 'z. B. Weihnachten, Vorspiel' });
  const keywords = h('input', { value: s.keywords || '', autocomplete: 'off', placeholder: 'weitere Begriffe für die Suche' });
  const composers = [...new Set(scores.map((x) => x.composer).filter(Boolean))].sort(collator.compare);
  const parts = partsEditor(s);
  const r = await dialog({
    title: 'Stück bearbeiten',
    body: [
      // Fokus nicht ins Titelfeld, damit auf dem iPhone nicht sofort die Tastatur aufgeht
      h('div', { tabindex: '-1', autofocus: '', style: 'outline:none;height:0' }),
      field('Titel', title),
      field('Tags, mit Komma getrennt', tags), suggestChips(tags, allValues('tags')),
      h('div', { class: 'field-row' }, field('ID', ref), field('Genre', genre)),
      field('Komponist / Interpret', composer),
      field('Instrument(e), mit Komma getrennt', instruments), suggestChips(instruments, allValues('instruments')),
      field('Suchbegriffe', keywords),
      h('div', { class: 'field' }, h('span', {}, 'Verknüpfte Stimmen'), parts.el),
      datalist('dl-genre', allValues('genre')), datalist('dl-composer', composers),
    ],
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Sichern', value: 'save', primary: true }],
  });
  if (r !== 'save') return;
  const newRef = ref.value.trim();
  const clash = newRef !== (s.ref || "") && refConflict(newRef, s.id);
  if (clash && !await confirmDialog('ID schon vergeben', `Die ID ${newRef} hat bereits „${clash.title}“. Trotzdem sichern?`, 'Trotzdem sichern')) return;
  s.title = title.value.trim() || s.title;
  s.ref = newRef;
  s.composer = composer.value.trim();
  s.instruments = splitList(instruments.value);
  s.genre = genre.value.trim();
  s.tags = splitList(tags.value);
  s.keywords = keywords.value.trim();
  s.inbox = false;
  await db.put('scores', s);
  await savePartGroup(s, parts.ids());
  if (!$('#reader').hidden && R.score) updateReaderInfo();
  if (state.tab === 'inbox') renderInbox();
  renderLibrary();
  if (state.tab === 'setlists') renderSetlists();
  toast('Gesichert');
}

// Mehrere Stücke auf einmal verschlagworten
async function bulkTagDialog(ids, { title, intro, cancelLabel = 'Abbrechen' } = {}) {
  const list = ids.map(scoreById).filter(Boolean);
  if (!list.length) return;
  const instruments = h('input', { autocomplete: 'off', placeholder: 'unverändert lassen' });
  const genre = h('input', { autocomplete: 'off', placeholder: 'unverändert lassen', list: 'dl-genre2' });
  const addTags = h('input', { autocomplete: 'off', placeholder: 'z. B. Weihnachten' });
  const removeTags = h('input', { autocomplete: 'off', placeholder: 'optional' });
  const composer = h('input', { autocomplete: 'off', placeholder: 'unverändert lassen' });
  const r = await dialog({
    title: title || `${list.length} Stücke verschlagworten`,
    body: [
      intro ? h('p', { class: 'note' }, intro) : null,
      h('p', { class: 'note' }, 'Leere Felder bleiben bei allen Stücken unverändert.'),
      field('Instrument(e) setzen', instruments), suggestChips(instruments, allValues('instruments')),
      field('Genre setzen', genre), datalist('dl-genre2', allValues('genre')),
      field('Komponist setzen', composer),
      field('Tags hinzufügen', addTags), suggestChips(addTags, allValues('tags')),
      field('Tags entfernen', removeTags),
    ],
    actions: [{ label: cancelLabel, value: null }, { label: 'Übernehmen', value: 'ok', primary: true }],
  });
  if (r !== 'ok') return;
  const inst = splitList(instruments.value);
  const add = splitList(addTags.value);
  const rem = splitList(removeTags.value).map((t) => t.toLowerCase());
  for (const s of list) {
    if (inst.length) s.instruments = inst;
    if (genre.value.trim()) s.genre = genre.value.trim();
    if (composer.value.trim()) s.composer = composer.value.trim();
    if (add.length || rem.length) s.tags = splitList([...(s.tags || []), ...add].join(',')).filter((t) => !rem.includes(t.toLowerCase()));
    if (inst.length || genre.value.trim() || add.length) s.inbox = false;
    await db.put('scores', s);
  }
  renderLibrary();
  toast(list.length === 1 ? '1 Stück aktualisiert' : `${list.length} Stücke aktualisiert`);
}

async function migrateScores() {
  // Ältere Einträge bekommen fortlaufende IDs und die neuen Felder
  const missing = scores.filter((s) => s.ref === undefined).sort((a, b) => a.added - b.added);
  for (const s of missing) { s.ref = nextRef(); }
  for (const s of scores) {
    let changed = missing.includes(s);
    if (!Array.isArray(s.instruments)) { s.instruments = []; changed = true; }
    if (typeof s.genre !== 'string') { s.genre = ''; changed = true; }
    if (!Array.isArray(s.tags)) { s.tags = []; changed = true; }
    if (changed) await db.put('scores', s);
  }
}

async function deleteScore(s) {
  if (!await confirmDialog('Stück löschen?', `„${s.title}“ und alle Anmerkungen darin werden von diesem Gerät gelöscht.`)) return;
  addTomb('score', syncKey(s));
  await db.del('scores', s.id);
  await db.del('files', s.id);
  await db.del('files', 'audio|' + s.id);
  await db.delPrefix('files', 'rec|' + s.id + '|');
  await db.delPrefix('annos', s.id + '|');
  scores = scores.filter((x) => x.id !== s.id);
  for (const sl of setlists) {
    if (sl.items.includes(s.id)) { sl.items = sl.items.filter((x) => x !== s.id); await db.put('setlists', sl); }
  }
  renderLibrary();
  if (state.tab === 'inbox') renderInbox();
  toast('Gelöscht');
}

async function addToSetlistDialog(ids) {
  const nameInput = h('input', { placeholder: 'Name der neuen Setlist', autocomplete: 'off' });
  const body = h('div', {},
    setlists.length ? h('div', { class: 'menu' }, setlists.slice().sort((a, b) => collator.compare(a.name, b.name)).map((sl) =>
      h('button', { type: 'button', class: 'btn', onclick: () => $('#dlg').closeWith('sl:' + sl.id) }, icon('list'),
        sl.name, h('span', { class: 'note', style: 'margin-left:auto' }, ids.length === 1 && sl.items.includes(ids[0]) ? 'schon enthalten' : `${slCount(sl)}`)))) : null,
    h('div', { class: 'section-title' }, 'Neue Setlist'),
    h('label', { class: 'field' }, nameInput));
  const r = await dialog({
    title: ids.length === 1 ? 'Zu Setlist hinzufügen' : `${ids.length} Stücke zu Setlist hinzufügen`, body,
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Neu anlegen', value: 'new', primary: true }],
  });
  let sl;
  if (r === 'new') {
    const name = nameInput.value.trim();
    if (!name) { toast('Bitte einen Namen eingeben'); return; }
    sl = { id: uid(), name, items: [], created: Date.now() };
    setlists.push(sl);
  } else if (r?.startsWith('sl:')) {
    sl = setlists.find((x) => x.id === r.slice(3));
  }
  if (!sl) return;
  sl.items.push(...ids);
  await db.put('setlists', sl);
  toast(`Zu „${sl.name}“ hinzugefügt`);
  if (state.tab === 'setlists') renderSetlists();
}

/* ---------- Setlists ---------- */
function renderSetlists() {
  const root = $('#view-setlists');
  if (state.openSetlist) {
    const sl = setlists.find((x) => x.id === state.openSetlist);
    if (sl) { root.replaceChildren(setlistDetail(sl)); return; }
    state.openSetlist = null;
  }
  const sorted = setlists.slice().sort((a, b) => collator.compare(a.name, b.name));
  root.replaceChildren(
    h('div', { class: 'sl-head' }, h('h2', {}, 'Setlists'),
      h('div', { class: 'sl-head-btns' },
        sorted.length ? h('button', { class: 'btn danger', onclick: deleteAllSetlists }, icon('trash'), 'Alle löschen') : null,
        h('button', { class: 'btn primary', onclick: newSetlist }, icon('plus'), 'Neue Setlist'))),
    sorted.length ? h('div', { class: 'list' }, sorted.map((sl) => h('div', { class: 'row' },
      h('div', { class: 'grow', onclick: () => { state.openSetlist = sl.id; renderSetlists(); } },
        h('div', { class: 't' }, sl.name),
        h('div', { class: 's' }, `${sl.items.length} ${sl.items.length === 1 ? 'Stück' : 'Stücke'}`)),
      h('button', { class: 'btn icon', 'aria-label': `${sl.name} spielen`, disabled: !sl.items.length, onclick: () => playSetlist(sl, 0) }, icon('play')),
      h('button', { class: 'btn icon ghost', 'aria-label': 'Öffnen', onclick: () => { state.openSetlist = sl.id; renderSetlists(); } }, icon('chev')))))
      : h('div', { class: 'empty' }, h('h2', {}, 'Noch keine Setlists'),
        h('p', {}, 'Stelle Stücke für ein Konzert, eine Probe oder einen Gottesdienst in der richtigen Reihenfolge zusammen.')));
}

async function deleteAllSetlists() {
  const n = setlists.length;
  if (!n) return;
  if (!await confirmDialog('Alle Setlists löschen?', `${n} ${n === 1 ? 'Setlist wird' : 'Setlists werden'} gelöscht. Die Noten selbst bleiben erhalten.`, 'Alle löschen')) return;
  for (const sl of setlists) {
    if (sl.sid) addTomb('set', sl.sid);
    await db.del('setlists', sl.id);
  }
  setlists = [];
  state.openSetlist = null;
  renderSetlists();
  toast(`${n} ${n === 1 ? 'Setlist' : 'Setlists'} gelöscht`);
}

async function newSetlist() {
  const name = h('input', { placeholder: 'z. B. Probe Donnerstag', autocomplete: 'off' });
  const r = await dialog({
    title: 'Neue Setlist', body: field('Name', name),
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Anlegen', value: 'ok', primary: true }],
    onOpen: () => name.focus(),
  });
  if (r !== 'ok' || !name.value.trim()) return;
  const sl = { id: uid(), name: name.value.trim(), items: [], created: Date.now() };
  setlists.push(sl);
  await db.put('setlists', sl);
  state.openSetlist = sl.id;
  renderSetlists();
  pickScores(sl);
}

function setlistDetail(sl) {
  const save = () => db.put('setlists', sl);
  const nameInput = h('input', { value: sl.name, 'aria-label': 'Name der Setlist', onchange: () => { sl.name = nameInput.value.trim() || sl.name; save(); } });
  const lr = state.lastRead;
  let curIdx = -1;
  if (lr && lr.sl === sl.id) {
    // Position in der Setlist (fehlende Stücke zählen beim Spielen nicht mit)
    const live = sl.items.map((id, i) => [id, i]).filter(([id]) => scoreById(id));
    curIdx = live[lr.qi]?.[0] === lr.id ? live[lr.qi][1] : sl.items.indexOf(lr.id);
  } else if (lr) curIdx = sl.items.indexOf(lr.id);
  if (curIdx >= 0) setTimeout(() => document.querySelector('#view-setlists .row.current')?.scrollIntoView({ block: 'center' }), 0);
  const items = sl.items.map((id, i) => {
    const s = scoreById(id);
    if (!s) return null;
    return addSwipeRemove(h('div', { class: `row${i === curIdx ? ' current' : ''}`, 'data-i': i },
      h('span', { class: 'sl-grip', 'aria-label': 'Ziehen zum Verschieben', title: 'Ziehen zum Verschieben', onpointerdown: (e) => startDrag(e) }, icon('grip')),
      h('span', { class: 'num' }, i + 1),
      h('div', { class: 'mini-thumb' }, s.thumb ? h('img', { src: s.thumb, alt: '' }) : null),
      h('div', { class: 'grow', onclick: () => playSetlist(sl, i) },
        h('div', { class: 't' }, s.title), h('div', { class: 's' }, [s.composer, s.ref ? `ID ${s.ref}` : ''].filter(Boolean).join(' · ') || `${s.pages} Seiten`)),
      h('div', { class: 'btns' },
        h('button', { class: 'btn icon small', 'aria-label': 'Nach oben', disabled: i === 0, onclick: () => move(i, -1) }, icon('up')),
        h('button', { class: 'btn icon small', 'aria-label': 'Nach unten', disabled: i === sl.items.length - 1, onclick: () => move(i, 1) }, icon('down')),
        h('button', { class: 'btn icon small', 'aria-label': 'Aus Setlist entfernen', onclick: () => removeFromSetlist(sl, i) }, icon('x')))), () => removeFromSetlist(sl, i));
  });
  function move(i, d) {
    const [x] = sl.items.splice(i, 1);
    sl.items.splice(i + d, 0, x);
    save(); renderSetlists();
  }
  // Ziehen am Anfasser: Zeile folgt dem Finger, die anderen rücken nach
  function startDrag(e) {
    const row = e.currentTarget.closest('.row');
    const list = row.parentElement;
    const rows = [...list.children];
    const from = rows.indexOf(row);
    const idx = rows.map((r) => +r.dataset.i);
    const rects = rows.map((r) => r.getBoundingClientRect());
    const hgt = rects[from].height;
    const y0 = e.clientY;
    let to = from;
    e.preventDefault();
    row.classList.add('dragging');
    list.classList.add('sorting');
    const scroller = list.closest('.view, main, #view-setlists') || document.scrollingElement;
    const onMove = (ev) => {
      const dy = ev.clientY - y0;
      row.style.transform = `translateY(${dy}px)`;
      const mid = rects[from].top + hgt / 2 + dy;
      to = from;
      for (let k = 0; k < rects.length; k++) {
        const c = rects[k].top + rects[k].height / 2;
        if (k < from && mid < c) { to = k; break; }
        if (k > from && mid > c) to = k;
      }
      rows.forEach((r, k) => {
        if (k === from) return;
        let sh = 0;
        if (from < to && k > from && k <= to) sh = -hgt;
        if (from > to && k >= to && k < from) sh = hgt;
        r.style.transform = sh ? `translateY(${sh}px)` : '';
      });
      // am Rand mitscrollen
      const vh = window.innerHeight;
      if (ev.clientY > vh - 60) scroller.scrollBy?.(0, 12); else if (ev.clientY < 80) scroller.scrollBy?.(0, -12);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      rows.forEach((r) => { r.style.transform = ''; });
      row.classList.remove('dragging'); list.classList.remove('sorting');
      if (to !== from) {
        const [x] = sl.items.splice(idx[from], 1);
        sl.items.splice(idx[to], 0, x);
        save();
      }
      renderSetlists();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }
  return h('div', {},
    h('div', { class: 'sl-head' },
      h('button', { class: 'btn icon', 'aria-label': 'Zurück', onclick: () => { state.openSetlist = null; renderSetlists(); } }, icon('back')),
      nameInput),
    h('div', { class: 'sl-actions' },
      h('button', { class: 'btn primary', disabled: !sl.items.length, onclick: () => playSetlist(sl, 0) }, icon('play'), 'Spielen'),
      h('button', { class: 'btn', onclick: () => pickScores(sl) }, icon('plus'), 'Stücke hinzufügen'),
      h('button', { class: 'btn danger', style: 'margin-left:auto', onclick: async () => {
        if (!await confirmDialog('Setlist löschen?', `„${sl.name}“ wird gelöscht. Die Noten selbst bleiben erhalten.`)) return;
        if (sl.sid) addTomb('set', sl.sid);
        await db.del('setlists', sl.id);
        setlists = setlists.filter((x) => x.id !== sl.id);
        state.openSetlist = null; renderSetlists();
      } }, icon('trash'), 'Löschen')),
    sl.items.length ? h('div', { class: 'list' }, items)
      : h('p', { class: 'empty-small' }, 'Noch leer. Füge Stücke hinzu.'));
}

async function pickScores(sl) {
  if (!scores.length) { toast('Importiere zuerst ein paar Noten'); return; }
  // Mehrere Stücke antippen; die Reihenfolge des Antippens wird die Reihenfolge in der Setlist
  const chosen = [];
  const search = h('input', { type: 'search', placeholder: 'Suchen', autocomplete: 'off' });
  const listEl = h('div', { class: 'pick-list multi' });
  const info = h('div', { class: 'pick-info' });
  let addBtn = null;
  const updateInfo = () => {
    info.textContent = chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'Stück' : 'Stücke'} ausgewählt, in dieser Reihenfolge` : 'Mehrere Stücke nacheinander antippen. Die Reihenfolge des Antippens wird übernommen.';
    if (!addBtn) addBtn = [...document.querySelectorAll('#dlg .btn.primary')].pop();
    if (addBtn) addBtn.textContent = chosen.length > 1 ? `${chosen.length} hinzufügen` : 'Hinzufügen';
  };
  let shown = [];
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    shown = scores.filter((s) => matchesQuery(s, q)).sort((a, b) => collator.compare(a.title, b.title));
    listEl.replaceChildren(...shown.map((s) => {
      const k = chosen.indexOf(s.id);
      return h('button', { type: 'button', 'data-id': s.id, class: `pick-row${k >= 0 ? ' on' : ''}`, onclick: () => {
        const i = chosen.indexOf(s.id);
        if (i >= 0) chosen.splice(i, 1); else chosen.push(s.id);
        marks(); updateInfo();
        // 1.42.2: nach dem Antippen gleich das nächste Stück suchen können (Text markiert, Tippen ersetzt ihn)
        if (search.value) { try { search.focus({ preventScroll: true }); search.select(); } catch { /* egal */ } }
      } },
        h('span', { class: 'pick-mark' }, k >= 0 ? String(k + 1) : ''),
        h('div', { class: 'grow' }, h('div', { class: 't' }, s.title), h('div', { class: 's note' }, [s.ref, s.composer].filter(Boolean).join(' · '))),
        sl.items.includes(s.id) ? h('span', { class: 'note' }, 'schon drin') : null);
    }));
  };
  const marks = () => { for (const row of listEl.children) { const k = chosen.indexOf(row.dataset.id); row.classList.toggle('on', k >= 0); row.firstChild.textContent = k >= 0 ? String(k + 1) : ''; } };
  search.addEventListener('input', draw);
  // Eingabetaste/„Suchen“ auf der Tastatur darf das Fenster nicht abschicken (sonst kommt nur ein Stück hinzu)
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search.blur(); } });
  search.setAttribute('enterkeyhint', 'done');
  const allBtn = h('button', { type: 'button', class: 'btn small', onclick: () => { for (const s of shown) if (!chosen.includes(s.id)) chosen.push(s.id); draw(); updateInfo(); } }, 'Alle Treffer');
  const noneBtn = h('button', { type: 'button', class: 'btn small', onclick: () => { chosen.length = 0; draw(); updateInfo(); } }, 'Keine');
  draw();
  const r = await dialog({
    title: `Zu „${sl.name}“ hinzufügen`,
    body: [field('Suche', search), h('div', { class: 'pick-tools' }, info, allBtn, noneBtn), listEl],
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Hinzufügen', value: 'ok', primary: true }],
    onOpen: () => updateInfo(),
  });
  if (r !== 'ok' || !chosen.length) return 0;
  sl.items.push(...chosen);
  await db.put('setlists', sl);
  renderSetlists();
  // läuft diese Setlist gerade in der Leseansicht: neue Stücke gleich mitnehmen
  if (R.setlist?.id === sl.id && !$('#reader').hidden) {
    const cur = R.queue[R.qi];
    R.queue = sl.items.filter((id) => scoreById(id));
    R.qi = Math.max(0, R.queue.indexOf(cur));
    updateReaderInfo();
  }
  return chosen.length;
}

/* 1.44: Zeile nach links wischen → rotes „Entfernen“ (wie iOS). Weit durchwischen entfernt sofort. */
let swipeOpen = null;
function closeSwipe(except) {
  if (swipeOpen && swipeOpen !== except) { swipeOpen.style.transform = ''; swipeOpen.classList.remove('swiped'); }
  if (swipeOpen !== except) swipeOpen = null;
}
function addSwipeRemove(row, onRemove, label = 'Entfernen') {
  const W = 96;
  row.classList.add('swipe-row');
  const act = h('button', { type: 'button', class: 'swipe-act', tabindex: '-1', onclick: (e) => { e.stopPropagation(); e.preventDefault(); swipeOpen = null; onRemove(); } }, label);
  row.append(act);
  let g = null, suppress = 0;
  row.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('.sl-grip, .swipe-act')) return;
    closeSwipe(row);
    g = { x: e.clientX, y: e.clientY, id: e.pointerId, base: row.classList.contains('swiped') ? -W : 0, on: false };
  });
  row.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g = null; return; }
      if (Math.abs(dx) < 12) return;
      g.on = true; row.classList.add('swiping');
      try { row.setPointerCapture(e.pointerId); } catch { /* egal */ }
    }
    e.preventDefault();
    const t = Math.min(0, g.base + dx);
    row.style.transform = `translateX(${t}px)`;
    g.t = t;
  });
  const end = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const was = g; g = null;
    if (!was.on) return;
    row.classList.remove('swiping');
    suppress = Date.now();
    const t = was.t ?? 0;
    if (t < -Math.max(180, row.offsetWidth * 0.55)) { row.style.transform = `translateX(${-row.offsetWidth}px)`; setTimeout(onRemove, 160); return; }
    if (t < -W / 2) { row.style.transform = `translateX(${-W}px)`; row.classList.add('swiped'); swipeOpen = row; }
    else { row.style.transform = ''; row.classList.remove('swiped'); if (swipeOpen === row) swipeOpen = null; }
  };
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', end);
  // Antippen nach dem Wischen öffnet nicht das Stück; Antippen einer offenen Zeile schließt sie
  row.addEventListener('click', (e) => {
    if (e.target.closest('.swipe-act')) return;
    if (Date.now() - suppress < 350 || row.classList.contains('swiped')) { e.stopPropagation(); e.preventDefault(); closeSwipe(); row.style.transform = ''; row.classList.remove('swiped'); }
  }, true);
  return row;
}
document.addEventListener('pointerdown', (e) => { if (swipeOpen && !swipeOpen.contains(e.target)) closeSwipe(); }, true);
// Stück nur aus der Setlist nehmen (Noten bleiben in der Bibliothek)
async function removeFromSetlist(sl, idx) {
  const id = sl.items[idx]; if (id == null) return;
  sl.items.splice(idx, 1);
  await db.put('setlists', sl);
  renderSetlists();
  syncQueue(sl);
  const s = scoreById(id);
  toast(`„${isPh(id) ? phName(id) : s?.title || 'Stück'}“ aus „${sl.name}“ entfernt`);
}
/* 1.45: Platzhalter in Setlists ('ph:<Name>' als Eintrag in sl.items, werden beim Spielen übersprungen)
   und Bearbeiten-Ansicht wie bei forScore: links die Setlist (Entfernen, Ziehgriff), rechts alle Noten zum Antippen. */
const PH = 'ph:';
const isPh = (x) => typeof x === 'string' && x.startsWith(PH);
const phName = (x) => x.slice(PH.length);
const slCount = (sl) => sl.items.filter((x) => !isPh(x)).length;
const stLabel = (n) => `${n} ${n === 1 ? 'Stück' : 'Stücke'}`;
function syncQueue(sl) {
  if (R.setlist?.id !== sl.id || $('#reader').hidden) return;
  const cur = R.queue[R.qi];
  R.queue = sl.items.filter((x) => scoreById(x));
  const i = R.queue.indexOf(cur);
  R.qi = i >= 0 ? i : Math.min(R.qi, Math.max(0, R.queue.length - 1));
  updateReaderInfo();
}
async function saveSetlist(sl) {
  await db.put('setlists', sl);
  syncQueue(sl);
}
async function askPlaceholder(title, value) {
  const inp = h('input', { value, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Name des Platzhalters' });
  const r = await dialog({
    title, body: inp,
    actions: [{ label: 'Abbrechen', value: null }, { label: 'OK', value: 'ok', primary: true }],
    onOpen: () => { inp.focus(); inp.select(); },
  });
  const v = inp.value.trim();
  return r === 'ok' && v ? v : null;
}
async function askSetlistName(title, value = '', okLabel = 'OK') {
  const inp = h('input', { value, placeholder: 'z. B. Probe Donnerstag', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Name der Setlist' });
  const r = await dialog({
    title, body: inp,
    actions: [{ label: 'Abbrechen', value: null }, { label: okLabel, value: 'ok', primary: true }],
    onOpen: () => { inp.focus(); inp.select(); },
  });
  const v = inp.value.trim();
  return r === 'ok' && v ? v : null;
}
async function createSetlistInPlace() {
  const name = await askSetlistName('Neue Setlist', '', 'Anlegen');
  if (!name) return null;
  const sl = { id: uid(), name, items: [], created: Date.now() };
  setlists.push(sl);
  await db.put('setlists', sl);
  return sl;
}
async function deleteSetlist(sl) {
  if (!await confirmDialog(`„${sl.name}“ löschen?`, 'Die Setlist wird gelöscht. Die Noten selbst bleiben erhalten.')) return false;
  if (sl.sid) addTomb('set', sl.sid);
  await db.del('setlists', sl.id);
  setlists = setlists.filter((x) => x !== sl);
  if (R.setlist?.id === sl.id) { R.setlist = null; updateReaderInfo(); }
  toast(`Setlist „${sl.name}“ gelöscht`);
  return true;
}
function editSetlist(sl, onDone) {
  $('#sl-edit')?.remove();
  const left = h('div', { class: 'sle-list' });
  const right = h('div', { class: 'sle-list' });
  const rightWrap = h('div', { class: 'sle-listwrap' }, right);
  const head = h('button', { type: 'button', class: 'sle-name', title: 'Setlist umbenennen' });
  const search = h('input', { type: 'search', placeholder: 'Suchen: Titel, Komponist, ID …', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Noten suchen' });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search.blur(); } });
  const save = () => saveSetlist(sl);
  const drawHead = () => head.replaceChildren(h('span', { class: 'sle-nm' }, sl.name),
    h('span', { class: 'sle-cnt' }, `${stLabel(slCount(sl))}${sl.items.length > slCount(sl) ? `, ${sl.items.length - slCount(sl)} Platzhalter` : ''}`), icon('edit'));
  head.onclick = async () => {
    const n = await askSetlistName('Setlist umbenennen', sl.name);
    if (n && n !== sl.name) { sl.name = n; await save(); drawHead(); }
  };
  const removeAt = async (i) => { sl.items.splice(i, 1); await save(); drawLeft(); markRight(); };
  const renamePh = async (i) => {
    const n = await askPlaceholder('Platzhalter umbenennen', phName(sl.items[i]));
    if (n) { sl.items[i] = PH + n; await save(); drawLeft(); }
  };
  const grip = () => h('span', { class: 'sle-grip', 'aria-label': 'Ziehen zum Verschieben', title: 'Ziehen zum Verschieben', onpointerdown: startDrag }, icon('grip'));
  const delBtn = (label, i) => h('button', { type: 'button', class: 'sle-del', 'aria-label': label, title: 'Entfernen', onclick: () => removeAt(i) });
  function drawLeft(scrollEnd = false) {
    left.replaceChildren(...sl.items.map((id, i) => {
      if (isPh(id)) {
        return h('div', { class: 'sle-row ph', 'data-i': i }, delBtn(`Platzhalter „${phName(id)}“ entfernen`, i),
          h('div', { class: 'grow', role: 'button', title: 'Umbenennen', onclick: () => renamePh(i) }, h('div', { class: 't' }, phName(id)), h('div', { class: 's' }, 'Platzhalter')),
          grip());
      }
      const s = scoreById(id);
      return h('div', { class: `sle-row${s ? '' : ' missing'}`, 'data-i': i }, delBtn(`„${s?.title || 'Stück'}“ entfernen`, i),
        h('div', { class: 'grow' }, h('div', { class: 't' }, s ? s.title : 'Stück fehlt'), s?.composer ? h('div', { class: 's' }, s.composer) : null),
        grip());
    }));
    if (!sl.items.length) left.append(h('div', { class: 'sle-empty' }, 'Noch leer. Rechts Stücke antippen oder unten einen Platzhalter anlegen.'));
    drawHead();
    if (scrollEnd) requestAnimationFrame(() => { left.scrollTop = left.scrollHeight; });
  }
  const add = async (ids) => {
    if (!ids.length) return;
    sl.items.push(...ids);
    await save();
    drawLeft(true); markRight();
  };
  function markRight() {
    const inSet = new Set(sl.items);
    for (const r of right.querySelectorAll('.sle-row[data-id]')) r.classList.toggle('in', inSet.has(r.dataset.id));
  }
  let shown = [];
  function drawRight() {
    const q = search.value.trim().toLowerCase();
    shown = scores.filter((s) => matchesQuery(s, q)).sort((a, b) => collator.compare(a.title, b.title));
    const LIMIT = q ? 400 : 5000;
    right.replaceChildren(...[...shown.slice(0, LIMIT).map((s) => h('div', { class: 'sle-row pick rp-row', role: 'button', 'data-id': s.id, 'data-l': letterOf(s.title), onclick: (e) => { add([s.id]); const r = e.currentTarget; r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 350); } },
      h('span', { class: 'sle-dot', 'aria-hidden': 'true' }),
      h('div', { class: 'grow' }, h('div', { class: 't' }, s.title), s.composer ? h('div', { class: 's' }, s.composer) : null))),
      shown.length > LIMIT ? h('div', { class: 'sle-empty' }, `${shown.length - LIMIT} weitere, bitte Suche eingrenzen`) : null,
      !shown.length ? h('div', { class: 'sle-empty' }, 'Nichts gefunden') : null].filter(Boolean));
    markRight();
    rightWrap.querySelector('.rp-az')?.remove();
    if (!q && shown.length > 20) rightWrap.append(rpAZ(right));
  }
  search.addEventListener('input', drawRight);
  // Ziehen am Griff: Zeile folgt dem Finger, die anderen rücken nach
  function startDrag(e) {
    const row = e.currentTarget.closest('.sle-row');
    const rows = [...left.querySelectorAll('.sle-row')];
    const from = rows.indexOf(row);
    if (from < 0) return;
    e.preventDefault();
    const rects = rows.map((r) => r.getBoundingClientRect());
    const hgt = rects[from].height, y0 = e.clientY, st0 = left.scrollTop;
    const box = left.getBoundingClientRect();
    let to = from, lastY = e.clientY, timer = 0;
    row.classList.add('dragging'); left.classList.add('sorting');
    const update = () => {
      const ds = left.scrollTop - st0, dy = lastY - y0 + ds;
      row.style.transform = `translateY(${dy}px)`;
      const mid = rects[from].top + hgt / 2 + dy;
      to = from;
      for (let k = 0; k < rects.length; k++) {
        const c = rects[k].top + rects[k].height / 2;
        if (k < from && mid < c) { to = k; break; }
        if (k > from && mid > c) to = k;
      }
      rows.forEach((r, k) => {
        if (k === from) return;
        let sh = 0;
        if (from < to && k > from && k <= to) sh = -hgt;
        if (from > to && k >= to && k < from) sh = hgt;
        r.style.transform = sh ? `translateY(${sh}px)` : '';
      });
    };
    const tick = () => {
      // am Rand mitscrollen, auch wenn der Finger stillhält
      const v = lastY > box.bottom - 50 ? 10 : lastY < box.top + 50 ? -10 : 0;
      if (v) { left.scrollTop += v; update(); }
      timer = requestAnimationFrame(tick);
    };
    timer = requestAnimationFrame(tick);
    const onMove = (ev) => { lastY = ev.clientY; update(); };
    const onUp = async () => {
      cancelAnimationFrame(timer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      row.classList.remove('dragging'); left.classList.remove('sorting');
      const st = left.scrollTop;
      if (to !== from) {
        const [x] = sl.items.splice(from, 1);
        sl.items.splice(to, 0, x);
        await save();
      }
      drawLeft(); left.scrollTop = st;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }
  const done = () => { el.remove(); onDone?.(); };
  const curScore = !$('#reader').hidden ? R.score : null;
  const el = h('div', { id: 'sl-edit', role: 'dialog', 'aria-label': `Setlist „${sl.name}“ bearbeiten` },
    h('div', { class: 'sle-top' },
      h('div', { class: 'sle-top-l' }, head),
      h('button', { type: 'button', class: 'sle-done', onclick: done }, 'Fertig')),
    h('div', { class: 'sle-cols' },
      h('section', { class: 'sle-col sle-left' }, h('div', { class: 'sle-sub' }, 'Reihenfolge'), h('div', { class: 'sle-listwrap' }, left)),
      h('section', { class: 'sle-col sle-right' }, h('div', { class: 'sle-sub' }, 'Alle Noten', h('span', { class: 'sle-hint' }, 'antippen zum Hinzufügen')),
        h('div', { class: 'sle-search' }, search), rightWrap)),
    h('div', { class: 'sle-foot' },
      h('button', { type: 'button', disabled: !curScore, title: curScore ? `„${curScore.title}“ hinzufügen` : 'Kein Stück geöffnet', onclick: () => curScore && add([curScore.id]) }, icon('plus'), 'Aktuell'),
      h('button', { type: 'button', onclick: async () => {
        const n = await askPlaceholder('Platzhalter hinzufügen', `Block ${sl.items.filter(isPh).length + 1}`);
        if (n) add([PH + n]);
      } }, icon('plus'), 'Platzhalter'),
      h('button', { type: 'button', onclick: async () => {
        const ids = shown.map((s) => s.id).filter((id) => !sl.items.includes(id));
        if (!ids.length) { toast('Alle angezeigten Stücke sind schon drin'); return; }
        if (ids.length > 1 && !await confirmDialog(`${stLabel(ids.length)} hinzufügen?`, search.value.trim() ? `Alle ${stLabel(ids.length)} aus der Suche werden angehängt.` : `Alle ${stLabel(ids.length)} der Bibliothek werden angehängt.`, 'Hinzufügen')) return;
        add(ids);
      } }, icon('plus'), 'Alle')));
  document.body.append(el);
  drawLeft(); drawRight();
  return el;
}
function playSetlist(sl, index) {
  const ids = sl.items.filter((id) => scoreById(id));
  if (!ids.length) return;
  openReader(ids, Math.min(index, ids.length - 1), { setlist: sl, fromStart: true });
}

/* ---------- Leseansicht ---------- */
const R = {
  queue: [], qi: 0, setlist: null, score: null, doc: null, page: 1,
  cache: new Map(), crops: new Map(), annos: new Map(), annoImgs: new Map(), renderToken: 0,
  annotate: false, tool: 'pen', color: settings.penColor || '#1a1a1a', hlColor: settings.hlColor || '#ffd400', undo: [], redo: [], sawPen: false, sel: null, stamp: '\uE522',
  chromeTimer: null, wakeLock: null,
};

function viewMode() { return settings.view; } // 'auto' | 'single' | 'width'
function isTwoUp() {
  if (viewMode() !== 'auto' || !R.doc || R.doc.numPages < 2) return false;
  const st = $('#stage');
  return st.clientWidth > st.clientHeight * 1.15 && st.clientWidth >= 700;
}
const stepSize = () => (isTwoUp() ? 2 : 1);

// Vollbild beim Lesen: blendet auf dem iPad Statusleiste und Uhrzeit aus (iPhone kann das nicht)
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
function enterFullscreen() {
  if (settings.fullscreen === false || fsElement()) return;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) return;
  try { const pr = req.call(el); pr?.catch?.(() => {}); } catch { /* nicht erlaubt */ }
}
function exitFullscreen() {
  const ex = document.exitFullscreen || document.webkitExitFullscreen;
  if (!fsElement() || !ex) return;
  try { const pr = ex.call(document); pr?.catch?.(() => {}); } catch { /* egal */ }
}

async function openReader(queue, qi = 0, opts = {}) {
  enterFullscreen();
  R.queue = queue; R.qi = qi; R.setlist = opts.setlist || null;
  zoomForget();
  { const q0 = queue[qi]; if ((q0?.id ?? q0) !== state.markId) { state.markId = null; for (const m of $$('#score-grid .marked')) m.classList.remove('marked'); } }
  $('#reader').hidden = false;
  state.resumeHidden = null;
  renderResumeBar();
  document.body.classList.add('reading');
  history.pushState({ reader: true }, '');
  setAnnotate(false);
  showChrome(true);
  updateClock();
  await loadScore(queue[qi], opts.fromStart ? 1 : null);
  requestWakeLock();
}

/* Weiße Ränder abschneiden
   Die Seite wird klein gerendert, dunkle Pixel als Zeilen- und Spaltenprofil gezählt.
   Kleine abgesetzte Flecken (Scanner-Staub, Lochrand-Striche) fallen weg, weil nur
   zusammenhängende Bereiche mit nennenswertem Anteil am Inhalt zählen. */
function cropEnabled() {
  const s = R.score;
  if (s && typeof s.crop === 'boolean') return s.crop;
  return settings.autoCrop !== false;
}
/* Drehen und gerade richten: s.orient = { all: {r, k}, pages: { n: {r, k} } }
   r: Drehung in 90°-Schritten, k: Feinwinkel in Grad (schief gescannte Seiten). */
function orientOf(s, n) {
  const o = s?.orient;
  if (!o) return null;
  const v = o.pages?.[n] ?? o.all;
  return v && ((v.r || 0) % 360 || v.k) ? { r: ((v.r || 0) % 360 + 360) % 360, k: +v.k || 0 } : null;
}
const orientKey = (a) => (a ? `${a.r}/${a.k}` : '');
function adjViewport(page, scale, adj) {
  return page.getViewport({ scale, rotation: ((page.rotate || 0) + (adj?.r || 0)) % 360 });
}
// Ganze Seite gedreht und gerade gerichtet als Canvas
// Nacheinander rendern: gleichzeitige Aufträge derselben Seite stören sich in PDF.js
let adjChain = Promise.resolve();
function renderAdjusted(page, scale, adj) {
  const run = adjChain.then(() => renderAdjustedNow(page, scale, adj));
  adjChain = run.catch(() => {});
  return run;
}
async function renderAdjustedNow(page, scale, adj) {
  const vp = adjViewport(page, scale, adj);
  const W = Math.ceil(vp.width), H = Math.ceil(vp.height);
  const src = document.createElement('canvas');
  src.width = W; src.height = H;
  const ctx = src.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  if (!adj?.k) return src;
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const o = out.getContext('2d', { willReadFrequently: true });
  o.fillStyle = '#fff'; o.fillRect(0, 0, W, H);
  o.translate(W / 2, H / 2); o.rotate(adj.k * Math.PI / 180); o.drawImage(src, -W / 2, -H / 2);
  src.width = src.height = 0;
  return out;
}
// Schräglage erkennen: Notenlinien sind am schärfsten, wenn die Zeilen-Projektion die größten Spitzen hat
function skewOfCanvas(cv) {
  const W = cv.width, H = cv.height;
  const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const xs = [], ys = [];
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 2) {
    const i = (y * W + x) * 4;
    if (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114 < 130000) { xs.push(x - W / 2); ys.push(y); }
  }
  if (xs.length < 200) return 0;
  const score = (deg) => {
    const t = Math.tan(deg * Math.PI / 180);
    const hist = new Float32Array(H * 2 + 2);
    for (let i = 0; i < xs.length; i++) { const yy = Math.round(ys[i] - xs[i] * t + H / 2); if (yy >= 0 && yy < hist.length) hist[yy]++; }
    let sum = 0; for (const v of hist) sum += v * v;
    return sum;
  };
  let best = 0, bestS = -1;
  for (let a = -6; a <= 6.001; a += 0.25) { const sc = score(a); if (sc > bestS) { bestS = sc; best = a; } }
  for (let a = best - 0.25; a <= best + 0.25; a += 0.05) { const sc = score(a); if (sc > bestS) { bestS = sc; best = a; } }
  return Math.abs(best) < 0.1 ? 0 : -Math.round(best * 10) / 10;
}
async function detectSkew(page, r) {
  const vp1 = adjViewport(page, 1, { r });
  const cv = await renderAdjusted(page, 800 / Math.max(vp1.width, vp1.height), { r, k: 0 });
  try { return skewOfCanvas(cv); } finally { cv.width = cv.height = 0; }
}

function manualCrop(s, n) {
  const cb = s?.cropBox;
  if (!cb) return undefined;
  return cb.pages?.[n] ?? cb.all; // [x, y, w, h] | 'none' | undefined
}
function getCrop(page, n) {
  const m = manualCrop(R.score, n);
  if (m === 'none') return null;
  if (Array.isArray(m)) return m;
  if (!cropEnabled()) return null;
  const ck = `${n}|${orientKey(orientOf(R.score, n))}`;
  if (!R.crops.has(ck)) R.crops.set(ck, detectCrop(page, orientOf(R.score, n)).catch(() => null));
  return R.crops.get(ck);
}
function profileRuns(prof, n) {
  const gap = Math.max(3, Math.round(n * 0.035));
  const runs = [];
  let cur = null, empty = 0, total = 0;
  for (let i = 0; i < n; i++) {
    const v = prof[i];
    total += v;
    if (v > 0) {
      if (cur && empty <= gap) { cur.end = i; cur.mass += v; } else { cur = { start: i, end: i, mass: v }; runs.push(cur); }
      empty = 0;
    } else empty++;
  }
  const keep = runs.filter((r) => r.mass >= Math.max(6, total * 0.004));
  if (!keep.length) return null;
  return [keep[0].start, keep[keep.length - 1].end + 1];
}
async function detectCrop(page, adj) {
  const vp1 = adjViewport(page, 1, adj);
  const sc = 420 / Math.max(vp1.width, vp1.height);
  const cv = await renderAdjusted(page, sc, adj);
  const W = cv.width, H = cv.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const d = ctx.getImageData(0, 0, W, H).data;
  cv.width = cv.height = 0;
  const dark = new Uint8Array(W * H);
  for (let i = 0, j = 0; j < dark.length; i += 4, j++) dark[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) < 165000 ? 1 : 0;
  let x0 = 0, x1 = W, y0 = 0, y1 = H;
  for (let pass = 0; pass < 2; pass++) {
    const rows = new Float32Array(H);
    for (let y = 0; y < H; y++) { let c = 0; for (let x = x0; x < x1; x++) c += dark[y * W + x]; rows[y] = c; }
    const yr = profileRuns(rows, H);
    if (!yr) return null;
    [y0, y1] = yr;
    const cols = new Float32Array(W);
    for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) cols[x] += dark[y * W + x];
    const xr = profileRuns(cols, W);
    if (!xr) return null;
    [x0, x1] = xr;
  }
  // etwas Luft lassen
  const px = W * 0.015, py = H * 0.015;
  let cx = Math.max(0, x0 - px) / W, cw = Math.min(W, x1 + px) / W - cx;
  let cy = Math.max(0, y0 - py) / H, ch = Math.min(H, y1 + py) / H - cy;
  // Kaum Rand: nichts tun, damit die Seite nicht unnötig springt
  if (cw > 0.93 && ch > 0.93) return null;
  // Wenig Inhalt (z. B. letzte Seite mit einer Zeile): nicht riesig aufblasen,
  // sondern nach unten auffüllen, bis der Ausschnitt ungefähr Seitenform hat
  const minH = Math.min(1, cw * 0.75);
  if (ch < minH) { ch = minH; if (cy + ch > 1) cy = Math.max(0, 1 - ch); }
  return [cx, cy, cw, ch];
}

/* Zuschneiden von Hand: Rahmen aufziehen, für alle Seiten oder nur eine Seite.
   „Ganze Seite“ passt das Blatt ohne Zuschnitt ein, „Automatisch“ nimmt die Erkennung. */
let cropEdOpen = false;
async function cropEditor(s, startPage = 1) {
  if (cropEdOpen || !s) return;
  cropEdOpen = true;
  let doc;
  try {
    const f = await db.get('files', s.id);
    doc = await pdfjsLib.getDocument({ data: new Uint8Array(f.data.slice(0)) }).promise;
  } catch (e) { console.error(e); toast('Die PDF-Datei konnte nicht geöffnet werden'); cropEdOpen = false; return; }
  const N = doc.numPages;
  const draft = JSON.parse(JSON.stringify(s.cropBox || {}));
  draft.pages = draft.pages || {};
  const dOr = JSON.parse(JSON.stringify(s.orient || {}));
  dOr.pages = dOr.pages || {};
  const curAdj = (n) => { const v = (scope === 'page' && dOr.pages[n] !== undefined) ? dOr.pages[n] : dOr.all; return v && (v.r || v.k) ? { r: v.r || 0, k: v.k || 0 } : null; };
  const setAdj = (v) => {
    const clean = v.r % 360 || v.k ? { r: ((v.r % 360) + 360) % 360, k: Math.round(v.k * 10) / 10 } : undefined;
    if (scope === 'page') { if (clean) dOr.pages[pg] = clean; else dOr.pages[pg] = { r: 0, k: 0 }; }
    else { if (clean) dOr.all = clean; else delete dOr.all; }
  };
  let pg = Math.min(Math.max(1, startPage), N);
  let scope = (draft.pages[pg] !== undefined || dOr.pages[pg] !== undefined) ? 'page' : 'all';
  let rect = null;       // aktueller Rahmen [x, y, w, h]
  let mode = 'box';      // 'box' | 'none' | 'auto'
  const autoCache = new Map();
  const autoFor = async (n) => {
    const a = curAdj(n), key = `${n}|${orientKey(a)}`;
    if (!autoCache.has(key)) autoCache.set(key, detectCrop(await doc.getPage(n), a).catch(() => null));
    return autoCache.get(key);
  };

  const root = h('div', { id: 'crop-ed', role: 'dialog', 'aria-label': 'Zuschneiden' });
  const canvas = h('canvas');
  const box = h('div', { class: 'ce-box' }, ...['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e'].map((k) => h('span', { class: `ce-h ${k}`, 'data-h': k })));
  const sheet = h('div', { class: 'ce-sheet' }, canvas, box);
  const area = h('div', { class: 'ce-area' }, sheet);
  const pageLbl = h('span', { class: 'ce-page' });
  const prevB = h('button', { class: 'btn icon', 'aria-label': 'Vorige Seite', onclick: () => go(-1) }, icon('back'));
  const nextB = h('button', { class: 'btn icon', 'aria-label': 'Nächste Seite', onclick: () => go(1) }, icon('chev'));
  const scopeAll = h('button', { class: 'seg', onclick: () => setScope('all') }, 'Alle Seiten');
  const scopePage = h('button', { class: 'seg', onclick: () => setScope('page') }, 'Nur diese Seite');
  const autoB = h('button', { class: 'btn', onclick: () => setMode('auto') }, 'Automatisch');
  const noneB = h('button', { class: 'btn', onclick: () => setMode('none') }, 'Ganze Seite');
  const status = h('div', { class: 'ce-status' });
  const skew = h('input', { type: 'range', min: -10, max: 10, step: 0.1, value: 0, class: 'ce-skew', 'aria-label': 'Gerade richten' });
  const skewLbl = h('span', { class: 'ce-skew-lbl' }, '0°');
  const turn = async (d) => { const a = curAdj(pg) || { r: 0, k: 0 }; setAdj({ r: a.r + d, k: a.k }); await reorient(); };
  const rotL = h('button', { class: 'btn icon', 'aria-label': 'Nach links drehen', title: 'Nach links drehen', onclick: () => turn(270) }, '↺');
  const rotR = h('button', { class: 'btn icon', 'aria-label': 'Nach rechts drehen', title: 'Nach rechts drehen', onclick: () => turn(90) }, '↻');
  const straightB = h('button', { class: 'btn', onclick: async () => {
    straightB.disabled = true;
    try {
      const a = curAdj(pg) || { r: 0, k: 0 };
      const k = await detectSkew(await doc.getPage(pg), a.r);
      setAdj({ r: a.r, k }); await reorient();
      toast(k ? `Um ${k.toLocaleString('de-DE')}° gerade gerichtet` : 'Die Seite ist schon gerade');
    } finally { straightB.disabled = false; }
  } }, 'Automatisch gerade');
  let skewT = 0;
  skew.addEventListener('input', () => {
    const a = curAdj(pg) || { r: 0, k: 0 };
    setAdj({ r: a.r, k: +skew.value });
    skewLbl.textContent = `${(+skew.value).toLocaleString('de-DE')}°`;
    clearTimeout(skewT); skewT = setTimeout(() => reorient(), 120);
  });
  async function reorient() {
    if (mode === 'auto') rect = ((await autoFor(pg)) || [0, 0, 1, 1]).slice();
    paint(); await renderPage();
  }
  root.append(
    h('div', { class: 'scan-top' },
      h('button', { class: 'btn', onclick: () => close() }, 'Abbrechen'),
      h('div', { class: 'scan-title' }, h('b', {}, 'Zuschneiden und drehen'), h('small', {}, s.title)),
      h('button', { class: 'btn primary', onclick: () => apply() }, 'Übernehmen')),
    area,
    h('div', { class: 'ce-bottom' },
      status,
      h('div', { class: 'ce-row' }, prevB, pageLbl, nextB, h('div', { class: 'segs' }, scopeAll, scopePage)),
      h('div', { class: 'ce-row' }, autoB, noneB),
      h('div', { class: 'ce-row' }, rotL, rotR, h('span', { class: 'ce-lbl' }, 'Schief'), skew, skewLbl, straightB)));
  document.body.append(root);

  function stored(n) { return scope === 'page' ? draft.pages[n] : draft.all; }
  async function loadRect() {
    const v = stored(pg);
    if (Array.isArray(v)) { mode = 'box'; rect = v.slice(); }
    else if (v === 'none') { mode = 'none'; rect = [0, 0, 1, 1]; }
    else { mode = 'auto'; rect = (await autoFor(pg)) || [0, 0, 1, 1]; rect = rect.slice(); }
  }
  function store() {
    const v = mode === 'box' ? rect.map((x) => +x.toFixed(4)) : mode === 'none' ? 'none' : undefined;
    if (scope === 'page') { if (v === undefined) delete draft.pages[pg]; else draft.pages[pg] = v; }
    else { if (v === undefined) delete draft.all; else draft.all = v; }
  }
  function paint() {
    const [x, y, w, hh] = rect;
    Object.assign(box.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: hh * 100 + '%' });
    box.classList.toggle('none', mode === 'none');
    autoB.classList.toggle('active', mode === 'auto');
    noneB.classList.toggle('active', mode === 'none');
    scopeAll.classList.toggle('active', scope === 'all');
    scopePage.classList.toggle('active', scope === 'page');
    pageLbl.textContent = `Seite ${pg} / ${N}`;
    const a = curAdj(pg);
    if (document.activeElement !== skew) { skew.value = a?.k || 0; skewLbl.textContent = `${(a?.k || 0).toLocaleString('de-DE')}°`; }
    prevB.disabled = pg <= 1; nextB.disabled = pg >= N;
    status.textContent = mode === 'auto' ? 'Automatisch erkannt. Rahmen an den Griffen ziehen zum Anpassen.'
      : mode === 'none' ? 'Ganze Seite wird eingepasst, ohne Zuschnitt.'
        : scope === 'all' ? 'Dieser Rahmen gilt für alle Seiten.' : `Dieser Rahmen gilt nur für Seite ${pg}.`;
  }
  async function renderPage() {
    const page = await doc.getPage(pg);
    const adj = curAdj(pg);
    const vp1 = adjViewport(page, 1, adj);
    const aw = area.clientWidth - 24, ah = area.clientHeight - 24;
    const sc = Math.min(aw / vp1.width, ah / vp1.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const full = await renderAdjusted(page, sc * dpr, adj);
    canvas.width = full.width; canvas.height = full.height;
    sheet.style.width = Math.floor(vp1.width * sc) + 'px'; sheet.style.height = Math.floor(vp1.height * sc) + 'px';
    canvas.getContext('2d').drawImage(full, 0, 0);
    full.width = full.height = 0;
  }
  async function show() { await loadRect(); paint(); await renderPage(); }
  async function go(d) { pg = Math.min(Math.max(1, pg + d), N); scope = (draft.pages[pg] !== undefined || dOr.pages[pg] !== undefined) ? 'page' : 'all'; await show(); }
  async function setScope(sc) {
    if (sc === scope) return;
    const cur = { mode, rect: rect.slice() };
    const curO = curAdj(pg);
    if (sc === 'all') { delete draft.pages[pg]; delete dOr.pages[pg]; }
    scope = sc;
    if (sc === 'page' && curO) dOr.pages[pg] = { ...curO };
    // Beim Umschalten den sichtbaren Rahmen übernehmen
    mode = cur.mode; rect = cur.rect; store(); paint();
  }
  async function setMode(m) {
    mode = m;
    if (m === 'auto') rect = ((await autoFor(pg)) || [0, 0, 1, 1]).slice();
    if (m === 'none') rect = [0, 0, 1, 1];
    store(); paint();
  }

  // Ziehen: Griffe ändern die Größe, der Rahmen selbst wird verschoben
  let drag = null;
  sheet.addEventListener('pointerdown', (e) => {
    const r = sheet.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    let k = e.target.dataset?.h;
    if (!k && mode === 'none') {
      // Bei „Ganze Seite“ neuen Rahmen aufziehen
      mode = 'box'; rect = [px, py, 0.001, 0.001]; k = 'se';
    } else if (!k) {
      const [x, y, w, hh] = rect;
      if (px < x || px > x + w || py < y || py > y + hh) { mode = 'box'; rect = [px, py, 0.001, 0.001]; k = 'se'; }
      else k = 'move';
    }
    drag = { k, px, py, start: rect.slice() };
    sheet.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = sheet.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    const dx = px - drag.px, dy = py - drag.py;
    let [x, y, w, hh] = drag.start;
    let x2 = x + w, y2 = y + hh;
    const k = drag.k;
    if (k === 'move') {
      x = Math.min(Math.max(0, x + dx), 1 - w); y = Math.min(Math.max(0, y + dy), 1 - hh); x2 = x + w; y2 = y + hh;
    } else {
      if (k.includes('w')) x = Math.min(x + dx, x2 - 0.05);
      if (k.includes('e')) x2 = Math.max(x2 + dx, x + 0.05);
      if (k.includes('n')) y = Math.min(y + dy, y2 - 0.05);
      if (k.includes('s')) y2 = Math.max(y2 + dy, y + 0.05);
      x = Math.max(0, x); y = Math.max(0, y); x2 = Math.min(1, x2); y2 = Math.min(1, y2);
    }
    mode = 'box';
    rect = [x, y, x2 - x, y2 - y];
    paint();
  });
  const end = () => { if (!drag) return; drag = null; store(); paint(); };
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);
  const onResize = () => renderPage().catch(() => {});
  window.addEventListener('resize', onResize);

  function close() {
    window.removeEventListener('resize', onResize);
    root.remove();
    doc.destroy();
    cropEdOpen = false;
    if (!$('#reader').hidden) showChrome(true);
  }
  async function apply() {
    const clean = {};
    if (draft.all !== undefined) clean.all = draft.all;
    if (Object.keys(draft.pages).length) clean.pages = draft.pages;
    if (Object.keys(clean).length) s.cropBox = clean; else delete s.cropBox;
    const co = {};
    if (dOr.all) co.all = dOr.all;
    if (Object.keys(dOr.pages).length) co.pages = dOr.pages;
    if (Object.keys(co).length) s.orient = co; else delete s.orient;
    await db.put('scores', s);
    close();
    if (!$('#reader').hidden && R.score === s) {
      R.cropRev = (R.cropRev || 0) + 1;
      R.cache.clear(); R.crops.clear();
      renderSpread();
    }
    toast('Gesichert');
  }
  await show();
}

function closeDoc() {
  for (const v of R.cache.values()) v.promise.then(freeView).catch(() => {});
  R.cache.clear();
  R.crops.clear();
  R.annos.clear();
  for (const v of R.annoImgs.values()) v.bitmap?.close?.();
  R.annoImgs.clear();
  R.undo = [];
  R.sel = null;
  if (R.doc) { R.doc.destroy(); R.doc = null; }
}
function freeView(v) { if (v && !v.wrap.isConnected) { v.canvas.width = v.canvas.height = 0; v.anno.width = v.anno.height = 0; } }

async function loadScore(id, page) {
  const s = scoreById(id);
  if (!s) { toast('Stück nicht gefunden'); return; }
  closeDoc();
  R.score = s;
  practice?.scoreChanged();
  $('#pages').replaceChildren();
  updateReaderInfo();
  try {
    const f = await db.get('files', id);
    R.doc = await pdfjsLib.getDocument({ data: new Uint8Array(f.data.slice(0)) }).promise;
  } catch (e) {
    console.error(e);
    toast('Die PDF-Datei konnte nicht geöffnet werden');
    return;
  }
  const n = R.doc.numPages;
  if (page === 'last') R.page = isTwoUp() ? n - ((n + 1) % 2) : n;
  else R.page = Math.min(Math.max(1, page || s.lastPage || 1), n);
  s.opened = Date.now();
  db.put('scores', s);
  settings.last = { id, sl: R.setlist?.id || null, qi: R.qi }; saveSettings();
  await renderSpread();
}


/* ---------- Noten und Setlists direkt aus der Leseansicht (wie bei forScore) ---------- */
function pushUndo(u) { R.undo.push(u); R.redo.length = 0; }
async function redoAnno() {
  const u = R.redo.pop();
  if (!u) { toast('Nichts zu wiederholen'); return; }
  selectItem(null);
  R.undo.push({ n: u.n, strokes: (R.annos.get(u.n) || []).slice(), img: R.annoImgs.get(u.n) || null });
  R.annos.set(u.n, u.strokes);
  if ('img' in u) { if (u.img) R.annoImgs.set(u.n, u.img); else R.annoImgs.delete(u.n); }
  saveAnnos(u.n);
  redrawVisible(u.n);
}
async function cancelAnnotate() {
  const changes = R.undo.length - (R.annoStart || 0);
  if (changes > 0) {
    if (!await confirmDialog('Änderungen verwerfen?', 'Alles, was du seit dem Öffnen des Anmerkens gezeichnet hast, wird entfernt.', 'Verwerfen')) return;
    while (R.undo.length > (R.annoStart || 0)) await undoAnno();
  }
  R.redo.length = 0;
  setAnnotate(false);
}
async function openInReader(queue, qi = 0, opts = {}) {
  closePanel();
  if ($('#reader').hidden) return openReader(queue, qi, opts);
  hideJumpBack();
  setAnnotate(false);
  R.queue = queue; R.qi = qi; R.setlist = opts.setlist || null;
  await loadScore(queue[qi], opts.fromStart ? 1 : null);
}
/* 1.40: Leseansicht wie forScore aufgebaut. Fenster (#r-panel) hängen mit Spitze am Knopf, große Überschrift,
   Umschalter, (i)-Knopf je Zeile, A–Z-Register. Menüs (•••, Werkzeuge, Abgleich) im selben Fenster als Liste. */
let panelKind = null;
const PANEL_BTNS = { lib: '#r-lib', marks: '#r-marks', sets: '#r-sets', sync: '#r-sync', more: '#r-more', tools: '#r-tools', search: '#r-search' };
function closePanel() {
  const p = $('#r-panel');
  if (p) { p.hidden = true; p.replaceChildren(); p.className = ''; }
  panelKind = null;
  for (const sel of Object.values(PANEL_BTNS)) $(sel)?.classList.remove('active');
}
function placePanel(p, btn) {
  if (!btn || p.hidden) return;
  const bar = $('#reader-top').getBoundingClientRect(), b = btn.getBoundingClientRect();
  const w = p.offsetWidth, cx = b.left + b.width / 2;
  const menu = p.classList.contains('rp-menu');
  const left = Math.round(Math.min(innerWidth - w - 8, Math.max(8, menu ? cx - w / 2 : cx - 34)));
  const top = Math.round(bar.bottom + 10);
  p.style.left = left + 'px'; p.style.top = top + 'px';
  p.style.maxHeight = `calc(100dvh - ${top + 24}px)`;
  p.style.setProperty('--ax', Math.round(Math.min(w - 22, Math.max(22, cx - left))) + 'px');
}
function togglePanel(kind) {
  if (panelKind === kind || (kind === 'search' && panelKind === 'lib')) { closePanel(); return; }
  closePanel();
  panelKind = kind === 'search' ? 'lib' : kind;
  const btn = $(PANEL_BTNS[kind]);
  btn?.classList.add('active');
  const p = $('#r-panel');
  p.hidden = false;
  showChrome(true, false);
  if (kind === 'lib' || kind === 'search') renderLibPanel(p, kind === 'search');
  else if (kind === 'sets') renderSetPanel(p, R.setlist && setlists.find((x) => x.id === R.setlist.id) || null);
  else if (kind === 'marks') renderMarksPanel(p);
  else renderMenuPanel(p, kind);
  placePanel(p, btn);
}
const rpLink = (label, onclick, iconName) => h('button', { type: 'button', class: 'rp-link', onclick }, iconName ? icon(iconName) : null, label);
const rpNav = (left, ...right) => h('div', { class: 'rp-nav' }, h('div', {}, left || null), h('div', { class: 'rp-nav-r' }, ...right));
function rpSeg(opts, cur, onPick) {
  return h('div', { class: 'rp-seg' }, ...opts.map(([k, l]) => h('button', { type: 'button', class: cur === k ? 'on' : '', onclick: () => onPick(k) }, l)));
}
const rpInfo = (onclick, label = 'Infos und Bearbeiten') => h('span', { class: 'rp-info', role: 'button', 'aria-label': label, title: label, onclick: (e) => { e.stopPropagation(); onclick(); } }, icon('info'));
function rpAZ(list, letterOf) {
  // A–Z-Register am rechten Rand
  const az = h('div', { class: 'rp-az' });
  const jump = (y) => {
    const r = az.getBoundingClientRect(), kids = az.children;
    const i = Math.min(kids.length - 1, Math.max(0, Math.floor((y - r.top) / r.height * kids.length)));
    const L = kids[i]?.dataset.l; if (!L) return;
    const rows = [...list.querySelectorAll('.rp-row[data-l]')];
    const hit = rows.find((x) => x.dataset.l >= L) || rows[rows.length - 1];
    if (hit) list.scrollTop = hit.offsetTop - list.offsetTop;
  };
  az.append(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => h('span', { 'data-l': l }, l)));
  az.addEventListener('pointerdown', (e) => { e.preventDefault(); try { az.setPointerCapture(e.pointerId); } catch { /* egal */ } jump(e.clientY); const mv = (ev) => jump(ev.clientY); az.addEventListener('pointermove', mv); const up = () => { az.removeEventListener('pointermove', mv); az.removeEventListener('pointerup', up); az.removeEventListener('pointercancel', up); }; az.addEventListener('pointerup', up); az.addEventListener('pointercancel', up); });
  return az;
}
const letterOf = (t) => { const c = String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().charAt(0).toUpperCase(); return c >= 'A' && c <= 'Z' ? c : '#'; };
function renderLibPanel(p, focusSearch = false) {
  p.className = 'rp-wide';
  const search = h('input', { type: 'search', placeholder: 'Suchen: Titel, Komponist, ID …', autocomplete: 'off', 'aria-label': 'Noten suchen' });
  let sort = settings.panelSort === 'recent' ? 'recent' : 'az';
  const list = h('div', { class: 'rp-list' });
  const segBox = h('div', { class: 'rp-seg-row' });
  const wrap = h('div', { class: 'rp-listwrap' }, list);
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    let arr = scores.filter((s) => matchesQuery(s, q));
    if (sort === 'recent') arr = arr.filter((s) => s.opened).sort((a, b) => b.opened - a.opened);
    else arr.sort((a, b) => collator.compare(a.title, b.title));
    const LIMIT = sort === 'az' && !q ? 5000 : 300;
    list.replaceChildren(...arr.slice(0, LIMIT).map((s) => h('div', { class: `rp-row${R.score?.id === s.id ? ' current' : ''}`, role: 'button', 'data-l': sort === 'az' ? letterOf(s.title) : null, onclick: () => { closePanel(); openInReader([s.id], 0); } },
      h('div', { class: 'grow' }, h('div', { class: 't' }, s.title), s.composer ? h('div', { class: 's' }, s.composer) : null),
      rpInfo(() => { closePanel(); editScore(s); }))),
      ...[arr.length > LIMIT ? h('div', { class: 'rp-more' }, `${arr.length - LIMIT} weitere, bitte Suche eingrenzen`) : null,
      !arr.length ? h('div', { class: 'rp-more' }, 'Nichts gefunden') : null].filter(Boolean));
    segBox.replaceChildren(rpSeg([['az', 'Titel'], ['recent', 'Zuletzt gespielt']], sort, (k) => { sort = k; settings.panelSort = k; saveSettings(); draw(); list.scrollTop = 0; }));
    wrap.querySelector('.rp-az')?.remove();
    if (sort === 'az' && !q && arr.length > 20) wrap.append(rpAZ(list));
    const cur = list.querySelector('.rp-row.current');
    if (cur && !q) requestAnimationFrame(() => { list.scrollTop = Math.max(0, cur.offsetTop - list.offsetTop - 60); });
  };
  search.addEventListener('input', draw);
  draw();
  p.replaceChildren(
    rpNav(rpLink('Übersicht', () => closeReader(), 'back'), rpLink('Bearbeiten', () => { const s = R.score; closePanel(); if (s) editScore(s); })),
    h('div', { class: 'rp-big' }, 'Alle Noten', h('span', { class: 'rp-count' }, String(scores.length))),
    segBox, h('div', { class: 'rp-search' }, search), wrap);
  if (focusSearch) setTimeout(() => search.focus(), 60);
}
function reopenSetPanel(sl) {
  if ($('#reader').hidden) return;
  if (panelKind !== 'sets') togglePanel('sets');
  const pn = $('#r-panel');
  renderSetPanel(pn, sl);
  placePanel(pn, $('#r-sets'));
}
function renderSetPanel(p, sl) {
  p.className = 'rp-wide';
  if (!sl) {
    const sorted = setlists.slice().sort((a, b) => collator.compare(a.name, b.name));
    p.replaceChildren(
      rpNav(null, h('button', { type: 'button', class: 'rp-link', 'aria-label': 'Neue Setlist', title: 'Neue Setlist', onclick: async () => {
        closePanel();
        const x = await createSetlistInPlace();
        if (!x) { reopenSetPanel(null); return; }
        editSetlist(x, () => reopenSetPanel(x));
      } }, icon('plus'))),
      h('div', { class: 'rp-big' }, 'Setlists'),
      h('div', { class: 'rp-listwrap' }, h('div', { class: 'rp-list' }, sorted.length ? sorted.map((x) => addSwipeRemove(h('div', { class: `rp-row${R.setlist?.id === x.id ? ' current' : ''}`, role: 'button', onclick: () => renderSetPanel(p, x) },
        h('div', { class: 'grow' }, h('div', { class: 't' }, x.name), h('div', { class: 's' }, stLabel(slCount(x)))), h('span', { class: 'rp-chev' }, icon('chev'))),
      async () => { closePanel(); await deleteSetlist(x); reopenSetPanel(null); }, 'Löschen'))
        : h('div', { class: 'rp-more' }, 'Noch keine Setlists. Mit + oben eine anlegen.'))));
    return;
  }
  let sort = settings.setPanelSort || 'manual';
  const list = h('div', { class: 'rp-list' }), segBox = h('div', { class: 'rp-seg-row' });
  const draw = () => {
    const entries = sl.items.map((id, si) => ({ id, si, ph: isPh(id), s: scoreById(id) })).filter((o) => o.ph || o.s);
    const order = sort === 'manual' ? entries : entries.filter((o) => !o.ph);
    if (sort === 'title') order.sort((a, b) => collator.compare(a.s.title, b.s.title));
    else if (sort === 'ref') order.sort((a, b) => collator.compare(String(a.s.ref || '~'), String(b.s.ref || '~')));
    else if (sort === 'recent') order.sort((a, b) => (b.s.opened || 0) - (a.s.opened || 0));
    else if (sort === 'shuffle') { for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } }
    const ids = order.filter((o) => !o.ph).map((o) => o.id);
    let k = 0;
    list.replaceChildren(...order.map((o) => {
      if (o.ph) return h('div', { class: 'rp-ph' }, phName(o.id));
      const qi = k++;
      return addSwipeRemove(h('div', { class: `rp-row${R.setlist?.id === sl.id && R.score?.id === o.id ? ' current' : ''}`, role: 'button', onclick: () => { closePanel(); openInReader(ids, qi, { setlist: sl, fromStart: true }); } },
        h('div', { class: 'grow' }, h('div', { class: 't' }, o.s.title), h('div', { class: 's' }, [o.s.composer, sort === 'ref' && o.s.ref ? `ID ${o.s.ref}` : ''].filter(Boolean).join(' · '))),
        rpInfo(() => { closePanel(); editScore(o.s); })), async () => { await removeFromSetlist(sl, o.si); const pnl = $('#r-panel'); if (!pnl.hidden) { renderSetPanel(pnl, sl); placePanel(pnl, $('#r-sets')); } });
    }));
    if (!order.length) list.append(h('div', { class: 'rp-more' }, 'Diese Setlist ist leer. Mit „Bearbeiten“ Stücke und Platzhalter hinzufügen.'));
    segBox.replaceChildren(rpSeg([['manual', 'Manuell'], ['title', 'Titel'], ['ref', 'ID'], ['recent', 'Zuletzt'], ['shuffle', 'Zufällig']], sort, (key) => { sort = key; if (key !== 'shuffle') { settings.setPanelSort = key; saveSettings(); } draw(); }));
  };
  p.replaceChildren(
    rpNav(rpLink('Setlists', () => renderSetPanel(p, null), 'back'),
      h('button', { type: 'button', class: 'rp-link', 'aria-label': 'Stücke hinzufügen', title: 'Stücke hinzufügen', onclick: async () => {
        closePanel();
        const n = await pickScores(sl);
        if (n) toast(`${stLabel(n)} hinzugefügt`);
        reopenSetPanel(sl);
      } }, icon('plus')),
      h('button', { type: 'button', class: 'rp-link rp-edit', onclick: () => { closePanel(); editSetlist(sl, () => reopenSetPanel(sl)); } }, 'Bearbeiten')),
    h('div', { class: 'rp-big' }, sl.name), segBox, h('div', { class: 'rp-listwrap' }, list));
  draw();
  const cur = list.querySelector('.rp-row.current');
  if (cur) requestAnimationFrame(() => { list.scrollTop = Math.max(0, cur.offsetTop - list.offsetTop - 60); });
}
// Lesezeichen: eigene Lesezeichen (score.bookmarks [{p, title}]), alle Seiten, Sprungmarken
function renderMarksPanel(p) {
  p.className = 'rp-wide';
  const s = R.score; if (!s) return;
  let tab = settings.marksTab || 'marks';
  const list = h('div', { class: 'rp-list' }), segBox = h('div', { class: 'rp-seg-row' });
  const go = (pg) => { closePanel(); R.page = Math.min(R.doc?.numPages || 1, Math.max(1, pg)); if (isTwoUp() && R.page % 2 === 0) R.page -= 1; renderSpread(); };
  const n = R.doc?.numPages || s.pages || 1;
  const draw = () => {
    let rows = [];
    if (tab === 'marks') {
      const bm = (s.bookmarks || []).slice().sort((a, b) => a.p - b.p);
      rows = bm.map((b) => h('div', { class: `rp-row${b.p === R.page ? ' current' : ''}`, role: 'button', onclick: () => go(b.p) },
        h('div', { class: 'grow' }, h('div', { class: 't' }, b.title || `Seite ${b.p}`), h('div', { class: 's' }, `Seite ${b.p}`)),
        h('span', { class: 'rp-info', role: 'button', 'aria-label': 'Lesezeichen entfernen', title: 'Entfernen', onclick: (e) => { e.stopPropagation(); s.bookmarks = (s.bookmarks || []).filter((x) => x !== b); db.put('scores', s); draw(); } }, icon('x'))));
      if (!rows.length) rows = [h('div', { class: 'rp-more' }, 'Noch keine Lesezeichen. Mit + oben die aktuelle Seite merken.')];
    } else if (tab === 'pages') {
      for (let i = 1; i <= n; i++) rows.push(h('div', { class: `rp-row${i === R.page ? ' current' : ''}`, role: 'button', onclick: () => go(i) }, h('div', { class: 'grow' }, h('div', { class: 't' }, `Seite ${i}`), (R.annos.get(i) || []).length ? h('div', { class: 's' }, 'mit Anmerkungen') : null)));
    } else {
      for (const [pg, items] of [...R.annos.entries()].sort((a, b) => a[0] - b[0])) for (const it of items || []) if (it.t === 'link') {
        rows.push(h('div', { class: 'rp-row', role: 'button', onclick: () => go(pg) }, h('div', { class: 'grow' }, h('div', { class: 't' }, it.label || `Sprungmarke nach Seite ${it.tp}`), h('div', { class: 's' }, `auf Seite ${pg}, springt nach Seite ${it.tp}`))));
      }
      if (!rows.length) rows = [h('div', { class: 'rp-more' }, 'Keine Sprungmarken. Anlegen beim Anmerken mit dem Sprung-Werkzeug.')];
    }
    list.replaceChildren(...rows);
    segBox.replaceChildren(rpSeg([['marks', 'Lesezeichen'], ['pages', 'Seiten'], ['links', 'Sprungmarken']], tab, (k) => { tab = k; settings.marksTab = k; saveSettings(); draw(); }));
    const cur = list.querySelector('.rp-row.current');
    if (cur) requestAnimationFrame(() => { list.scrollTop = Math.max(0, cur.offsetTop - list.offsetTop - 60); });
  };
  p.replaceChildren(
    rpNav(null, h('button', { type: 'button', class: 'rp-link', 'aria-label': 'Lesezeichen für diese Seite', title: 'Diese Seite als Lesezeichen', onclick: () => { addBookmark(); tab = 'marks'; draw(); } }, icon('plus'))),
    h('div', { class: 'rp-big' }, 'Lesezeichen'), segBox, h('div', { class: 'rp-listwrap' }, list));
  draw();
}
async function addBookmark() {
  const s = R.score; if (!s) return;
  s.bookmarks = Array.isArray(s.bookmarks) ? s.bookmarks : [];
  if (s.bookmarks.some((b) => b.p === R.page)) { toast(`Seite ${R.page} ist schon ein Lesezeichen`); return; }
  s.bookmarks.push({ p: R.page, title: `Seite ${R.page}` });
  await db.put('scores', s);
  toast(`Lesezeichen: Seite ${R.page}`);
}
async function shareCurrentPdf() {
  const s = R.score; if (!s) return;
  const f = await db.get('files', s.id);
  if (!f?.data) { toast('PDF nicht gefunden'); return; }
  const name = (s.file && /\.pdf$/i.test(s.file) ? s.file : `${s.title || 'Noten'}.pdf`).replace(/[\\/:*?"<>|]/g, '-');
  await deliverFiles([new File([f.data], name, { type: 'application/pdf' })], s.title, '');
}
function renderMenuPanel(p, kind) {
  p.className = 'rp-menu';
  const row = (label, iconName, onclick, extra = {}) => h('button', { type: 'button', class: `rm-row${extra.danger ? ' danger' : ''}${extra.on ? ' on' : ''}`, onclick: () => { closePanel(); onclick(); } },
    h('span', { class: 'rm-l' }, label), extra.on ? h('span', { class: 'rm-check' }, icon('check')) : null, h('span', { class: 'rm-ic' }, icon(iconName)));
  const group = (...rows) => h('div', { class: 'rm-group' }, ...rows.filter(Boolean));
  const s = R.score;
  if (kind === 'more') {
    const iconBtn = (iconName, label, onclick) => h('button', { type: 'button', class: 'rm-icbtn', 'aria-label': label, title: label, onclick: () => { closePanel(); onclick(); } }, icon(iconName));
    p.replaceChildren(
      h('div', { class: 'rm-icons' }, iconBtn('info', 'Infos und Bearbeiten', () => s && editScore(s)), iconBtn('book', 'Lesezeichen für diese Seite', addBookmark), iconBtn('share', 'PDF teilen', shareCurrentPdf)),
      group(row('In der Übersicht zeigen', 'grid', () => showInLibrary(s))),
      group(R.setlist && s && !R.setlist.items.includes(s.id) ? row(`Zu „${R.setlist.name}“ hinzufügen`, 'plus', async () => { const sl = setlists.find((x) => x.id === R.setlist.id); if (!sl) return; sl.items.push(s.id); await db.put('setlists', sl); toast(`Zu „${sl.name}“ hinzugefügt`); }) : null,
        row('Zu einer Setlist hinzufügen …', 'list', () => s && addToSetlistDialog([s.id]))),
      group(partsOf(s || {}).length > 1 ? row('Stimme wechseln …', 'parts', chooseParts) : null,
        row('Zuschneiden und drehen', 'clefturn', () => { showChrome(true, false); cropEditor(R.score, R.page); })),
      group(row('Löschen …', 'trash', async () => { if (!s) return; await deleteScore(s); if (!scoreById(s.id)) closeReader(); }, { danger: true })));
  } else if (kind === 'tools') {
    p.replaceChildren(
      group(row('Metronom und Stimmgerät', 'metronome', () => practice.toggleTools()),
        row('Musik zum Mitspielen', 'music', () => practice.toggleMusic()),
        row('Üben: Aufnahme und Tagebuch', 'mic', () => practice.toggleUeben())),
      group(row('Ansicht …', 'book', chooseView),
        row('Nachtansicht', 'moon', () => { settings.night = nightOn() ? 'off' : 'on'; saveSettings(); applyNight(); }, { on: nightOn() }),
        row('Zuschneiden und drehen', 'clefturn', () => { showChrome(true, false); cropEditor(R.score, R.page); })),
      group(row('Auftrittsmodus', 'lock', () => setLocked(true))));
  } else if (kind === 'sync') {
    const g = group(row('Abgleich und Sicherung …', 'gear', () => openSettings('sync')));
    p.replaceChildren(g);
    nasCaps().then((c) => { if (c?.folder && p.classList.contains('rp-menu') && panelKind === 'sync') { g.append(row('Jetzt auf das NAS sichern', 'download', () => nasBackup())); placePanel(p, $('#r-sync')); } });
  }
}
// Seitenvorschau beim Ziehen des Schiebereglers
let previewTok = 0;
async function showSliderPreview(pg) {
  const box = $('#r-preview'), sl = $('#r-slider');
  if (!R.doc || !box) return;
  const tok = ++previewTok;
  const r = sl.getBoundingClientRect(), max = +sl.max || 1;
  const x = r.left + (max > 1 ? (pg - 1) / (max - 1) : 0) * r.width;
  box.hidden = false;
  box.style.left = Math.min(innerWidth - 80, Math.max(80, x)) + 'px';
  box.querySelector('span').textContent = `Seite ${pg}`;
  try {
    const page = await R.doc.getPage(pg);
    if (tok !== previewTok) return;
    const vp0 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 130 / vp0.width });
    const c = box.querySelector('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  } catch { /* egal */ }
}
function hideSliderPreview() { previewTok++; const b = $('#r-preview'); if (b) b.hidden = true; }

function hideJumpBack() { R.jumpBack = null; const b = $('#jump-back'); if (b) b.hidden = true; }
// „In der Übersicht zeigen“: Leser schließen, zum Stück springen und es farbig markieren
function showInLibrary(s) {
  if (!s) { closeReader(); return; }
  state.markId = s.id;
  state.reveal = s.id;
  if (state.tab !== 'library') setTab('library');
  // Suche leeren, damit das Stück in seiner Umgebung steht; Bereich/Filter nur, wenn es dort nicht vorkommt
  state.query = '';
  const q = $('#search'); if (q) q.value = '';
  const sec = state.lib || 'all';
  if (sec === 'setlists' || sec.startsWith('pick:') || !filteredScores().some((x) => x.id === s.id)) {
    state.lib = 'all'; state.filter = NO_FILTER();
  }
  closeReader();
  // falls der Leser schon zu war (kein popstate), selbst zeichnen
  setTimeout(() => { if (state.reveal) renderLibrary(); }, 400);
}
function revealMarked() {
  const id = state.reveal;
  if (!id) return;
  const el = document.querySelector(`#score-grid [data-id="${CSS.escape(id)}"]`);
  if (!el) return;
  state.reveal = null;
  const go = () => el.scrollIntoView({ block: 'center' });
  go(); requestAnimationFrame(() => requestAnimationFrame(go));
  el.classList.remove('flash-mark'); void el.offsetWidth; el.classList.add('flash-mark');
}
function resumeLastRead() {
  const last = state.lastRead;
  if (!last || !scoreById(last.id)) return;
  const sl = last.sl && setlists.find((x) => x.id === last.sl);
  const ids = sl ? sl.items.filter((x) => scoreById(x)) : [];
  const qi = sl ? ids.indexOf(last.id) : -1;
  if (sl && qi >= 0) openReader(ids, qi, { setlist: sl }); else openReader([last.id], 0);
}
function renderResumeBar() {
  const bar = $('#resume-bar');
  if (!bar) return;
  const last = state.lastRead;
  const s = last && scoreById(last.id);
  const sl = last?.sl && setlists.find((x) => x.id === last.sl);
  const show = !!s && $('#reader').hidden && state.resumeHidden !== s.id && !state.selecting && state.tab !== 'inbox';
  bar.hidden = !show;
  document.body.classList.toggle('has-resume', show);
  if (!show) return;
  bar.querySelector('.rb-t').textContent = s.title + (sl ? ` · ${sl.name}` : '');
  bar.querySelector('.rb-pg').textContent = s.lastPage > 1 ? `S. ${s.lastPage}` : '';
}
function closeReader() {
  hideJumpBack();
  practice?.flush?.();
  if (history.state?.reader) history.back();
  else doCloseReader();
}
function doCloseReader() {
  if ($('#reader').hidden) return;
  // zuletzt gelesenes Stück merken, damit es in der Setlist markiert ist
  state.lastRead = R.score ? { id: R.score.id, sl: R.setlist?.id || null, qi: R.qi } : null;
  if (R.setlist && state.tab === 'setlists' && setlists.some((x) => x.id === R.setlist.id)) state.openSetlist = R.setlist.id;
  closePanel(); hideSliderPreview();
  settings.last = null; saveSettings();
  setAnnotate(false);
  closeDoc();
  exitFullscreen();
  $('#pages').replaceChildren();
  $('#reader').hidden = true;
  document.body.classList.remove('reading');
  updateClock();
  releaseWakeLock();
  practice?.scoreChanged();
  renderLibrary();
  if (state.tab === 'setlists') renderSetlists();
}
window.addEventListener('popstate', () => { if (!$('#reader').hidden) doCloseReader(); });

function updateReaderInfo() {
  const s = R.score;
  if (!s) return;
  $('#r-title').textContent = s.title;
  $('#r-sub').textContent = [s.composer, s.ref ? `ID ${s.ref}` : ''].filter(Boolean).join(' · ');
  $('#r-parts').hidden = partsOf(s).length < 2;
  const n = R.doc?.numPages || s.pages;
  const two = isTwoUp() && R.page < n;
  $('#r-page').textContent = two ? `${R.page}–${R.page + 1} / ${n}` : `${R.page} / ${n}`;
  const rpg = $('#r-pg'); if (rpg) rpg.textContent = two ? `, Seite ${R.page}–${R.page + 1} von ${n}` : `, Seite ${R.page} von ${n}`;
  const ap = $('#a-page'); if (ap) ap.textContent = innerWidth < 560 ? (two ? `${R.page}–${R.page + 1} / ${n}` : `${R.page} / ${n}`) : two ? `Seite ${R.page}–${R.page + 1} von ${n}` : `Seite ${R.page} von ${n}`;
  const slider = $('#r-slider');
  slider.max = n; slider.value = R.page; slider.disabled = n < 2;
  const nav = $('#setlist-nav');
  nav.hidden = R.queue.length < 2;
  if (R.queue.length > 1) {
    const prev = scoreById(R.queue[R.qi - 1]);
    const next = scoreById(R.queue[R.qi + 1]);
    $('#sl-prev').disabled = !prev; $('#sl-next').disabled = !next;
    $('#sl-prev-lbl').textContent = prev ? prev.title : '';
    $('#sl-next-lbl').textContent = next ? next.title : 'Ende';
    $('#sl-pos').textContent = `${R.setlist ? R.setlist.name + ' · ' : ''}${R.qi + 1} / ${R.queue.length}`;
  }
}

async function getPageView(n, maxW, maxH) {
  const mode = viewMode();
  const cropOn = cropEnabled() || !!R.score?.cropBox;
  const key = `${n}|${Math.round(maxW)}|${Math.round(maxH)}|${mode}|${cropOn ? 'c' + (R.cropRev || 0) : ''}|${orientKey(orientOf(R.score, n))}`;
  if (R.cache.has(key)) {
    const v = R.cache.get(key);
    R.cache.delete(key); R.cache.set(key, v);
    return v.promise;
  }
  const doc = R.doc;
  const promise = (async () => {
    const page = await doc.getPage(n);
    const adj = orientOf(R.score, n);
    const vp1 = adjViewport(page, 1, adj);
    // Zuschnitt: sichtbarer Ausschnitt [x, y, w, h] relativ zur Seite
    const c = (cropOn && await getCrop(page, n)) || [0, 0, 1, 1];
    const fw = vp1.width * c[2], fh = vp1.height * c[3];
    const scale = mode === 'width' ? maxW / fw : Math.min(maxW / fw, maxH / fh);
    const cssW = Math.floor(vp1.width * scale); // ganze Seite (für Anmerkungen)
    const cssH = Math.floor(vp1.height * scale);
    const boxW = Math.floor(fw * scale), boxH = Math.floor(fh * scale); // sichtbarer Teil
    const offX = Math.round(c[0] * cssW), offY = Math.round(c[1] * cssH);
    let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const maxArea = 9e6; // iOS hat ein knappes Speicherlimit für Canvas
    if (boxW * boxH * dpr * dpr > maxArea) dpr = Math.sqrt(maxArea / (boxW * boxH));
    if (adj && cssW * cssH * dpr * dpr > maxArea) dpr = Math.sqrt(maxArea / (cssW * cssH));
    const canvas = h('canvas', { class: 'pdf' });
    canvas.width = Math.floor(boxW * dpr); canvas.height = Math.floor(boxH * dpr);
    canvas.style.width = boxW + 'px'; canvas.style.height = boxH + 'px';
    if (adj) {
      // gedreht/gerade gerichtet: ganze Seite zeichnen, dann den Ausschnitt übernehmen
      const full = await renderAdjusted(page, scale * dpr, adj);
      canvas.getContext('2d').drawImage(full, offX * dpr, offY * dpr, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
      full.width = full.height = 0;
    } else {
      const vp = page.getViewport({ scale: scale * dpr, offsetX: -offX * dpr, offsetY: -offY * dpr });
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    }
    const anno = h('canvas', { class: 'anno' });
    anno.style.width = cssW + 'px'; anno.style.height = cssH + 'px';
    anno.style.left = -offX + 'px'; anno.style.top = -offY + 'px';
    const wrap = h('div', { class: 'page', 'data-page': n });
    wrap.style.width = boxW + 'px'; wrap.style.height = boxH + 'px';
    wrap.append(canvas, anno);
    // Anmerkungs-Ebene deckt die ganze Seite ab, deshalb Auflösung begrenzen
    let adpr = Math.min(dpr, 2);
    if (cssW * cssH * adpr * adpr > maxArea) adpr = Math.sqrt(maxArea / (cssW * cssH));
    const view = { n, wrap, canvas, anno, cssW, cssH, dpr: adpr, pdf: { scale, offX, offY, adj: !!adj } };
    wrap.view = view;
    await drawAnnos(view);
    return view;
  })();
  R.cache.set(key, { promise });
  promise.catch(() => R.cache.delete(key));
  while (R.cache.size > 6) {
    const oldKey = R.cache.keys().next().value;
    const old = R.cache.get(oldKey);
    R.cache.delete(oldKey);
    old.promise.then(freeView).catch(() => {});
  }
  return promise;
}

function stageSize() {
  const st = $('#stage');
  const cs = getComputedStyle(st);
  const w = st.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const hgt = st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  return { w: Math.max(100, w), h: Math.max(100, hgt) };
}

async function renderSpread({ scrollTo = 'top' } = {}) {
  if (!R.doc) return;
  const token = ++R.renderToken;
  const st = $('#stage');
  st.classList.toggle('scroll', viewMode() === 'width');
  const n = R.doc.numPages;
  const two = isTwoUp();
  const nums = two ? [R.page, R.page + 1].filter((x) => x <= n) : [R.page];
  const { w, h: hgt } = stageSize();
  const slotW = two ? w / 2 : w;
  let views;
  try { views = await Promise.all(nums.map((x) => getPageView(x, slotW, hgt))); }
  catch (e) { console.error(e); if (token === R.renderToken) toast('Seite konnte nicht dargestellt werden'); return; }
  if (token !== R.renderToken) return;
  clearHalf();
  zoomReset();
  $('#pages').replaceChildren(...views.map((v) => v.wrap));
  st.scrollTop = scrollTo === 'bottom' ? st.scrollHeight : 0;
  updateReaderInfo();
  if (R.score.lastPage !== R.page) { R.score.lastPage = R.page; db.put('scores', R.score); }
  // Nachbarseiten vorbereiten, damit das Umblättern sofort geht
  const step = nums.length || 1;
  const ahead = [];
  for (let i = 0; i < (two ? 2 : 1); i++) ahead.push(R.page + step + i);
  ahead.push(R.page - step);
  setTimeout(() => {
    if (token !== R.renderToken) return;
    for (const p of ahead) if (p >= 1 && p <= n) getPageView(p, slotW, hgt).catch(() => {});
  }, 120);
}

function flashEdge(side) {
  const el = $('#edge-flash');
  el.className = side + ' on';
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('on')));
}

// Halbe Seite: oben erscheint schon der Anfang der nächsten Seite, unten bleibt das Ende der aktuellen
const halfMode = () => settings.halfTurn && !isTwoUp() && viewMode() !== 'width';
function clearHalf() {
  R.half = false;
  for (const el of $$('#pages .half-ov')) el.parentNode.removeChild(el);
}
// Leere Zeilen (ohne Noten) einer Seite, als Anteil 0..1 der Höhe, in 200 Schritten
function blankRows(canvas) {
  const N = 200, out = new Uint8Array(N);
  try {
    const w = 120, t = document.createElement('canvas');
    t.width = w; t.height = N;
    const c = t.getContext('2d', { willReadFrequently: true });
    c.drawImage(canvas, 0, 0, w, N);
    const d = c.getImageData(0, 0, w, N).data;
    for (let y = 0; y < N; y++) {
      let dark = 0;
      for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i] + d[i + 1] + d[i + 2] < 600) dark++; }
      out[y] = dark <= 1 ? 1 : 0;
    }
  } catch { out.fill(1); }
  return out;
}
// Schnitt möglichst in einer Lücke zwischen zwei Notenzeilen, nahe der Mitte
function halfCut(curCanvas, nextCanvas, k) {
  const a = blankRows(curCanvas), b = blankRows(nextCanvas);
  const N = 200, ratio = (parseFloat(nextCanvas.style.height) * k) / parseFloat(curCanvas.style.height);
  const ok = (y, both) => { const yb = Math.round(y / ratio); return (yb < N ? b[yb] : 1) && (!both || a[y]); };
  for (const both of [true, false]) {
    for (let d = 0; d <= N * 0.2; d++) for (const y of [N / 2 - d, N / 2 + d]) if (ok(y, both)) return y / N;
  }
  return 0.5;
}
async function showHalf() {
  const cur = $('#pages .page');
  if (!cur?.view) return false;
  const { w, h: hgt } = stageSize();
  const next = await getPageView(R.page + 1, w, hgt);
  const nw = parseFloat(next.canvas.style.width), nh = parseFloat(next.canvas.style.height);
  const bw = cur.offsetWidth, k = bw / nw;
  const bh = Math.round(cur.offsetHeight * halfCut(cur.view.canvas, next.canvas, k));
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const cv = h('canvas', { class: 'half-ov' });
  cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr);
  cv.style.width = bw + 'px'; cv.style.height = bh + 'px';
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, bw, bh);
  ctx.drawImage(next.canvas, 0, 0, nw * k, nh * k);
  const offX = -parseFloat(next.anno.style.left) || 0, offY = -parseFloat(next.anno.style.top) || 0;
  if (next.anno.width) ctx.drawImage(next.anno, -offX * k, -offY * k, next.cssW * k, next.cssH * k);
  clearHalf();
  cur.append(cv);
  R.half = true;
  $('#r-page').textContent = `${R.page}/${R.page + 1} / ${R.doc.numPages}`;
  return true;
}

async function goNext() {
  if (!R.doc) return;
  const st = $('#stage');
  if (halfMode() && !R.half && R.page < R.doc.numPages) {
    if (await showHalf()) return;
  }
  if (viewMode() === 'width' && st.scrollTop + st.clientHeight < st.scrollHeight - 4) {
    st.scrollBy({ top: st.clientHeight * 0.85, behavior: 'smooth' });
    return;
  }
  if (R.page + stepSize() <= R.doc.numPages) {
    R.page += stepSize();
    renderSpread();
  } else if (R.qi < R.queue.length - 1) {
    R.qi++;
    await loadScore(R.queue[R.qi], 1);
    toast(`Nächstes Stück: ${R.score.title}`);
  } else {
    flashEdge('right');
    if (R.queue.length > 1) toast('Ende der Setlist');
  }
}
async function goPrev() {
  if (!R.doc) return;
  const st = $('#stage');
  if (R.half) { clearHalf(); updateReaderInfo(); return; }
  if (viewMode() === 'width' && st.scrollTop > 4) {
    st.scrollBy({ top: -st.clientHeight * 0.85, behavior: 'smooth' });
    return;
  }
  if (R.page > 1) {
    R.page = Math.max(1, R.page - stepSize());
    renderSpread({ scrollTo: 'bottom' });
  } else if (R.qi > 0) {
    R.qi--;
    await loadScore(R.queue[R.qi], 'last');
    toast(`Zurück zu: ${R.score.title}`);
  } else {
    flashEdge('left');
  }
}
async function gotoScore(delta) {
  const i = R.qi + delta;
  if (i < 0 || i >= R.queue.length) return;
  R.qi = i;
  await loadScore(R.queue[i], 1);
}

// Uhrzeit oben in der Leseansicht (settings.clock, Standard an)
let clockTimer = 0;
function updateClock() {
  const el = $('#r-clock');
  if (!el) return;
  const on = false; // 1.32.1: Jörg will keine eigene Uhr mehr, die iOS-Statusleiste zeigt die Uhrzeit
  el.hidden = !on;
  clearTimeout(clockTimer);
  if (!on) return;
  const d = new Date();
  el.textContent = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  clockTimer = setTimeout(updateClock, (60 - d.getSeconds()) * 1000 + 50);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) updateClock(); });
function showChrome(show, autoHide = true) {
  $('#reader').classList.toggle('chrome-hidden', !show);
  clearTimeout(R.chromeTimer);
  if (show && autoHide && !R.annotate) R.chromeTimer = setTimeout(() => showChrome(false), 3500);
}
const chromeVisible = () => !$('#reader').classList.contains('chrome-hidden');

async function chooseView() {
  showChrome(true, false);
  const opts = [
    ['auto', 'Ganze Seite', 'Im Querformat auf dem iPad zwei Seiten nebeneinander.'],
    ['single', 'Immer eine Seite', 'Eine Seite, so groß wie möglich.'],
    ['width', 'Breite füllen', 'Seite füllt die Breite, Umblättern scrollt zuerst nach unten. Gut fürs iPhone im Querformat.'],
  ];
  const cropThis = h('input', { type: 'checkbox', checked: cropEnabled() });
  const cropAll = h('input', { type: 'checkbox', checked: settings.autoCrop !== false });
  const halfTurn = h('input', { type: 'checkbox', checked: !!settings.halfTurn });
  const nightSel = h('div', { class: 'seg-row' }, [['off', 'Aus'], ['on', 'An'], ['auto', 'Wie das Gerät']].map(([v, l]) => h('label', { class: 'seg-opt' },
    h('input', { type: 'radio', name: 'night', value: v, checked: (settings.night || 'off') === v, onchange: () => { settings.night = v; saveSettings(); applyNight(); } }), h('span', {}, l))));
  const body = h('div', {},
    h('div', { class: 'choice' }, opts.map(([v, t, d]) => h('label', {},
      h('input', { type: 'radio', name: 'view', value: v, checked: settings.view === v }),
      h('div', {}, h('b', {}, t), h('small', {}, d))))),
    h('h4', { class: 'dlg-sub' }, 'Nachtansicht'),
    nightSel,
    h('p', { class: 'dlg-note' }, 'Helle Noten auf schwarzem Grund, blendet im dunklen Saal nicht. „Wie das Gerät“ schaltet sich mit dem Dunkelmodus vom iPad ein.'),
    h('h4', { class: 'dlg-sub' }, 'Umblättern'),
    h('label', { class: 'check-row' }, halfTurn, h('span', {}, 'Halbe Seite umblättern', h('small', { class: 'sub' }, 'Erst kommt oben der Anfang der nächsten Seite, das Ende der aktuellen bleibt unten stehen. Nur bei einer Seite auf dem Bildschirm.'))),
    h('h4', { class: 'dlg-sub' }, 'Weiße Ränder abschneiden'),
    h('label', { class: 'check-row' }, cropThis, h('span', {}, R.score ? `Bei „${R.score.title}“` : 'Bei diesem Stück')),
    h('label', { class: 'check-row' }, cropAll, h('span', {}, 'Standard für alle Stücke')),
    h('p', { class: 'dlg-note' }, 'Erkennt den Notenbereich jeder Seite und vergrößert ihn auf die ganze Anzeige.'));
  const r = await dialog({ title: 'Ansicht', body, actions: [{ label: 'Abbrechen', value: null }, { label: 'Übernehmen', value: 'ok', primary: true }] });
  if (r === 'ok') {
    const v = $('input[name=view]:checked', body)?.value;
    let changed = false;
    if (v && v !== settings.view) {
      settings.view = v;
      if (isTwoUp() && R.page % 2 === 0) R.page = Math.max(1, R.page - 1);
      changed = true;
    }
    if (halfTurn.checked !== !!settings.halfTurn) { settings.halfTurn = halfTurn.checked; saveSettings(); if (R.half) { clearHalf(); updateReaderInfo(); } }
    const wasCrop = cropEnabled();
    if (cropAll.checked !== (settings.autoCrop !== false)) { settings.autoCrop = cropAll.checked; changed = true; }
    if (R.score) {
      // Stück-Einstellung nur merken, wenn sie vom Standard abweicht
      const def = settings.autoCrop !== false;
      const want = cropThis.checked;
      const had = R.score.crop;
      if (want === def) delete R.score.crop; else R.score.crop = want;
      if (had !== R.score.crop) db.put('scores', R.score);
    }
    if (wasCrop !== cropEnabled()) changed = true;
    if (changed) {
      saveSettings();
      R.cache.clear();
      renderSpread();
    }
  }
  showChrome(true);
}

/* Bildschirm wach halten
   settings.keepAwake: 'reading' (nur im Lesemodus), 'always' (solange die App offen ist), 'off'.
   Zuerst die Wake-Lock-Schnittstelle; auf iPad/iPhone zusätzlich ein stummes Endlos-Video,
   weil die Schnittstelle in Home-Bildschirm-Apps älterer iOS-Versionen nicht zuverlässig wirkt. */
const isAppleTouch = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let awakeVideo = null;
function shouldStayAwake() {
  if (document.visibilityState !== 'visible') return false;
  const mode = settings.keepAwake || 'reading';
  if (mode === 'off') return false;
  if (mode === 'always') return true;
  return !$('#reader').hidden;
}
async function updateKeepAwake() {
  if (!shouldStayAwake()) {
    try { R.wakeLock?.release(); } catch { /* egal */ }
    R.wakeLock = null;
    if (awakeVideo) awakeVideo.pause();
    return;
  }
  let locked = false;
  try {
    if ('wakeLock' in navigator) {
      if (!R.wakeLock) {
        R.wakeLock = await navigator.wakeLock.request('screen');
        R.wakeLock.addEventListener('release', () => { R.wakeLock = null; });
      }
      locked = true;
    }
  } catch { /* nicht erlaubt oder nicht unterstützt */ }
  // Einstellung kann sich während des Wartens geändert haben
  if (!shouldStayAwake()) { try { R.wakeLock?.release(); } catch { /* egal */ } R.wakeLock = null; awakeVideo?.pause(); return; }
  if (!locked || isAppleTouch) {
    if (!awakeVideo) {
      awakeVideo = h('video', { src: 'vendor/wach.mp4', muted: true, playsinline: true, loop: true, 'aria-hidden': 'true', style: 'position:fixed;width:1px;height:1px;opacity:0.01;pointer-events:none;left:0;bottom:0' });
      awakeVideo.muted = true; awakeVideo.playsInline = true;
      document.body.append(awakeVideo);
    }
    awakeVideo.play().catch(() => { /* braucht ein Antippen; wird beim nächsten Tippen erneut versucht */ });
  }
}
const requestWakeLock = () => updateKeepAwake();
const releaseWakeLock = () => setTimeout(updateKeepAwake, 0);
document.addEventListener('visibilitychange', updateKeepAwake);
// Video-Wiedergabe ist auf iOS nur nach einer Berührung erlaubt
document.addEventListener('pointerup', () => { if (shouldStayAwake() && (!R.wakeLock || (awakeVideo && awakeVideo.paused))) updateKeepAwake(); }, true);

/* ---------- Anmerkungen ---------- */
const SIZES = { pen: [0.0016, 0.0028, 0.0048], hl: [0.012, 0.02, 0.03], white: [0.008, 0.016, 0.03], staff: [0.0009, 0.0013, 0.0019] };
// Lineal und Retusche
const RETOUCH_TOOLS = ['line', 'staff', 'white', 'rect', 'lasso'];
const ITEM_FOR_TOOL = { link: ['link'], stamp: ['stamp', 'hairpin'], text: ['text'], rect: ['rect'], line: ['line'], staff: ['staff'], lasso: ['poly'] };
const inkColor = () => (R.color === '#ffd400' ? '#1a1a1a' : R.color);
const PEN_COLORS = [['#1a1a1a', 'Schwarz'], ['#6b6b6b', 'Grau'], ['#d2312d', 'Rot'], ['#8e1b1b', 'Dunkelrot'], ['#e87d1e', 'Orange'], ['#2e9b48', 'Grün'], ['#1f62d0', 'Blau'], ['#7b3fbf', 'Lila'], ['#8a5a2b', 'Braun'], ['#ffffff', 'Weiß']];
const HL_COLORS = [['#ffd400', 'Gelb'], ['#7ed957', 'Grün'], ['#ff6fb5', 'Pink'], ['#ffa23a', 'Orange'], ['#5ec8ff', 'Hellblau'], ['#b58cff', 'Lila'], ['#ff5a4f', 'Rot'], ['#ffffff', 'Weiß']];
function buildColorBar() {
  const bar = $('#color-bar');
  const hl = R.tool === 'hl';
  const cur = hl ? R.hlColor : R.color;
  const key = hl ? 'customHl' : 'customPen';
  const base = hl ? HL_COLORS : PEN_COLORS;
  const own = (settings[key] || []).filter((c) => !base.some(([x]) => x === c));
  const setColor = (c) => {
    if (hl) { R.hlColor = c; settings.hlColor = c; } else { R.color = c; settings.penColor = c; }
    saveSettings(); updateToolUI();
  };
  const picker = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#1a1a1a', 'aria-label': 'Eigene Farbe wählen' });
  picker.addEventListener('change', () => {
    const c = picker.value.toLowerCase();
    if (!base.some(([x]) => x === c)) settings[key] = [c, ...(settings[key] || []).filter((x) => x !== c)].slice(0, 5);
    setColor(c);
  });
  const ownSw = own.map((c) => h('button', {
    type: 'button', class: `tool swatch own${c === cur ? ' active' : ''}`, 'aria-label': `Eigene Farbe ${c}`, title: 'Eigene Farbe (gedrückt halten zum Entfernen)',
    onclick: () => setColor(c),
    oncontextmenu: (e) => { e.preventDefault(); settings[key] = (settings[key] || []).filter((x) => x !== c); saveSettings(); buildColorBar(); },
  }, h('span', { class: `dot${hl ? ' hl' : ''}`, style: `background:${c}` })));
  bar.replaceChildren(h('span', { class: 'stamp-label' }, hl ? 'Marker' : 'Stift'),
    ...base.map(([c, name]) => h('button', {
      type: 'button', class: `tool swatch${c === cur ? ' active' : ''}`, 'aria-label': `${hl ? 'Marker' : 'Stift'} ${name}`, title: name,
      onclick: () => setColor(c),
    }, h('span', { class: `dot${c === '#ffffff' ? ' white' : ''}${hl ? ' hl' : ''}`, style: `background:${c}` }))),
    h('span', { class: 'sep' }), ...ownSw,
    h('label', { class: 'tool swatch picker', title: 'Eigene Farbe wählen' }, h('span', { class: `dot rainbow${hl ? ' hl' : ''}` }), picker));
}


// Vorlagen: gespeicherte Stifte (Werkzeug, Farbe, Stärke), Texte und Musikzeichen
let presetEdit = false;

/* Stift-Fenster: Farbraster, Stärke und Deckkraft mit Vorschau (Bedienung wie bei forScore) */
const PEN_RANGE = { pen: [0.0008, 0.008], hl: [0.006, 0.045] };
const DEF_OPACITY = { pen: 1, hl: 0.38 };
function strokeWidth(t) { return settings.penW?.[t] || SIZES[t][settings.penSize - 1]; }
function strokeOpacity(t) { const o = settings.penO?.[t]; return o == null ? DEF_OPACITY[t] : o; }
const GRID_COLORS = (() => {
  const out = ['#000000', '#3a3a3a', '#6b6b6b', '#9b9b9b', '#c8c8c8', '#ffffff'];
  const hues = [0, 28, 52, 130, 205, 275];
  for (const [s, l] of [[75, 28], [72, 45], [85, 60], [80, 78]]) {
    for (const hh of hues) {
      const a = s / 100 * Math.min(l, 100 - l) / 100;
      const f = (n) => { const k = (n + hh / 30) % 12; const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0'); };
      out.push(`#${f(0)}${f(8)}${f(4)}`);
    }
  }
  return out;
})();
function penPopKind() { return R.tool === 'hl' ? 'hl' : 'pen'; }
function drawPenPreview() {
  const c = $('#pp-preview'); if (!c) return;
  const k = penPopKind(), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#111'; ctx.font = 'italic 700 34px Georgia, serif'; ctx.fillText('Notenreader', 30, 68);
  const col = k === 'hl' ? R.hlColor : R.color;
  ctx.save();
  ctx.strokeStyle = col; ctx.lineCap = k === 'hl' ? 'butt' : 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, strokeWidth(k) * 700);
  ctx.globalAlpha = strokeOpacity(k);
  if (k === 'hl' && !/^#f{6}$/i.test(col)) ctx.globalCompositeOperation = 'multiply';
  ctx.beginPath();
  if (k === 'hl') { ctx.moveTo(24, 58); ctx.lineTo(260, 58); } else { ctx.moveTo(300, 80); ctx.bezierCurveTo(360, 10, 420, 100, 480, 40); ctx.quadraticCurveTo(520, 10, 570, 60); }
  ctx.stroke(); ctx.restore();
}
function renderPenPop() {
  const pop = $('#pen-pop'); if (pop.hidden) return;
  const k = penPopKind(), col = k === 'hl' ? R.hlColor : R.color;
  for (const b of $$('#pp-kind button')) b.classList.toggle('on', b.dataset.k === k);
  $('#pp-grid').replaceChildren(...GRID_COLORS.map((c) => h('button', { type: 'button', class: `pp-sw${c === col ? ' on' : ''}`, style: `background:${c}`, 'aria-label': c, onclick: () => setPenColor(c) })));
  const [lo, hi] = PEN_RANGE[k];
  $('#pp-w').value = Math.round((strokeWidth(k) - lo) / (hi - lo) * 100);
  $('#pp-wv').textContent = `${(strokeWidth(k) * 1000).toFixed(1)}`;
  $('#pp-o').value = Math.round(strokeOpacity(k) * 100);
  $('#pp-ov').textContent = `${Math.round(strokeOpacity(k) * 100)} %`;
  const ci = $('#a-color-in'); if (/^#[0-9a-f]{6}$/i.test(col)) ci.value = col;
  drawPenPreview();
}
function setPenColor(c) {
  if (R.tool === 'hl') { R.hlColor = c; settings.hlColor = c; }
  else { if (R.tool !== 'pen') R.tool = 'pen'; R.color = c; settings.penColor = c; }
  saveSettings(); updateToolUI(); renderPenPop();
}
function openPenPop() {
  if (!['pen', 'hl'].includes(R.tool)) R.tool = 'pen';
  const pop = $('#pen-pop');
  pop.hidden = false;
  const b = $('#a-color').getBoundingClientRect(), bar = $('#anno-bar').getBoundingClientRect();
  const w = Math.min(380, innerWidth - 24);
  pop.style.width = w + 'px';
  pop.style.left = Math.max(12, Math.min(innerWidth - w - 12, b.left + b.width / 2 - w / 2)) + 'px';
  pop.style.top = (bar.bottom + 8) + 'px';
  if (bar.bottom + 8 + pop.offsetHeight > innerHeight - 8) pop.style.top = Math.max(8, bar.top - 8 - pop.offsetHeight) + 'px';
  selectItem(null); updateToolUI(); renderPenPop();
}
function closePenPop() { const p = $('#pen-pop'); if (p) p.hidden = true; }
/* Anmerken-Leiste verschiebbar (wie forScore): an den Griffen links/rechts nach oben oder unten ziehen */
function placeAnnoBar() {
  const bar = $('#anno-bar');
  if (bar.hidden) return;
  const max = Math.max(0, innerHeight - bar.offsetHeight);
  let t = Math.round((settings.annoBarY || 0) * innerHeight);
  t = Math.min(max, Math.max(0, t));
  if (t < 30) t = 0;
  bar.style.top = t ? t + 'px' : '';
  bar.classList.toggle('floating', t > 0);
  toolsFade();
}
// rechts ausblenden, wenn die Werkzeugzeile breiter ist als der Platz (wischen zeigt den Rest)
function toolsFade() {
  const t = $('#anno-bar .tools'); if (!t) return;
  t.classList.toggle('more', t.scrollLeft + t.clientWidth < t.scrollWidth - 4);
  t.classList.toggle('less', t.scrollLeft > 4);
}
function initAnnoBarDrag() {
  $('#anno-bar .tools')?.addEventListener('scroll', toolsFade, { passive: true });
  let lastTap = 0;
  for (const g of $$('#anno-bar .ab-grip')) {
    g.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const bar = $('#anno-bar'), y0 = e.clientY, t0 = bar.offsetTop;
      let moved = false;
      try { g.setPointerCapture(e.pointerId); } catch { /* egal */ }
      closePenPop();
      const mv = (ev) => {
        if (Math.abs(ev.clientY - y0) > 4) moved = true;
        const max = Math.max(0, innerHeight - bar.offsetHeight);
        let t = Math.min(max, Math.max(0, t0 + ev.clientY - y0));
        if (t < 30) t = 0;
        bar.style.top = t ? t + 'px' : '';
        bar.classList.toggle('floating', t > 0);
      };
      const up = () => {
        g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
        if (!moved) {
          const now = Date.now();
          if (now - lastTap < 350) { // Doppeltipp: oben <-> unten
            settings.annoBarY = bar.classList.contains('floating') ? 0 : 1; saveSettings(); placeAnnoBar(); lastTap = 0; return;
          }
          lastTap = now; return;
        }
        settings.annoBarY = bar.classList.contains('floating') ? bar.offsetTop / innerHeight : 0; saveSettings();
      };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    });
  }
  addEventListener('resize', () => placeAnnoBar());
}

/* 1.39: Beim Anmerken mit zwei Fingern zoomen und verschieben (wie forScore).
   #pages bekommt translate+scale; pagePoint rechnet über getBoundingClientRect, Zeichnen passt also automatisch.
   Nach dem Zoomen wird der sichtbare Ausschnitt scharf nachgezeichnet (canvas.sharp, nur dieser Ausschnitt, Speicher bleibt klein). */
const ZOOM_MAX = 4;
const Z = { s: 1, tx: 0, ty: 0, touches: new Map(), pinch: null, pan: null, sharpTok: 0, sharpTimer: 0 };
function zoomApply() {
  const pages = $('#pages');
  pages.style.transformOrigin = '0 0';
  pages.style.transform = Z.s > 1.001 ? `translate(${Z.tx}px, ${Z.ty}px) scale(${Z.s})` : '';
  const chip = $('#zoom-chip');
  if (chip) { chip.hidden = !(Z.s > 1.001); chip.firstChild.textContent = `${Math.round(Z.s * 100)} %`; }
  $('#stage')?.classList.toggle('zoomed', Z.s > 1.001);
}
function zoomClamp() {
  const pages = $('#pages'), W = pages.offsetWidth, H = pages.offsetHeight;
  Z.s = Math.min(ZOOM_MAX, Math.max(1, Z.s));
  if (Z.s <= 1.001) { Z.s = 1; Z.tx = 0; Z.ty = 0; return; }
  Z.tx = Math.min(0, Math.max(W * (1 - Z.s), Z.tx));
  Z.ty = Math.min(0, Math.max(H * (1 - Z.s), Z.ty));
}
function zoomReset() {
  Z.s = 1; Z.tx = 0; Z.ty = 0; Z.pinch = null; Z.pan = null;
  clearSharp(); zoomApply();
}
function clearSharp() {
  Z.sharpTok++; clearTimeout(Z.sharpTimer);
  for (const c of $$('#pages canvas.sharp')) { c.width = c.height = 0; c.parentNode.removeChild(c); }
}
function scheduleSharp() { clearTimeout(Z.sharpTimer); Z.sharpTimer = setTimeout(sharpen, 220); }
async function sharpen() {
  if (Z.s <= 1.001 || !R.doc) return;
  const tok = ++Z.sharpTok, s = Z.s;
  const sr = $('#stage').getBoundingClientRect();
  for (const wrap of $$('#pages .page')) {
    const v = wrap.view; if (!v?.pdf || v.pdf.adj) continue;
    const r = wrap.getBoundingClientRect();
    const L = Math.max(r.left, sr.left), T = Math.max(r.top, sr.top), Rr = Math.min(r.right, sr.right), B = Math.min(r.bottom, sr.bottom);
    if (Rr - L < 4 || B - T < 4) continue;
    const lx = (L - r.left) / s, ly = (T - r.top) / s, lw = (Rr - L) / s, lh = (B - T) / s;
    let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (lw * s * lh * s * dpr * dpr > 9e6) dpr = Math.sqrt(9e6 / (lw * s * lh * s));
    const k = s * dpr;
    const c = h('canvas', { class: 'sharp' });
    c.width = Math.ceil(lw * k); c.height = Math.ceil(lh * k);
    c.style.cssText = `inset:auto;left:${lx}px;top:${ly}px;width:${lw}px;height:${lh}px;`;
    try {
      const page = await R.doc.getPage(v.n);
      const vp = page.getViewport({ scale: v.pdf.scale * k, offsetX: -(v.pdf.offX + lx) * k, offsetY: -(v.pdf.offY + ly) * k });
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    } catch (e) { console.warn('scharf', e); c.width = c.height = 0; continue; }
    if (tok !== Z.sharpTok || !wrap.isConnected) { c.width = c.height = 0; return; }
    for (const old of wrap.querySelectorAll('canvas.sharp')) { old.width = old.height = 0; old.parentNode.removeChild(old); }
    wrap.insertBefore(c, v.anno);
  }
}
const zoomCentroid = () => { const p = [...Z.touches.values()]; return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1 }; };
function zoomOrigin() { const r = $('#pages').getBoundingClientRect(); return { x: r.left - Z.tx, y: r.top - Z.ty }; }
function abortDrawingForZoom() {
  const d = drawing; if (!d) return;
  drawing = null;
  if (d.before && (d.stroke || d.erase || String(d.mode || '').startsWith('create'))) R.annos.set(d.view.n, d.before);
  paintAnnos(d.view);
}
function zoomDown(e) {
  // 1.41: auch beim normalen Lesen (vor allem iPhone)
  if (e.pointerType !== 'touch' || $('#reader').hidden || settings.locked) return;
  Z.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (Z.touches.size === 2) {
    clearTimeout(longPress.timer); gesture = null;
    abortDrawingForZoom();
    const c = zoomCentroid();
    Z.pinch = { c, s0: Z.s, tx0: Z.tx, ty0: Z.ty, o: zoomOrigin() };
    Z.pan = null; clearSharp();
    e.stopImmediatePropagation(); e.preventDefault();
  } else if (Z.touches.size === 1 && Z.s > 1.001 && !R.annotate) {
    // Lesen im Zoom: ein Finger verschiebt; ein Tipp ohne Bewegung blättert wie gewohnt
    Z.pan = { x: e.clientX, y: e.clientY, tx0: Z.tx, ty0: Z.ty, id: e.pointerId, read: true, moved: false };
  } else if (Z.touches.size === 1 && R.sawPen && Z.s > 1.001) {
    // mit Pencil: ein Finger verschiebt den Ausschnitt
    Z.pan = { x: e.clientX, y: e.clientY, tx0: Z.tx, ty0: Z.ty, id: e.pointerId };
    e.stopImmediatePropagation(); e.preventDefault();
  } else if (Z.touches.size > 2) { e.stopImmediatePropagation(); }
}
function zoomMove(e) {
  if (!Z.touches.has(e.pointerId)) return;
  Z.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (Z.pinch && Z.touches.size >= 2) {
    const c = zoomCentroid(), p = Z.pinch;
    Z.s = Math.min(ZOOM_MAX, Math.max(1, p.s0 * c.d / p.c.d));
    // Punkt unter den Fingern bleibt unter den Fingern
    const px = (p.c.x - p.o.x - p.tx0) / p.s0, py = (p.c.y - p.o.y - p.ty0) / p.s0;
    Z.tx = c.x - p.o.x - px * Z.s; Z.ty = c.y - p.o.y - py * Z.s;
    zoomClamp(); zoomApply();
    e.stopImmediatePropagation(); e.preventDefault();
  } else if (Z.pan && e.pointerId === Z.pan.id) {
    if (Z.pan.read && !Z.pan.moved) {
      if (Math.hypot(e.clientX - Z.pan.x, e.clientY - Z.pan.y) < 8) return;
      Z.pan.moved = true; gesture = null; clearTimeout(longPress.timer);
    }
    Z.tx = Z.pan.tx0 + e.clientX - Z.pan.x; Z.ty = Z.pan.ty0 + e.clientY - Z.pan.y;
    zoomClamp(); zoomApply();
    e.stopImmediatePropagation(); e.preventDefault();
  }
}
function zoomForget(id) {
  if (id == null) Z.touches.clear(); else Z.touches.delete(id);
  if (Z.pinch && Z.touches.size < 2) Z.pinch = null;
  if (Z.pan && (id == null || Z.pan.id === id)) Z.pan = null;
}
function zoomUp(e) {
  if (!Z.touches.has(e.pointerId)) return;
  Z.touches.delete(e.pointerId);
  const was = Z.pinch || (Z.pan && Z.pan.id === e.pointerId && (!Z.pan.read || Z.pan.moved));
  if (Z.pinch && Z.touches.size < 2) Z.pinch = null;
  if (Z.pan && Z.pan.id === e.pointerId) Z.pan = null;
  if (was) { e.stopImmediatePropagation(); if (!Z.pinch && !Z.pan) scheduleSharp(); }
}
function initZoom() {
  const st = $('#stage');
  st.addEventListener('pointerdown', zoomDown, true);
  st.addEventListener('pointermove', zoomMove, true);
  st.addEventListener('pointerup', zoomUp, true);
  st.addEventListener('pointercancel', zoomUp, true);
  // 2.3.2: Loslassen außerhalb von #stage (z. B. über einem Dialog) trotzdem austragen,
  // sonst zählt jede neue Berührung als zweiter Finger und der Leser reagiert nicht mehr
  const tidy = (e) => { if (Z.touches.has(e.pointerId) && !st.contains(e.target)) zoomForget(e.pointerId); };
  window.addEventListener('pointerup', tidy, true);
  window.addEventListener('pointercancel', tidy, true);
  // Safari: eigene Zoom-Geste der Seite abfangen
  // Safari-Gesten als Ersatz, falls die Zwei-Finger-Pointer nicht ankommen (z. B. Ansicht „Breite füllen“)
  st.addEventListener('gesturestart', (e) => {
    e.preventDefault();
    if (Z.pinch || $('#reader').hidden || settings.locked) return;
    clearTimeout(longPress.timer); gesture = null; abortDrawingForZoom();
    Z.g = { s0: Z.s, tx0: Z.tx, ty0: Z.ty, c: { x: e.clientX, y: e.clientY }, o: zoomOrigin() }; clearSharp();
  });
  st.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    const g = Z.g; if (!g || Z.pinch) return;
    Z.s = Math.min(ZOOM_MAX, Math.max(1, g.s0 * e.scale));
    const px = (g.c.x - g.o.x - g.tx0) / g.s0, py = (g.c.y - g.o.y - g.ty0) / g.s0;
    Z.tx = g.c.x - g.o.x - px * Z.s; Z.ty = g.c.y - g.o.y - py * Z.s;
    zoomClamp(); zoomApply();
  });
  st.addEventListener('gestureend', (e) => { e.preventDefault(); if (Z.g) { Z.g = null; scheduleSharp(); } });
  const chip = h('button', { type: 'button', id: 'zoom-chip', hidden: true, title: 'Zurück auf ganze Seite', onclick: () => zoomReset() }, h('span', {}, '100 %'), icon('x'));
  $('#reader').append(chip);
  addEventListener('resize', () => zoomReset());
}
function initPenPop() {
  initAnnoBarDrag();
  initZoom();
  $('#a-color').addEventListener('click', () => { if ($('#pen-pop').hidden) openPenPop(); else closePenPop(); });
  $('#pp-done').addEventListener('click', closePenPop);
  for (const b of $$('#pp-kind button')) b.addEventListener('click', () => { R.tool = b.dataset.k; updateToolUI(); renderPenPop(); });
  $('#pp-w').addEventListener('input', () => {
    const k = penPopKind(), [lo, hi] = PEN_RANGE[k];
    settings.penW = { ...(settings.penW || {}), [k]: lo + (hi - lo) * (+$('#pp-w').value / 100) };
    saveSettings(); renderPenPop(); updateToolUI();
  });
  $('#pp-o').addEventListener('input', () => {
    const k = penPopKind();
    settings.penO = { ...(settings.penO || {}), [k]: +$('#pp-o').value / 100 };
    saveSettings(); renderPenPop();
  });
  $('#pp-save').addEventListener('click', () => savePreset('tool'));
  $('#reader').addEventListener('pointerdown', (e) => { if (!$('#pen-pop').hidden && !e.target.closest('#pen-pop, #a-color, #anno-bar .tool[data-tool="pen"], #anno-bar .tool[data-tool="hl"], #dlg')) closePenPop(); }, true);
}
function presetActive(p) {
  if (p.k === 'text') return R.tool === 'text' && R.presetText === p.txt;
  if (p.k === 'stamp') return R.tool === 'stamp' && R.stamp === p.g;
  const col = p.k === 'hl' ? R.hlColor : R.color;
  if (p.w && Math.abs(strokeWidth(p.k) - p.w) > 1e-6) return false;
  if (!p.w && settings.penW?.[p.k]) return false;
  return R.tool === p.k && settings.penSize === p.s && (p.k === 'white' || col === p.c);
}
function applyPreset(p) {
  R.presetText = null;
  if (p.k === 'text') { R.tool = 'text'; R.presetText = p.txt; }
  else if (p.k === 'stamp') { R.tool = 'stamp'; R.stamp = p.g; }
  else {
    R.tool = p.k; settings.penSize = p.s;
    if (p.k !== 'white') { settings.penW = { ...(settings.penW || {}), [p.k]: p.w || null }; settings.penO = { ...(settings.penO || {}), [p.k]: p.o ?? null }; }
    if (p.k === 'hl') { R.hlColor = p.c; settings.hlColor = p.c; } else if (p.k === 'pen') { R.color = p.c; settings.penColor = p.c; }
    saveSettings();
  }
  selectItem(null); updateToolUI();
}
async function savePreset(kind) {
  const list = presetList();
  let p = null;
  if (kind === 'text') {
    const txt = await askText();
    if (!txt) return;
    p = { k: 'text', txt };
  } else if (R.tool === 'stamp' && R.stamp) p = { k: 'stamp', g: R.stamp };
  else if (['pen', 'hl', 'white'].includes(R.tool)) {
    p = { k: R.tool, c: R.tool === 'hl' ? R.hlColor : R.tool === 'white' ? '#ffffff' : R.color, s: settings.penSize };
    if (R.tool !== 'white') { if (settings.penW?.[R.tool]) p.w = settings.penW[R.tool]; if (settings.penO?.[R.tool] != null) p.o = settings.penO[R.tool]; }
  }
  else if (R.tool === 'text' && R.presetText) return;
  else { toast('Erst einen Stift, Marker oder ein Musikzeichen wählen'); return; }
  if (list.some((q) => JSON.stringify(q) === JSON.stringify(p))) { toast('Diese Vorlage gibt es schon'); return; }
  list.push(p); saveSettings();
  toast('Als Vorlage gespeichert');
  if (p.k === 'text') applyPreset(p); else updateToolUI();
}
const DEFAULT_PRESETS = [
  { k: 'pen', c: '#1a1a1a', s: 1 }, { k: 'pen', c: '#1a1a1a', s: 2 }, { k: 'pen', c: '#1a1a1a', s: 3 },
  { k: 'pen', c: '#d2312d', s: 2 }, { k: 'pen', c: '#1f62d0', s: 2 }, { k: 'white', c: '#ffffff', s: 2 },
  { k: 'hl', c: '#ffd400', s: 2 }, { k: 'hl', c: '#7ed957', s: 2 }, { k: 'hl', c: '#ff6fb5', s: 2 },
];
function presetList() {
  if (!Array.isArray(settings.presets)) { settings.presets = DEFAULT_PRESETS.map((p) => ({ ...p })); saveSettings(); }
  return settings.presets;
}
function isDark(c) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || '');
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.35;
}
function presetIcon(p) {
  if (p.k === 'text') return h('span', { class: 'pr-text' }, p.txt);
  if (p.k === 'stamp') return h('span', { class: `pr-glyph${p.g.startsWith('hairpin') ? ' hp' : ''}` }, p.g.startsWith('hairpin') ? (p.g.endsWith('<') ? '<' : '>') : p.g);
  const w = p.w ? Math.max(1, Math.min(p.k === 'pen' ? 6 : 12, p.w * (p.k === 'pen' ? 900 : 280))) : p.k === 'pen' ? [1.6, 2.6, 4.2][p.s - 1] : [6, 8, 10][p.s - 1];
  const svg = `<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><line x1="7" y1="21" x2="21" y2="7" stroke="${p.c}" stroke-width="${w}" stroke-linecap="${p.k === 'hl' ? 'square' : 'round'}"${p.k === 'hl' ? ' stroke-opacity=".8"' : ''}/></svg>`;
  const lum = /^#[0-9a-f]{6}$/i.test(p.c || '') ? (0.299 * parseInt(p.c.slice(1, 3), 16) + 0.587 * parseInt(p.c.slice(3, 5), 16) + 0.114 * parseInt(p.c.slice(5, 7), 16)) : 0;
  const el = h('span', { class: `pr-stroke${isDark(p.c) ? ' on-light' : ''}${lum > 225 ? ' on-dark' : ''}` });
  el.innerHTML = svg;
  return el;
}
function renderPresetsInline() {
  const box = $('#preset-inline');
  const list = presetList();
  box.replaceChildren(...list.map((p, i) => h('button', {
    type: 'button', class: `tool preset${presetActive(p) ? ' active' : ''}${presetEdit ? ' editing' : ''}`,
    'aria-label': p.k === 'text' ? `Text ${p.txt}` : p.k === 'stamp' ? 'Musikzeichen' : `${p.k === 'hl' ? 'Marker' : p.k === 'white' ? 'Weißer Pinsel' : 'Stift'} Stärke ${p.s}`,
    onclick: () => {
      if (presetEdit) { list.splice(i, 1); saveSettings(); updateToolUI(); return; }
      applyPreset(p);
    },
  }, presetIcon(p), presetEdit ? h('span', { class: 'pr-del' }, icon('x')) : null)));
}
function buildPresetBar() {
  const bar = $('#preset-bar');
  const list = presetList();
  bar.replaceChildren(h('span', { class: 'stamp-label' }, 'Vorlagen'),
    h('button', { type: 'button', class: 'tool wide', title: 'Aktuellen Stift, Marker oder aktuelles Musikzeichen als Vorlage speichern', onclick: () => savePreset('tool') }, icon('plus'), h('span', {}, 'Aktuelles speichern')),
    list.length ? h('button', { type: 'button', class: `tool wide${presetEdit ? ' active' : ''}`, onclick: () => { presetEdit = !presetEdit; updateToolUI(); } }, h('span', {}, presetEdit ? 'Fertig' : 'Entfernen')) : null,
    h('span', { class: 'pr-hint' }, presetEdit ? 'Vorlage oben antippen, um sie zu entfernen' : 'Stift, Farbe und Stärke einstellen oder ein Musikzeichen wählen, dann speichern'));
}
const TEXT_FONTS = [
  ['kursiv', 'Kursiv fett', (px) => `italic 700 ${px}px Georgia, "Times New Roman", serif`],
  ['serif', 'Serifenschrift', (px) => `400 ${px}px Georgia, "Times New Roman", serif`],
  ['serif-b', 'Serifen fett', (px) => `700 ${px}px Georgia, "Times New Roman", serif`],
  ['sans', 'Ohne Serifen', (px) => `500 ${px}px -apple-system, system-ui, "Helvetica Neue", sans-serif`],
  ['sans-b', 'Ohne Serifen fett', (px) => `700 ${px}px -apple-system, system-ui, "Helvetica Neue", sans-serif`],
  ['hand', 'Handschrift', (px) => `400 ${px}px "Marker Felt", "Chalkboard SE", "Comic Sans MS", cursive`],
  ['type', 'Schreibmaschine', (px) => `400 ${px}px "American Typewriter", "Courier New", monospace`],
];
const TEXT_SIZES = [[0.016, 'Sehr klein'], [0.022, 'Klein'], [0.03, 'Mittel'], [0.04, 'Groß'], [0.055, 'Sehr groß'], [0.075, 'Riesig']];
function textFontCss(f, px) { return (TEXT_FONTS.find(([k]) => k === f) || TEXT_FONTS[0])[2](px); }
function textStyle() { return { f: settings.textFont || 'kursiv', s: settings.textSize || 0.03, c: settings.textColor || '#111' }; }
// Schrift/Größe gelten für neue Texte und für einen gerade ausgewählten Text
function initTextStyle() {
  const fs = $('#a-text-font'), ss = $('#a-text-size');
  fs.replaceChildren(...TEXT_FONTS.map(([k, name]) => h('option', { value: k }, name)));
  ss.replaceChildren(...TEXT_SIZES.map(([v, name]) => h('option', { value: String(v) }, name)));
  const st = textStyle();
  fs.value = st.f; ss.value = String(TEXT_SIZES.reduce((a, b) => (Math.abs(b[0] - st.s) < Math.abs(a[0] - st.s) ? b : a))[0]);
  const change = () => {
    settings.textFont = fs.value; settings.textSize = +ss.value; saveSettings();
    const sel = R.sel;
    if (sel && sel.item.t === 'text') {
      const before = snapshot(sel.n);
      sel.item.f = fs.value; sel.item.s = +ss.value;
      pushUndo({ n: sel.n, strokes: before }); saveAnnos(sel.n);
      const v = viewOfPage(sel.n); if (v) paintAnnos(v);
    }
  };
  fs.addEventListener('change', change); ss.addEventListener('change', change);
  // 2.4: Schriftauswahl mit Vorschau (jede Schrift in ihrer eigenen Schrift), Eingabefeld zeigt die gewählte Schrift
  const fb = $('#a-text-font-btn'), fpop = $('#text-fonts');
  fpop.replaceChildren(...TEXT_FONTS.map(([k, name, css]) => h('button', { type: 'button', class: 'tf-opt', 'data-f': k, style: `font:${css(19)}`, onclick: () => {
    fpop.hidden = true;
    if (fs.value !== k) { fs.value = k; fs.dispatchEvent(new Event('change')); }
    syncFontBtn();
  } }, name)));
  fb.addEventListener('click', () => { fpop.hidden = !fpop.hidden; $('#text-colors').hidden = true; });
  document.addEventListener('pointerdown', (e) => { if (!fpop.hidden && !e.target.closest('#text-fonts, #a-text-font-btn')) fpop.hidden = true; }, true);
  fs.addEventListener('change', syncFontBtn);
  syncFontBtn();
  // 1.46: Textfarbe (Jörgs Wunsch), gilt für neue Texte und den ausgewählten Text
  const cb = $('#a-text-color'), pop = $('#text-colors');
  const setSw = (c) => { cb.style.setProperty('--tc', c); for (const b of pop.children) b.classList.toggle('on', b.dataset.c === c); };
  pop.replaceChildren(...PEN_COLORS.map(([c, name]) => h('button', { type: 'button', class: 'tc-sw', 'data-c': c, style: `background:${c}`, 'aria-label': name, title: name, onclick: () => {
    settings.textColor = c; saveSettings(); setSw(c); pop.hidden = true;
    const sel = R.sel;
    if (sel && sel.item.t === 'text') {
      const before = snapshot(sel.n);
      sel.item.c = c;
      pushUndo({ n: sel.n, strokes: before }); saveAnnos(sel.n);
      const v = viewOfPage(sel.n); if (v) paintAnnos(v);
    }
  } })));
  cb.addEventListener('click', () => { pop.hidden = !pop.hidden; $('#text-fonts').hidden = true; });
  document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !e.target.closest('#text-colors, #a-text-color')) pop.hidden = true; }, true);
  setSw(textStyle().c);
  syncTextStyle.setSw = setSw;
}
function syncFontBtn() {
  const fs = $('#a-text-font'), fb = $('#a-text-font-btn');
  if (!fs || !fb) return;
  const [k, name, css] = TEXT_FONTS.find(([f]) => f === fs.value) || TEXT_FONTS[0];
  fb.textContent = name; fb.style.font = css(16);
  $('#a-text-in').style.font = css(17);
  for (const b of $$('#text-fonts .tf-opt')) b.classList.toggle('on', b.dataset.f === k);
}
function syncTextStyle(item) {
  const fs = $('#a-text-font'), ss = $('#a-text-size');
  if (!fs || !item || item.t !== 'text') return;
  fs.value = item.f || 'kursiv';
  syncFontBtn();
  ss.value = String(TEXT_SIZES.reduce((a, b) => (Math.abs(b[0] - item.s) < Math.abs(a[0] - item.s) ? b : a))[0]);
  syncTextStyle.setSw?.(item.c || '#111');
}
// Freier Text: Feld unten, Text kommt mitten auf die sichtbare Seite und ist danach ausgewählt (verschiebbar)
function placeTextBar() {
  const tb = $('#text-bar'), vv = window.visualViewport;
  if (tb.hidden) return;
  const kb = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
  tb.style.bottom = kb + 'px';
}
function visiblePageView() {
  let best = null, area = 0;
  for (const w of $$('#pages .page')) {
    if (!w.view) continue;
    const r = w.getBoundingClientRect();
    const a = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    if (a > area) { area = a; best = w; }
  }
  return best;
}
// 2.4: vorhandenen Text ändern (ausgewählten Text noch einmal antippen)
function startTextEdit(n, item) {
  R.tool = 'text'; R.presetText = null;
  if (R.sel?.item !== item) selectItem({ n, item });
  R.editText = { n, item };
  updateToolUI();
  const inp = $('#a-text-in');
  inp.value = item.txt;
  initTextBar.grow?.();
  $('#a-text-ok').textContent = 'Ändern';
  syncTextStyle(item);
  inp.focus();
  try { inp.setSelectionRange(0, inp.value.length); } catch { /* egal */ }
}
function endTextEdit() {
  if (!R.editText) return;
  R.editText = null;
  const inp = $('#a-text-in');
  if (inp) { inp.value = ''; inp.style.height = ''; inp.blur(); }
  const ok = $('#a-text-ok'); if (ok) ok.textContent = 'Auf die Noten';
}
function cleanText(v) { return String(v || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/^\n+|\n+$/g, '').trim(); }
function initTextBar() {
  const tb = $('#text-bar'), inp = $('#a-text-in');
  const grow = () => { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight + 2, 140) + 'px'; };
  inp.addEventListener('input', grow);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); tb.requestSubmit(); } });
  grow.reset = () => { inp.style.height = ''; };
  initTextBar.grow = grow;
  tb.addEventListener('submit', (e) => {
    e.preventDefault();
    const txt = cleanText(inp.value);
    if (!txt) { inp.focus(); return; }
    if (R.editText) {
      const { n, item } = R.editText;
      if ((R.annos.get(n) || []).includes(item) && item.txt !== txt) {
        const before = snapshot(n);
        item.txt = txt;
        pushUndo({ n, strokes: before }); saveAnnos(n);
        const v = viewOfPage(n); if (v) paintAnnos(v);
      }
      endTextEdit();
      toast('Text geändert');
      return;
    }
    const w = visiblePageView();
    if (!w) return;
    const view = w.view;
    ensureAnnoCanvas(view);
    const r = view.anno.getBoundingClientRect();
    const cx = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2, cy = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2;
    const x = Math.min(0.85, Math.max(0.02, (cx - r.left) / r.width - 0.08)), y = Math.min(0.95, Math.max(0.05, (cy - r.top) / r.height));
    const before = snapshot(view.n);
    addItem(view, { t: 'text', txt, x, y, ...textStyle() }, before);
    inp.value = ''; inp.style.height = ''; inp.blur();
    toast('Text zum Verschieben ziehen, zum Ändern noch einmal antippen');
  });
  window.visualViewport?.addEventListener('resize', placeTextBar);
  window.visualViewport?.addEventListener('scroll', placeTextBar);
}
// Lineal zum Anlegen: liegt über den Noten, Stift/Marker/weißer Pinsel ziehen am Rand entlang gerade
const RULER_H = 72;
let rulerEdge = null;
function rulerLen() { return Math.hypot(innerWidth, innerHeight) * 1.1; }
function placeRuler() {
  const el = $('#ruler'), r = R.ruler;
  el.hidden = !(r && R.annotate);
  if (el.hidden) return;
  const L = rulerLen();
  const body = el.querySelector('.ruler-body');
  body.style.width = L + 'px'; body.style.left = -L / 2 + 'px';
  el.querySelector('.ruler-rot').style.left = Math.min(L / 2, innerWidth * 0.32) - 22 + 'px';
  el.style.transform = `translate(${r.cx}px, ${r.cy}px) rotate(${r.a}deg)`;
  let deg = ((-r.a % 180) + 180) % 180; if (deg > 90) deg -= 180;
  el.querySelector('.ruler-ang').textContent = `${Math.round(Math.abs(deg))}°`;
}
function toggleRuler(on = !R.ruler) {
  if (on) {
    R.ruler = R.rulerLast || { cx: innerWidth / 2, cy: innerHeight / 2, a: 0 };
    if (!['pen', 'hl', 'white'].includes(R.tool)) R.tool = 'pen';
  } else { R.rulerLast = R.ruler; R.ruler = null; }
  selectItem(null); updateToolUI();
}
function snapAngle(a) {
  for (let k = -360; k <= 360; k += 45) if (Math.abs(a - k) < 3) return k;
  return a;
}
function initRuler() {
  const el = $('#ruler'), body = el.querySelector('.ruler-body'), rot = el.querySelector('.ruler-rot');
  const pts = new Map();
  let g = null;
  const start = () => {
    const r = R.ruler, p = [...pts.values()];
    g = { cx: r.cx, cy: r.cy, a: r.a, p0: p.map((q) => ({ ...q })) };
    if (p.length >= 2) {
      g.mid = [(p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2];
      g.ang = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180 / Math.PI;
    }
  };
  body.addEventListener('pointerdown', (e) => {
    if (!R.ruler) return;
    e.preventDefault(); e.stopPropagation();
    try { body.setPointerCapture(e.pointerId); } catch { /* egal */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); start();
  });
  body.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !g) return;
    e.preventDefault();
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.values()], r = R.ruler;
    if (p.length >= 2 && g.mid) {
      const mid = [(p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2];
      const ang = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180 / Math.PI;
      r.cx = g.cx + mid[0] - g.mid[0]; r.cy = g.cy + mid[1] - g.mid[1];
      r.a = snapAngle(g.a + ang - g.ang);
    } else {
      const q0 = g.p0[0], q = p[0];
      r.cx = g.cx + q.x - q0.x; r.cy = g.cy + q.y - q0.y;
    }
    placeRuler();
  });
  const end = (e) => { pts.delete(e.pointerId); if (pts.size) start(); else g = null; };
  body.addEventListener('pointerup', end); body.addEventListener('pointercancel', end);
  // Griff am Ende: mit einem Finger drehen
  let rg = null;
  rot.addEventListener('pointerdown', (e) => {
    if (!R.ruler) return;
    e.preventDefault(); e.stopPropagation();
    try { rot.setPointerCapture(e.pointerId); } catch { /* egal */ }
    const r = R.ruler;
    rg = { id: e.pointerId, a: r.a, ang: Math.atan2(e.clientY - r.cy, e.clientX - r.cx) * 180 / Math.PI };
  });
  rot.addEventListener('pointermove', (e) => {
    if (!rg || e.pointerId !== rg.id) return;
    e.preventDefault();
    const r = R.ruler;
    const ang = Math.atan2(e.clientY - r.cy, e.clientX - r.cx) * 180 / Math.PI;
    r.a = snapAngle(rg.a + ang - rg.ang);
    placeRuler();
  });
  const rend = () => { rg = null; };
  rot.addEventListener('pointerup', rend); rot.addEventListener('pointercancel', rend);
  addEventListener('resize', placeRuler);
}
// Liegt der Punkt knapp außerhalb einer Längskante? Dann Abstand dieser Kante zur Mitte (mit Vorzeichen)
function rulerEdgeAt(e) {
  const r = R.ruler;
  if (!r || !['pen', 'hl', 'white'].includes(R.tool)) return null;
  const a = r.a * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
  const dx = e.clientX - r.cx, dy = e.clientY - r.cy;
  const t = dx * ux + dy * uy, d = -dx * uy + dy * ux;
  if (Math.abs(t) > rulerLen() / 2) return null;
  const hh = RULER_H / 2;
  if (Math.abs(d) < hh - 6 || Math.abs(d) > hh + 30) return null;
  return Math.sign(d) * (hh + 2 + (settings.penSize || 2) * 1.5);
}
function rulerProject(e, edge) {
  const r = R.ruler;
  if (!r) return e;
  const a = r.a * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
  const t = (e.clientX - r.cx) * ux + (e.clientY - r.cy) * uy;
  return { clientX: r.cx + t * ux - edge * uy, clientY: r.cy + t * uy + edge * ux };
}
// Fast waagerechte oder senkrechte Linien einrasten lassen
function snapLine(it, view) {
  const dx = (it.x2 - it.x1) * view.cssW, dy = (it.y2 - it.y1) * view.cssH;
  const ang = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI;
  if (ang < 6) it.y2 = it.y1; else if (ang > 84) it.x2 = it.x1;
}
function drawRetouch(ctx, s, W, H) {
  ctx.save();
  if (s.t === 'line') {
    ctx.strokeStyle = s.c; ctx.lineWidth = Math.max(1, s.w * W); ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(s.x1 * W, s.y1 * H); ctx.lineTo(s.x2 * W, s.y2 * H); ctx.stroke();
    const pad = s.w / 2;
    boxCache.set(s, [Math.min(s.x1, s.x2), Math.min(s.y1, s.y2) - pad * W / H, Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1) + pad * 2 * W / H]);
  } else if (s.t === 'staff') {
    ctx.strokeStyle = s.c; ctx.lineWidth = Math.max(1, s.w * W); ctx.lineCap = 'butt';
    const x1 = Math.min(s.x1, s.x2) * W, x2 = Math.max(s.x1, s.x2) * W;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) { const y = Math.round((s.y + s.h * i / 4) * H) + 0.5; ctx.moveTo(x1, y); ctx.lineTo(x2, y); }
    ctx.stroke();
    boxCache.set(s, [Math.min(s.x1, s.x2), s.y, Math.abs(s.x2 - s.x1), s.h]);
  } else if (s.t === 'poly') {
    const pt = s.p;
    ctx.fillStyle = s.c || '#ffffff';
    ctx.beginPath(); ctx.moveTo(pt[0] * W, pt[1] * H);
    for (let i = 2; i < pt.length; i += 2) ctx.lineTo(pt[i] * W, pt[i + 1] * H);
    ctx.closePath(); ctx.fill();
    if (R.annotate) { ctx.strokeStyle = 'rgba(120,120,120,.6)'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.stroke(); }
    let a = 1, b = 1, c = 0, d = 0;
    for (let i = 0; i < pt.length; i += 2) { a = Math.min(a, pt[i]); b = Math.min(b, pt[i + 1]); c = Math.max(c, pt[i]); d = Math.max(d, pt[i + 1]); }
    boxCache.set(s, [a, b, c - a, d - b]);
  }
  ctx.restore();
}
const annoKey = (n) => `${R.score.id}|${n}`;

async function getAnnos(n) {
  if (!R.annos.has(n)) {
    const rec = await db.get('annos', annoKey(n));
    R.annos.set(n, rec?.strokes || []);
    // Übernommene forScore-Anmerkungen liegen als Bild vor
    if (rec?.img) {
      try { R.annoImgs.set(n, { blob: rec.img, fs: rec.fs, bitmap: await createImageBitmap(rec.img) }); }
      catch (e) { console.warn('Anmerkungsbild', e); }
    }
  }
  return R.annos.get(n);
}
function saveAnnos(n) {
  const strokes = R.annos.get(n) || [];
  const img = R.annoImgs.get(n);
  if (strokes.length || img) db.put('annos', { key: annoKey(n), strokes, ...(img ? { img: img.blob, fs: img.fs } : {}) });
  else { addTomb('anno', annoKey(n)); db.del('annos', annoKey(n)); }
}
// Bild aus forScore passend auf die Seite legen. forScore speichert die Anmerkung als Bildschirmbild
// (768 Punkte breit); die Seite ist darin eingepasst und ggf. per Zuschnitt (rect/zoom) vergrößert.
function drawAnnoImage(ctx, img, W, H) {
  const bm = img.bitmap;
  if (!bm) return;
  const fs = img.fs || {};
  const k = bm.width / 768;
  const boxW = 768, boxH = bm.height / k;
  const ratio = H / W;
  let pw, ph;
  if (ratio > boxH / boxW) { ph = boxH; pw = boxH / ratio; } else { pw = boxW; ph = boxW * ratio; }
  const ox = (boxW - pw) / 2, oy = (boxH - ph) / 2;
  const z = fs.zoom || 1, rx = fs.rx || 0, ry = fs.ry || 0;
  const sc = W / pw;
  ctx.drawImage(bm, (rx - ox) * sc, (ry - oy) * sc, (bm.width / (k * z)) * sc, (bm.height / (k * z)) * sc);
}
// Musikzeichen (SMuFL-Codepunkte, dargestellt mit der Schrift Bravura)
const STAMP_GROUPS = [
  ['Dynamik', [['', 'pp'], ['', 'p'], ['', 'mp'], ['', 'mf'], ['', 'f'], ['', 'ff'], ['', 'fff'], ['', 'sfz'], ['', 'fp'], ['hairpin<', 'Crescendo (ziehen)'], ['hairpin>', 'Decrescendo (ziehen)']]],
  ['Artikulation', [['', 'Akzent'], ['', 'Staccato'], ['', 'Tenuto'], ['', 'Marcato'], ['', 'Fermate'], ['', 'Atemzeichen'], ['', 'Zäsur']]],
  ['Vorzeichen', [['', 'Kreuz'], ['', 'B'], ['', 'Auflösung'], ['', 'Doppelkreuz'], ['', 'Doppel-B']]],
  ['Noten', [['', 'Ganze'], ['', 'Halbe'], ['', 'Viertel'], ['', 'Achtel'], ['', 'Sechzehntel'], ['', 'Punkt']]],
  ['Pausen', [['', 'Ganze Pause'], ['', 'Halbe Pause'], ['', 'Viertelpause'], ['', 'Achtelpause'], ['', 'Sechzehntelpause']]],
  ['Form', [['', 'Segno'], ['', 'Coda'], ['', 'Wiederholung Anfang'], ['', 'Wiederholung Ende'], ['', 'D.C.'], ['', 'D.S.'], ['', 'Violinschlüssel'], ['', 'Bassschlüssel']]],
];
const STAMP_FONT = 'Bravura';
const DEFAULT_STAMP_SIZE = 0.05; // Schriftgröße relativ zur Seitenbreite (≈ eine Notenzeile hoch)
const boxCache = new WeakMap();   // Element -> [x, y, w, h] normiert

function paintAnnos(view, extra) {
  const strokes = R.annos.get(view.n) || [];
  const img = R.annoImgs.get(view.n);
  const sel = R.sel && R.sel.n === view.n ? R.sel.item : null;
  if (!strokes.length && !img && !extra && !view.anno.width) return;
  ensureAnnoCanvas(view);
  const ctx = view.anno.getContext('2d');
  const W = view.anno.width, H = view.anno.height;
  ctx.clearRect(0, 0, W, H);
  if (img) drawAnnoImage(ctx, img, W, H);
  for (const st of strokes) drawStroke(ctx, st, W, H);
  if (extra) drawStroke(ctx, extra, W, H);
  if (sel && strokes.includes(sel)) drawSelection(ctx, sel, W, H);
  if (R.group && R.group.n === view.n) drawGroup(ctx, W, H);
  if (R.lassoPts && R.lassoPts.n === view.n) drawLassoPath(ctx, R.lassoPts.p, W, H);
}
// 2.5: Lasso-Auswahl (Auswahl-Werkzeug: auf freier Fläche umkreisen) für Striche und Zeichen
function moveItemBy(it, o, dx, dy) {
  if (it.t === 'rect') { it.x = o.x + dx; it.y = o.y + dy; }
  else if (it.t === 'hairpin' || it.t === 'line') { it.x1 = o.x1 + dx; it.x2 = o.x2 + dx; it.y1 = o.y1 + dy; it.y2 = o.y2 + dy; }
  else if (it.t === 'staff') { it.x1 = o.x1 + dx; it.x2 = o.x2 + dx; it.y = o.y + dy; }
  else if (Array.isArray(o.p)) { it.p = o.p.map((v, i) => v + (i % 2 ? dy : dx)); }
  else { it.x = o.x + dx; it.y = o.y + dy; }
}
function itemBox(it) {
  if (Array.isArray(it.p) && it.p.length >= 2) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < it.p.length; i += 2) { x0 = Math.min(x0, it.p[i]); x1 = Math.max(x1, it.p[i]); y0 = Math.min(y0, it.p[i + 1]); y1 = Math.max(y1, it.p[i + 1]); }
    const w2 = (it.w || 0) / 2;
    return [x0 - w2, y0 - w2, x1 - x0 + 2 * w2, y1 - y0 + 2 * w2];
  }
  return boxCache.get(it) || null;
}
function groupItems() {
  const g = R.group;
  if (!g) return [];
  const list = R.annos.get(g.n) || [];
  return g.items.filter((it) => list.includes(it));
}
function groupBox() {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const it of groupItems()) {
    const b = itemBox(it); if (!b) continue;
    x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[0] + b[2]); y1 = Math.max(y1, b[1] + b[3]);
  }
  return x1 < x0 ? null : [x0, y0, x1 - x0, y1 - y0];
}
function drawGroup(ctx, W, H) {
  const b = groupBox();
  if (!b) return;
  const dpr = W / ctx.canvas.clientWidth || 1, pad = 8 * dpr;
  ctx.save();
  ctx.fillStyle = 'rgba(31,168,224,.08)';
  ctx.strokeStyle = '#1fa8e0'; ctx.lineWidth = 2 * dpr; ctx.setLineDash([6 * dpr, 4 * dpr]);
  ctx.fillRect(b[0] * W - pad, b[1] * H - pad, b[2] * W + 2 * pad, b[3] * H + 2 * pad);
  ctx.strokeRect(b[0] * W - pad, b[1] * H - pad, b[2] * W + 2 * pad, b[3] * H + 2 * pad);
  ctx.restore();
}
function drawLassoPath(ctx, p, W, H) {
  if (p.length < 4) return;
  const dpr = W / ctx.canvas.clientWidth || 1;
  ctx.save();
  ctx.strokeStyle = '#1fa8e0'; ctx.lineWidth = 2 * dpr; ctx.setLineDash([5 * dpr, 4 * dpr]);
  ctx.fillStyle = 'rgba(31,168,224,.06)';
  ctx.beginPath(); ctx.moveTo(p[0] * W, p[1] * H);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * W, p[i + 1] * H);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function inPoly(x, y, p, ratio) {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], yi = p[i + 1] * ratio, xj = p[j], yj = p[j + 1] * ratio, yy = y * ratio;
    if ((yi > yy) !== (yj > yy) && x < ((xj - xi) * (yy - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function lassoPick(view, poly) {
  const ratio = view.cssH / view.cssW;
  return (R.annos.get(view.n) || []).filter((it) => {
    if (Array.isArray(it.p) && it.p.length >= 2) {
      let n = 0, k = 0;
      for (let i = 0; i < it.p.length; i += 2) { k++; if (inPoly(it.p[i], it.p[i + 1], poly, ratio)) n++; }
      return n / k >= 0.5;
    }
    const b = itemBox(it);
    return !!b && inPoly(b[0] + b[2] / 2, b[1] + b[3] / 2, poly, ratio);
  });
}
function clearGroup() {
  const g = R.group;
  R.group = null;
  updateGroupBar();
  if (g) { const v = viewOfPage(g.n); if (v) paintAnnos(v); }
}
function updateGroupBar() {
  const bar = $('#group-bar');
  if (!bar) return;
  const items = R.annotate ? groupItems() : [];
  bar.hidden = !items.length;
  if (items.length) bar.querySelector('.gb-count').textContent = items.length === 1 ? '1 ausgewählt' : `${items.length} ausgewählt`;
}
const RECOLOR = ['pen', 'hl', 'text', 'stamp', 'hairpin'];
function groupEdit(fn) {
  const g = R.group, items = groupItems();
  if (!g || !items.length) return;
  const before = snapshot(g.n);
  fn(items, g);
  pushUndo({ n: g.n, strokes: before }); saveAnnos(g.n);
  const v = viewOfPage(g.n); if (v) paintAnnos(v);
  updateGroupBar();
}
function initGroupBar() {
  const bar = $('#group-bar');
  bar.replaceChildren(
    h('span', { class: 'gb-count' }),
    ...PEN_COLORS.map(([c, name]) => h('button', { type: 'button', class: 'tc-sw', style: `background:${c}`, 'aria-label': name, title: `Färben: ${name}`, onclick: () => groupEdit((items) => {
      for (const it of items) if (RECOLOR.includes(it.t)) it.c = c;
    }) })),
    h('button', { type: 'button', class: 'btn small', onclick: () => groupEdit((items, g) => {
      const list = R.annos.get(g.n) || [];
      const copies = items.map((it) => { const c = structuredClone(it); moveItemBy(c, it, 0.02, 0.02); return c; });
      list.push(...copies); g.items = copies;
    }) }, 'Duplizieren'),
    h('button', { type: 'button', class: 'btn small danger', onclick: () => {
      groupEdit((items, g) => { R.annos.set(g.n, (R.annos.get(g.n) || []).filter((x) => !items.includes(x))); });
      clearGroup();
    } }, 'Löschen'),
    h('button', { type: 'button', class: 'btn small primary', onclick: () => clearGroup() }, 'Fertig'));
}
function ensureAnnoCanvas(view) {
  const w = Math.round(view.cssW * view.dpr), hh = Math.round(view.cssH * view.dpr);
  if (view.anno.width !== w || view.anno.height !== hh) { view.anno.width = w; view.anno.height = hh; }
}
function drawStroke(ctx, s, W, H) {
  if (s.t === 'stamp' || s.t === 'text') return drawGlyph(ctx, s, W, H);
  if (s.t === 'link') return drawLink(ctx, s, W, H);
  if (s.t === 'rect') {
    ctx.save(); ctx.fillStyle = s.c || '#ffffff';
    ctx.fillRect(s.x * W, s.y * H, s.w * W, s.h * H);
    // Beim Bearbeiten den Rand andeuten, damit die Abdeckung auffindbar bleibt
    if (R.annotate) { ctx.strokeStyle = 'rgba(120,120,120,.6)'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeRect(s.x * W, s.y * H, s.w * W, s.h * H); }
    ctx.restore();
    boxCache.set(s, [s.x, s.y, s.w, s.h]);
    return;
  }
  if (s.t === 'hairpin') return drawHairpin(ctx, s, W, H);
  if (s.t === 'line' || s.t === 'staff' || s.t === 'poly') return drawRetouch(ctx, s, W, H);
  const p = s.p;
  if (!p || p.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = s.c;
  ctx.lineWidth = Math.max(1, s.w * W);
  if (s.t === 'hl') {
    // Weißer Marker deckt ab, die anderen Farben scheinen durch
    if (/^#f{6}$/i.test(s.c)) ctx.globalAlpha = s.o ?? 0.92; else { ctx.globalAlpha = s.o ?? 0.38; ctx.globalCompositeOperation = 'multiply'; }
    ctx.lineCap = 'butt';
  } else if (s.o != null) ctx.globalAlpha = s.o;
  ctx.beginPath();
  ctx.moveTo(p[0] * W, p[1] * H);
  if (p.length === 2) ctx.lineTo(p[0] * W + 0.1, p[1] * H + 0.1);
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2;
    ctx.quadraticCurveTo(p[i] * W, p[i + 1] * H, mx * W, my * H);
  }
  if (p.length >= 4) ctx.lineTo(p[p.length - 2] * W, p[p.length - 1] * H);
  ctx.stroke();
  ctx.restore();
}
function drawGlyph(ctx, s, W, H) {
  const px = s.s * W;
  ctx.save();
  ctx.fillStyle = s.c || '#111';
  ctx.font = s.t === 'stamp' ? `${px}px ${STAMP_FONT}` : textFontCss(s.f, px);
  ctx.textBaseline = 'alphabetic';
  const text = s.t === 'stamp' ? s.g : s.txt;
  // 2.5.1: Texte dürfen mehrere Zeilen haben (linksbündig, Zeilenabstand 1,25)
  const lines = s.t === 'text' ? String(text).split('\n') : [text];
  const ms = lines.map((l) => ctx.measureText(l || ' '));
  const lh = px * 1.25;
  const left = Math.max(...ms.map((m) => m.actualBoundingBoxLeft || 0));
  const right = Math.max(...ms.map((m) => m.actualBoundingBoxRight || m.width));
  const asc = ms[0].actualBoundingBoxAscent || px * 0.7, desc = ms[ms.length - 1].actualBoundingBoxDescent || 0;
  const bw = left + right, bh = asc + desc + (lines.length - 1) * lh;
  // (x, y) ist die Mitte des sichtbaren Zeichens bzw. Textblocks
  const ox = s.x * W - bw / 2 + left, oy = s.y * H - bh / 2 + asc;
  lines.forEach((l, i) => ctx.fillText(l, ox, oy + i * lh));
  ctx.restore();
  boxCache.set(s, [(s.x * W - bw / 2) / W, (s.y * H - bh / 2) / H, bw / W, bh / H]);
}
// Sprungmarke: blaues Schild, Antippen beim Lesen springt zur Zielseite
const linkText = (s) => `${s.label ? s.label + ' ' : ''}→ ${s.tp}`;
function drawLink(ctx, s, W, H) {
  const px = s.s * W;
  ctx.save();
  ctx.font = `600 ${px}px -apple-system, system-ui, sans-serif`;
  const tw = ctx.measureText(linkText(s)).width;
  const bw = tw + px * 1.1, bh = px * 1.6;
  const x0 = s.x * W - bw / 2, y0 = s.y * H - bh / 2;
  ctx.fillStyle = 'rgba(31, 98, 208, .9)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x0, y0, bw, bh, bh / 2); else ctx.rect(x0, y0, bw, bh);
  ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillText(linkText(s), s.x * W, s.y * H + px * 0.05);
  ctx.restore();
  boxCache.set(s, [x0 / W, y0 / H, bw / W, bh / H]);
}
// Dialog erst nach dem Loslassen öffnen: sonst hält die Seite den Finger (Pointer-Capture)
// und der nachfolgende Klick landet im Dialog (auf iOS hing die App dabei)
function afterRelease(el, e) {
  try { el.releasePointerCapture?.(e.pointerId); } catch { /* egal */ }
  return new Promise((res) => {
    let done = false;
    const fin = () => { if (done) return; done = true; window.removeEventListener('pointerup', fin, true); window.removeEventListener('pointercancel', fin, true); clearTimeout(t);
      // den Klick nach dem Loslassen abfangen, dann erst öffnen
      const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener('click', eat, true);
      setTimeout(() => { window.removeEventListener('click', eat, true); res(); }, 120);
    };
    const t = setTimeout(fin, 1500);
    window.addEventListener('pointerup', fin, true);
    window.addEventListener('pointercancel', fin, true);
  });
}
async function askLink(item) {
  const n = R.doc?.numPages || 1;
  const page = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: n, value: item.tp || 1 });
  const label = h('input', { value: item.label || '', placeholder: 'z. B. Coda, D.S., Trio, 2. Wdh.', autocomplete: 'off', maxlength: 14 });
  const posOpts = [[0, 'Oben'], [0.33, 'Mitte'], [0.66, 'Unten']];
  const cur = posOpts.reduce((a, o) => (Math.abs(o[0] - (item.ty || 0)) < Math.abs(a[0] - (item.ty || 0)) ? o : a))[0];
  const pos = h('div', { class: 'seg-row' }, posOpts.map(([v, l]) => h('label', { class: 'seg-opt' }, h('input', { type: 'radio', name: 'ty', value: v, checked: v === cur }), h('span', {}, l))));
  const r = await dialog({
    title: 'Sprungmarke',
    body: [
      h('p', { class: 'dlg-note' }, 'Beim Lesen auf das blaue Schild tippen: die App springt zur Zielseite, z. B. für D.C., D.S., Coda oder Wiederholungen. Danach bringt „Zurück“ dich wieder hierher.'),
      field(`Ziel: Seite (1 bis ${n})`, page),
      h('div', { class: 'field' }, h('span', {}, 'Stelle auf der Zielseite (bei „Breite füllen“)'), pos),
      field('Beschriftung (freiwillig)', label),
    ],
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Übernehmen', value: 'ok', primary: true }],
  });
  if (r !== 'ok') return false;
  item.tp = Math.max(1, Math.min(n, Math.round(+page.value || 1)));
  item.ty = +($('input[name=ty]:checked', pos)?.value || 0);
  item.label = label.value.trim();
  return true;
}
// Beim Lesen: Sprungmarke unter dem Finger?
function linkAt(clientX, clientY) {
  for (const w of $$('#pages .page')) {
    const v = w.view;
    if (!v) continue;
    const r = v.anno.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) continue;
    const pr = w.getBoundingClientRect();
    if (clientX < pr.left || clientX > pr.right || clientY < pr.top || clientY > pr.bottom) continue;
    const x = (clientX - r.left) / r.width, y = (clientY - r.top) / r.height;
    const tol = 0.012;
    for (const it of R.annos.get(v.n) || []) {
      if (it.t !== 'link') continue;
      const b = boxCache.get(it);
      if (b && x >= b[0] - tol && x <= b[0] + b[2] + tol && y >= b[1] - tol && y <= b[1] + b[3] + tol) return { n: v.n, item: it };
    }
  }
  return null;
}
async function jumpTo(link) {
  R.jumpBack = { qi: R.qi, page: R.page, scroll: $('#stage').scrollTop };
  let p = Math.max(1, Math.min(R.doc.numPages, link.item.tp));
  if (isTwoUp() && p % 2 === 0) p -= 1;
  R.page = p;
  await renderSpread();
  if (viewMode() === 'width') { const st = $('#stage'); st.scrollTop = Math.max(0, (link.item.ty || 0) * st.scrollHeight - 8); }
  showJumpBack();
}
function showJumpBack() {
  let b = $('#jump-back');
  if (!b) {
    b = h('button', { id: 'jump-back', class: 'btn small', type: 'button' });
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const j = R.jumpBack; R.jumpBack = null; b.hidden = true;
      if (!j || j.qi !== R.qi) return;
      R.page = j.page;
      await renderSpread();
      $('#stage').scrollTop = j.scroll || 0;
    });
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('pointerup', (e) => e.stopPropagation());
    $('#reader').append(b);
  }
  b.replaceChildren(icon('back'), h('span', {}, `Zurück zu Seite ${R.jumpBack.page}`));
  b.hidden = false;
  clearTimeout(showJumpBack.t);
  showJumpBack.t = setTimeout(() => { b.hidden = true; }, 15000);
}

function drawHairpin(ctx, s, W, H) {
  const x1 = s.x1 * W, x2 = s.x2 * W, y1 = s.y1 * H, y2 = s.y2 * H;
  const open = s.o * W; // Öffnung am weiten Ende
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const nx = -Math.sin(ang) * open / 2, ny = Math.cos(ang) * open / 2;
  const [tipX, tipY, wideX, wideY] = s.dir === '<' ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
  ctx.save();
  ctx.strokeStyle = s.c || '#111';
  ctx.lineWidth = Math.max(1, 0.0022 * W);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(wideX + nx, wideY + ny); ctx.lineTo(tipX, tipY); ctx.lineTo(wideX - nx, wideY - ny);
  ctx.stroke();
  ctx.restore();
  const xs = [x1, x2], ys = [y1 - open / 2, y1 + open / 2, y2 - open / 2, y2 + open / 2];
  const minX = Math.min(...xs), minY = Math.min(...ys);
  boxCache.set(s, [minX / W, minY / H, (Math.max(...xs) - minX) / W, (Math.max(...ys) - minY) / H]);
}
const HANDLE = 22; // Griffgröße in Bildschirmpunkten
function selectionGeom(item, W, H, dpr) {
  const b = boxCache.get(item) || [0, 0, 0, 0];
  const pad = 6 * dpr;
  const x = b[0] * W - pad, y = b[1] * H - pad, w = b[2] * W + pad * 2, hh = b[3] * H + pad * 2;
  const hs = HANDLE * dpr;
  return { x, y, w, h: hh, resize: [x + w - hs / 2, y + hh - hs / 2, hs], del: [x + w - hs / 2, y - hs / 2, hs] };
}
function drawSelection(ctx, item, W, H) {
  const dpr = W / ctx.canvas.clientWidth || 1;
  const g = selectionGeom(item, W, H, dpr);
  ctx.save();
  ctx.strokeStyle = '#e8a33d'; ctx.lineWidth = 2 * dpr; ctx.setLineDash([6 * dpr, 4 * dpr]);
  ctx.strokeRect(g.x, g.y, g.w, g.h);
  ctx.setLineDash([]);
  // Griff zum Vergrößern (unten rechts)
  ctx.fillStyle = '#e8a33d';
  ctx.fillRect(g.resize[0], g.resize[1], g.resize[2], g.resize[2]);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * dpr;
  ctx.beginPath();
  ctx.moveTo(g.resize[0] + g.resize[2] * 0.3, g.resize[1] + g.resize[2] * 0.7); ctx.lineTo(g.resize[0] + g.resize[2] * 0.7, g.resize[1] + g.resize[2] * 0.3);
  ctx.stroke();
  // Löschen (oben rechts)
  ctx.fillStyle = '#c0392b';
  ctx.beginPath(); ctx.arc(g.del[0] + g.del[2] / 2, g.del[1] + g.del[2] / 2, g.del[2] / 2, 0, Math.PI * 2); ctx.fill();
  const c = g.del[2] / 2, cx = g.del[0] + c, cy = g.del[1] + c;
  ctx.beginPath(); ctx.moveTo(cx - c * 0.4, cy - c * 0.4); ctx.lineTo(cx + c * 0.4, cy + c * 0.4); ctx.moveTo(cx + c * 0.4, cy - c * 0.4); ctx.lineTo(cx - c * 0.4, cy + c * 0.4); ctx.stroke();
  ctx.restore();
}
async function drawAnnos(view) {
  await getAnnos(view.n);
  paintAnnos(view);
}

function setAnnotate(on) {
  if (on && settings.locked) { lockHint(); return; }
  R.annotate = on;
  if (!on && R.group) clearGroup();
  zoomApply();
  $('#anno-bar').hidden = !on;
  $('#reader-top').hidden = on;
  $('#reader-bottom').hidden = on; // beim Anmerken ganze Seite frei, blättern über ‹ › in der Leiste
  $('#stage').classList.toggle('drawing', on);
  $('#r-annotate').classList.toggle('active', on);
  if (!on) selectItem(null);
  for (const w of $$('#pages .page')) if (w.view) paintAnnos(w.view);
  if (on) { R.annoStart = R.undo.length; R.redo.length = 0; closePanel(); showChrome(true, false); updateToolUI(); updateReaderInfo(); placeAnnoBar(); }
  else { $('#stamp-bar').hidden = true; $('#retouch-bar').hidden = true; $('#color-bar').hidden = true; $('#preset-bar').hidden = true; closePenPop(); $('#text-bar').hidden = true; $('#a-text-in').blur(); placeRuler(); if (!$('#reader').hidden) showChrome(true); }
}
function updateToolUI() {
  for (const b of $$('#anno-bar .tool[data-tool]')) {
    const colorTool = b.dataset.tool === 'pen' && b.dataset.color;
    b.classList.toggle('active', b.dataset.tool === R.tool && (!colorTool || b.dataset.color === R.color));
  }
  const hlB = $('#anno-bar .tool[data-tool="hl"]');
  if (hlB) hlB.style.color = R.hlColor;
  const penB = $('#anno-bar .tool[data-tool="pen"]');
  if (penB) penB.style.color = isDark(R.color) ? '' : R.color;
  if (R.annotate) renderPresetsInline();
  const showColors = false; // Farbwahl jetzt über die Palette in der Werkzeugzeile
  const curDot = $('#a-color .cur');
  if (curDot) curDot.style.background = R.tool === 'hl' ? R.hlColor : R.color;
  $('#color-bar').hidden = !showColors;
  if (showColors) buildColorBar();
  for (const b of $$('#anno-bar .tool[data-size]')) b.classList.toggle('active', +b.dataset.size === settings.penSize);
  $('#stamp-bar').hidden = !(R.annotate && R.tool === 'stamp');
  const retouch = RETOUCH_TOOLS.includes(R.tool);
  $('#retouch-bar').hidden = !(R.annotate && retouch);
  $('#a-retouch').classList.toggle('active', retouch);
  $('#a-ruler').classList.toggle('active', !!R.ruler);
  $('#a-presets').classList.toggle('active', !!settings.showPresets);
  $('#preset-bar').hidden = !(R.annotate && settings.showPresets);
  const tb = $('#text-bar'), showText = R.annotate && R.tool === 'text' && !R.presetText;
  if (!showText) endTextEdit();
  if (tb.hidden === showText) { tb.hidden = !showText; placeTextBar(); }
  if (!$('#preset-bar').hidden) buildPresetBar();
  placeRuler();
  for (const b of $$('#retouch-bar .tool')) b.classList.toggle('active', b.dataset.rt === R.tool);
  for (const b of $$('#stamp-bar .stamp')) b.classList.toggle('active', b.dataset.g === R.stamp);
}
function buildStampBar() {
  const bar = $('#stamp-bar');
  bar.replaceChildren(...STAMP_GROUPS.flatMap(([label, items], gi) => [
    gi ? h('span', { class: 'sep' }) : null,
    h('span', { class: 'stamp-label' }, label),
    ...items.map(([g, name]) => h('button', {
      class: `stamp${g.startsWith('hairpin') ? ' hp' : ''}`, 'data-g': g, title: name, 'aria-label': name,
      onclick: () => { R.stamp = g; R.presetText = null; updateToolUI(); },
    }, g === 'hairpin<' ? h('span', { class: 'hp-icon' }, '<') : g === 'hairpin>' ? h('span', { class: 'hp-icon' }, '>') : g)),
  ]).filter(Boolean));
}

function pagePoint(view, e) {
  const r = view.anno.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
}
function hitItem(view, x, y) {
  const list = R.annos.get(view.n) || [];
  const tol = 0.006;
  for (let i = list.length - 1; i >= 0; i--) {
    const it = list[i];
    if (!['stamp', 'text', 'rect', 'hairpin', 'line', 'staff', 'poly', 'link'].includes(it.t)) continue;
    const b = boxCache.get(it);
    if (b && x >= b[0] - tol && x <= b[0] + b[2] + tol && y >= b[1] - tol && y <= b[1] + b[3] + tol) return it;
  }
  return null;
}
function eraseAt(view, x, y) {
  const strokes = R.annos.get(view.n) || [];
  const tol = 0.012;
  const hit = hitItem(view, x, y);
  const keep = strokes.filter((s) => {
    if (s === hit) return false;
    if (!s.p) return true;
    for (let i = 0; i < s.p.length; i += 2) {
      const dx = s.p[i] - x, dy = (s.p[i + 1] - y) * (view.cssH / view.cssW);
      if (dx * dx + dy * dy < (tol + s.w / 2) ** 2) return false;
    }
    return true;
  });
  if (keep.length !== strokes.length) {
    R.annos.set(view.n, keep);
    drawAnnos(view);
    return true;
  }
  return false;
}
function viewOfPage(n) { return $$('#pages .page').map((w) => w.view).find((v) => v.n === n); }
function selectItem(sel) {
  if (R.group) clearGroup();
  const old = R.sel;
  R.sel = sel;
  if (old) { const v = viewOfPage(old.n); if (v) paintAnnos(v); }
  if (sel) { const v = viewOfPage(sel.n); if (v) paintAnnos(v); }
  $('#a-delete').hidden = !sel;
  if (R.editText && R.editText.item !== sel?.item) endTextEdit();
  if (sel?.item?.t === 'text') syncTextStyle(sel.item);
}
function deleteSelected() {
  if (!R.sel) return;
  const { n, item } = R.sel;
  const list = R.annos.get(n) || [];
  pushUndo({ n, strokes: structuredClone(list) });
  R.annos.set(n, list.filter((x) => x !== item));
  saveAnnos(n);
  selectItem(null);
}
const snapshot = (n) => structuredClone(R.annos.get(n) || []);

let drawing = null;
async function onDrawDown(e) {
  if (!R.annotate) return;
  const wrap = e.target.closest?.('.page');
  if (!wrap?.view) return;
  if (e.pointerType === 'pen') R.sawPen = true;
  // Sobald der Pencil benutzt wurde, zeichnen Finger nicht mehr (Handballen-Schutz)
  if (R.sawPen && e.pointerType === 'touch') return;
  e.preventDefault();
  const view = wrap.view;
  rulerEdge = rulerEdgeAt(e);
  const [x, y] = pagePoint(view, rulerEdge != null ? rulerProject(e, rulerEdge) : e);
  try { wrap.setPointerCapture(e.pointerId); } catch { /* egal */ }
  ensureAnnoCanvas(view);
  const W = view.anno.width, H = view.anno.height, dpr = view.dpr;

  // Ausgewähltes Element: Griffe zum Löschen / Vergrößern
  if (R.sel && R.sel.n === view.n) {
    const g = selectionGeom(R.sel.item, W, H, dpr);
    const px = x * W, py = y * H;
    const inBox = ([bx, by, bs]) => px >= bx - 6 && px <= bx + bs + 6 && py >= by - 6 && py <= by + bs + 6;
    if (inBox(g.del)) { deleteSelected(); return; }
    if (inBox(g.resize)) {
      drawing = { view, mode: 'resize', item: R.sel.item, start: [x, y], orig: structuredClone(R.sel.item), origBox: boxCache.get(R.sel.item)?.slice(), before: snapshot(view.n), id: e.pointerId };
      return;
    }
  }
  // 2.5: Lasso-Auswahl verschieben
  if (R.tool === 'select' && R.group && R.group.n === view.n) {
    const b = groupBox(), padX = 12 / view.cssW, padY = 12 / view.cssH;
    if (b && x >= b[0] - padX && x <= b[0] + b[2] + padX && y >= b[1] - padY && y <= b[1] + b[3] + padY) {
      const items = groupItems();
      drawing = { view, mode: 'gmove', items, origs: items.map((it) => structuredClone(it)), start: [x, y], before: snapshot(view.n), id: e.pointerId };
      return;
    }
  }
  // Vorhandenes Zeichen antippen = auswählen und verschieben (bei Zeichen-Werkzeugen)
  if (R.tool === 'select' || ITEM_FOR_TOOL[R.tool]) {
    const hit = hitItem(view, x, y);
    if (hit && (R.tool === 'select' || ITEM_FOR_TOOL[R.tool].includes(hit.t))) {
      if (hit.t === 'link' && R.sel?.item === hit) {
        // zweites Antippen: Ziel ändern
        const before = snapshot(view.n);
        await afterRelease(wrap, e);
        if (await askLink(hit)) { pushUndo({ n: view.n, strokes: before }); saveAnnos(view.n); paintAnnos(view); }
        return;
      }
      const again = hit.t === 'text' && R.sel?.item === hit;
      if (hit.t === 'text' && !again && !settings.textEditHint) { settings.textEditHint = 1; saveSettings(); toast('Ausgewählten Text noch einmal antippen, um ihn zu ändern'); }
      selectItem({ n: view.n, item: hit });
      drawing = { view, mode: 'move', item: hit, start: [x, y], orig: structuredClone(hit), before: snapshot(view.n), id: e.pointerId, again, sx: e.clientX, sy: e.clientY };
      return;
    }
    if (R.sel) selectItem(null);
  }
  const before = snapshot(view.n);
  if (R.tool === 'select') {
    if (R.group) clearGroup();
    R.lassoPts = { n: view.n, p: [x, y] };
    drawing = { view, mode: 'lasso', id: e.pointerId };
    return;
  }
  if (R.tool === 'eraser') {
    drawing = { view, erase: true, before, changed: eraseAt(view, x, y), id: e.pointerId };
    return;
  }
  if (R.tool === 'rect') {
    const item = { t: 'rect', x, y, w: 0, h: 0, c: '#ffffff' };
    drawing = { view, mode: 'create-rect', item, start: [x, y], before, id: e.pointerId };
    return;
  }
  if (R.tool === 'line') {
    const item = { t: 'line', x1: x, y1: y, x2: x, y2: y, w: SIZES.pen[settings.penSize - 1], c: inkColor() };
    drawing = { view, mode: 'create-line', item, before, id: e.pointerId };
    return;
  }
  if (R.tool === 'staff') {
    const item = { t: 'staff', x1: x, x2: x, y, h: settings.staffH || 0.024, w: SIZES.staff[settings.penSize - 1], c: inkColor() };
    drawing = { view, mode: 'create-staff', item, start: [x, y], before, id: e.pointerId };
    return;
  }
  if (R.tool === 'lasso') {
    const item = { t: 'poly', p: [x, y], c: '#ffffff' };
    drawing = { view, mode: 'create-poly', item, before, id: e.pointerId };
    return;
  }
  if (R.tool === 'white') {
    const stroke = { t: 'pen', c: '#ffffff', w: SIZES.white[settings.penSize - 1], p: [x, y] };
    drawing = { view, stroke, before, id: e.pointerId };
    return;
  }
  if (R.tool === 'stamp' && R.stamp?.startsWith('hairpin')) {
    const item = { t: 'hairpin', dir: R.stamp.slice(-1), x1: x, y1: y, x2: x, y2: y, o: 0.022, c: '#111' };
    drawing = { view, mode: 'create-hairpin', item, before, id: e.pointerId };
    return;
  }
  if (R.tool === 'stamp') {
    if (!R.stamp) { toast('Erst oben ein Zeichen wählen'); return; }
    const item = { t: 'stamp', g: R.stamp, x, y, s: settings.stampSize || DEFAULT_STAMP_SIZE, c: '#111' };
    addItem(view, item, before);
    drawing = { view, mode: 'move', item, start: [x, y], orig: structuredClone(item), before: null, id: e.pointerId };
    return;
  }
  if (R.tool === 'link') {
    drawing = null;
    const item = { t: 'link', x, y, s: 0.024, tp: Math.min(R.doc.numPages, view.n + 1), ty: 0, label: '' };
    await afterRelease(wrap, e);
    if (!await askLink(item)) return;
    addItem(view, item, before);
    return;
  }
  if (R.tool === 'text') {
    drawing = null;
    const inp = $('#a-text-in');
    const txt = R.presetText || cleanText(inp.value);
    if (!txt) { inp.focus(); return; }
    if (!R.presetText) { inp.value = ''; inp.style.height = ''; inp.blur(); }
    const item = { t: 'text', txt, x, y, ...textStyle() };
    addItem(view, item, before);
    return;
  }
  const t = R.tool;
  const stroke = { t, c: t === 'hl' ? R.hlColor : R.color, w: strokeWidth(t), p: [x, y] };
  if (strokeOpacity(t) !== DEF_OPACITY[t]) stroke.o = strokeOpacity(t);
  drawing = { view, stroke, before, id: e.pointerId };
}
function addItem(view, item, before) {
  const list = R.annos.get(view.n) || [];
  list.push(item);
  R.annos.set(view.n, list);
  pushUndo({ n: view.n, strokes: before });
  saveAnnos(view.n);
  // Linien, Notensysteme und Lasso nicht automatisch auswählen: man zeichnet meist mehrere hintereinander
  if (!['line', 'staff', 'poly'].includes(item.t)) { R.sel = { n: view.n, item }; $('#a-delete').hidden = false; }
  paintAnnos(view);
}
async function askText() {
  const input = h('input', { placeholder: 'z. B. Trio, D.S. al Fine, 2. Stimme', autocomplete: 'off' });
  const r = await dialog({
    title: 'Text einfügen', body: field('Text', input),
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Einfügen', value: 'ok', primary: true }],
    onOpen: () => input.focus(),
  });
  return r === 'ok' ? input.value.trim() : '';
}
function onDrawMove(e) {
  if (!drawing || e.pointerId !== drawing.id) return;
  e.preventDefault();
  const { view } = drawing;
  const [x, y] = pagePoint(view, e);
  const d = drawing;
  if (d.mode === 'lasso') {
    const p = R.lassoPts.p;
    if (Math.hypot((x - p[p.length - 2]) * view.cssW, (y - p[p.length - 1]) * view.cssH) > 3) { p.push(x, y); paintAnnos(view); }
    return;
  }
  if (d.mode === 'gmove') {
    const dx = x - d.start[0], dy = y - d.start[1];
    d.items.forEach((it, i) => moveItemBy(it, d.origs[i], dx, dy));
    d.changed = true;
    paintAnnos(view);
    return;
  }
  if (d.mode === 'move') {
    if (d.again && !d.changed && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 8) return; // Antippen, nicht Ziehen
    const dx = x - d.start[0], dy = y - d.start[1];
    const it = d.item, o = d.orig;
    if (it.t === 'rect') { it.x = o.x + dx; it.y = o.y + dy; }
    else if (it.t === 'hairpin' || it.t === 'line') { it.x1 = o.x1 + dx; it.x2 = o.x2 + dx; it.y1 = o.y1 + dy; it.y2 = o.y2 + dy; }
    else if (it.t === 'staff') { it.x1 = o.x1 + dx; it.x2 = o.x2 + dx; it.y = o.y + dy; }
    else if (it.t === 'poly') { it.p = o.p.map((v, i) => v + (i % 2 ? dy : dx)); }
    else { it.x = o.x + dx; it.y = o.y + dy; }
    d.changed = true;
    paintAnnos(view);
    return;
  }
  if (d.mode === 'resize') {
    const it = d.item, o = d.orig;
    if (it.t === 'rect') { it.w = Math.max(0.005, o.w + x - d.start[0]); it.h = Math.max(0.005, o.h + y - d.start[1]); }
    else if (it.t === 'hairpin') { it.x2 = o.x2 + x - d.start[0]; it.y2 = o.y2 + y - d.start[1]; }
    else if (it.t === 'line') {
      // Griff liegt unten rechts; das Ende, das weiter rechts liegt, wird bewegt
      const k = o.x2 >= o.x1 ? 2 : 1;
      it['x' + k] = o['x' + k] + x - d.start[0]; it['y' + k] = o['y' + k] + y - d.start[1];
      if (k === 2) snapLine(it, view); else { const t = { x1: it.x2, y1: it.y2, x2: it.x1, y2: it.y1 }; snapLine(t, view); it.x1 = t.x2; it.y1 = t.y2; }
    } else if (it.t === 'staff') {
      const right = o.x2 >= o.x1 ? 'x2' : 'x1';
      it[right] = o[right] + x - d.start[0];
      it.h = Math.max(0.006, o.h + y - d.start[1]);
    } else if (it.t === 'poly') {
      const b = d.origBox;
      if (b && b[2] > 0.001 && b[3] > 0.001) {
        const sx = Math.max(0.1, (b[2] + x - d.start[0]) / b[2]), sy = Math.max(0.1, (b[3] + y - d.start[1]) / b[3]);
        it.p = o.p.map((v, i) => (i % 2 ? b[1] + (v - b[1]) * sy : b[0] + (v - b[0]) * sx));
      }
    } else {
      const ar = view.cssH / view.cssW;
      const d0 = Math.hypot(d.start[0] - o.x, (d.start[1] - o.y) * ar);
      const d1 = Math.hypot(x - o.x, (y - o.y) * ar);
      if (d0 > 0.001) it.s = Math.min(0.3, Math.max(0.008, o.s * (d1 / d0)));
    }
    d.changed = true;
    paintAnnos(view);
    return;
  }
  if (d.mode === 'create-rect') {
    const [sx, sy] = d.start;
    Object.assign(d.item, { x: Math.min(sx, x), y: Math.min(sy, y), w: Math.abs(x - sx), h: Math.abs(y - sy) });
    paintAnnos(view, d.item);
    return;
  }
  if (d.mode === 'create-hairpin') {
    d.item.x2 = x; d.item.y2 = d.item.y1 + (y - d.item.y1) * 0.15; // fast waagerecht
    paintAnnos(view, d.item);
    return;
  }
  if (d.mode === 'create-line') {
    d.item.x2 = x; d.item.y2 = y; snapLine(d.item, view);
    paintAnnos(view, d.item);
    return;
  }
  if (d.mode === 'create-staff') {
    d.item.x2 = x;
    const dy = y - d.start[1];
    if (Math.abs(dy) > 0.008) { d.item.h = Math.abs(dy); d.item.y = Math.min(y, d.start[1]); d.sized = true; }
    else if (d.sized) { d.item.h = settings.staffH || 0.024; d.item.y = d.start[1]; d.sized = false; }
    paintAnnos(view, d.item);
    return;
  }
  if (d.mode === 'create-poly') {
    const pt = d.item.p;
    const lx = pt[pt.length - 2], ly = pt[pt.length - 1];
    if (Math.abs(x - lx) + Math.abs(y - ly) > 0.003) pt.push(x, y);
    paintAnnos(view, d.item);
    return;
  }
  // Zwischenpunkte (coalesced events). WebKit liefert sie teils in einem verschobenen Koordinatensystem,
  // dann springt jeder zweite Punkt und der Strich wird zum Kamm (1.35.5). Deshalb an das echte Ereignis angleichen
  // und bei großen Sprüngen ganz verwerfen.
  let events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  if (!events.length) events = [e];
  else {
    const last = events[events.length - 1];
    const ox = e.clientX - last.clientX, oy = e.clientY - last.clientY;
    if (Math.abs(ox) > 40 || Math.abs(oy) > 40) events = [e];
    else if (ox || oy) events = events.map((ev) => ({ clientX: ev.clientX + ox, clientY: ev.clientY + oy }));
  }
  // Am Lineal ist der Strich immer eine gerade Strecke: nur Anfang und aktueller Punkt, nichts kann springen (Finger-Kamm 1.35.6)
  if (rulerEdge != null && d.stroke && !d.erase) {
    const [px, py] = pagePoint(view, rulerProject(e, rulerEdge));
    const p = d.stroke.p;
    p.length = 2; p.push(px, py);
    paintAnnos(view, d.stroke);
    return;
  }
  for (const ev of events) {
    const [px, py] = pagePoint(view, rulerEdge != null && d.stroke ? rulerProject(ev, rulerEdge) : ev);
    if (d.erase) { if (eraseAt(view, px, py)) d.changed = true; continue; }
    const p = d.stroke.p;
    const lx = p[p.length - 2], ly = p[p.length - 1];
    if (Math.abs(px - lx) + Math.abs(py - ly) < 0.0015) continue;
    p.push(px, py);
  }
  if (!d.erase) paintAnnos(view, d.stroke);
}
function onDrawUp(e) {
  if (!drawing || e.pointerId !== drawing.id) return;
  const d = drawing;
  drawing = null;
  if (d.mode === 'lasso') {
    const poly = R.lassoPts?.p || [];
    R.lassoPts = null;
    const items = poly.length >= 6 ? lassoPick(d.view, poly) : [];
    if (items.length) { R.group = { n: d.view.n, items }; if (!settings.groupHint) { settings.groupHint = 1; saveSettings(); toast('Auswahl mit dem Finger verschieben, unten färben oder löschen'); } }
    else if (poly.length >= 6) toast('Im Lasso liegen keine Anmerkungen');
    else if (!settings.lassoHint) { settings.lassoHint = 1; saveSettings(); toast('Zum Auswählen mehrerer Striche einen Kreis um sie ziehen'); }
    paintAnnos(d.view); updateGroupBar();
    return;
  }
  if (d.mode === 'gmove') {
    if (d.changed) { pushUndo({ n: d.view.n, strokes: d.before }); saveAnnos(d.view.n); }
    paintAnnos(d.view);
    return;
  }
  if (d.mode === 'move' || d.mode === 'resize') {
    if (d.item.t === 'stamp' && d.mode === 'resize') { settings.stampSize = d.item.s; saveSettings(); }
    if (d.changed) { if (d.before) pushUndo({ n: d.view.n, strokes: d.before }); saveAnnos(d.view.n); }
    paintAnnos(d.view);
    if (d.mode === 'move' && d.again && !d.changed && e.type === 'pointerup') startTextEdit(d.view.n, d.item);
    return;
  }
  if (d.mode === 'create-rect') {
    if (d.item.w < 0.01 || d.item.h < 0.005) { paintAnnos(d.view); toast('Zum Abdecken ein Rechteck über die Stelle ziehen'); return; }
    addItem(d.view, d.item, d.before);
    return;
  }
  if (d.mode === 'create-hairpin') {
    if (Math.abs(d.item.x2 - d.item.x1) < 0.02) { paintAnnos(d.view); toast('Gabel waagerecht ziehen'); return; }
    addItem(d.view, d.item, d.before);
    return;
  }
  if (d.mode === 'create-line') {
    if (Math.hypot(d.item.x2 - d.item.x1, d.item.y2 - d.item.y1) < 0.008) { paintAnnos(d.view); toast('Linie mit dem Stift aufziehen'); return; }
    addItem(d.view, d.item, d.before);
    return;
  }
  if (d.mode === 'create-staff') {
    const it = d.item;
    if (Math.abs(it.x2 - it.x1) < 0.02) {
      // Nur angetippt: ein System über die übliche Breite setzen, mittig auf die getippte Stelle
      it.x1 = 0.08; it.x2 = 0.92; it.y = Math.max(0, d.start[1] - it.h / 2);
      toast('Notensystem gesetzt. Zum Anpassen antippen und am orangen Griff ziehen.', 3500);
    }
    if (it.x2 < it.x1) [it.x1, it.x2] = [it.x2, it.x1];
    if (d.sized) { settings.staffH = it.h; saveSettings(); }
    addItem(d.view, it, d.before);
    return;
  }
  if (d.mode === 'create-poly') {
    const b = d.item.p;
    if (b.length < 8) { paintAnnos(d.view); toast('Mit dem Lasso eine Fläche umfahren'); return; }
    addItem(d.view, d.item, d.before);
    return;
  }
  if (d.erase) {
    if (d.changed) { pushUndo({ n: d.view.n, strokes: d.before }); saveAnnos(d.view.n); }
    return;
  }
  const list = R.annos.get(d.view.n) || [];
  list.push(d.stroke);
  R.annos.set(d.view.n, list);
  pushUndo({ n: d.view.n, strokes: d.before });
  saveAnnos(d.view.n);
  drawAnnos(d.view);
}
async function redrawVisible(n) {
  for (const wrap of $$('#pages .page')) if (wrap.view.n === n) await drawAnnos(wrap.view);
  // Zwischengespeicherte Ansichten derselben Seite auch aktualisieren
  for (const v of R.cache.values()) v.promise.then((view) => { if (view.n === n && !view.wrap.isConnected) drawAnnos(view); }).catch(() => {});
}
async function undoAnno() {
  const u = R.undo.pop();
  if (!u) { toast('Nichts rückgängig zu machen'); return; }
  selectItem(null);
  R.redo.push({ n: u.n, strokes: (R.annos.get(u.n) || []).slice(), img: R.annoImgs.get(u.n) || null });
  R.annos.set(u.n, u.strokes);
  if ('img' in u) { if (u.img) R.annoImgs.set(u.n, u.img); else R.annoImgs.delete(u.n); }
  saveAnnos(u.n);
  redrawVisible(u.n);
}
async function clearPageAnnos() {
  const visible = $$('#pages .page').map((w) => w.view.n);
  let any = false;
  for (const n of visible) {
    const s = R.annos.get(n) || [];
    const img = R.annoImgs.get(n) || null;
    if (s.length || img) { selectItem(null); pushUndo({ n, strokes: s.slice(), img }); R.annos.set(n, []); R.annoImgs.delete(n); saveAnnos(n); redrawVisible(n); any = true; }
  }
  toast(any ? 'Anmerkungen entfernt (Rückgängig möglich)' : 'Keine Anmerkungen auf dieser Seite');
}

/* ---------- Auftrittsmodus: nur noch Umblättern ---------- */
function applyLock() {
  const on = !!settings.locked;
  $('#reader').classList.toggle('locked', on);
  const b = $('#r-lock');
  b.replaceChildren(icon(on ? 'lock' : 'unlock'));
  b.classList.toggle('active', on);
  b.setAttribute('aria-label', on ? 'Auftrittsmodus beenden (gedrückt halten)' : 'Auftrittsmodus');
  b.title = on ? 'Auftrittsmodus: zum Beenden gedrückt halten' : 'Auftrittsmodus: alles sperren außer Umblättern';
}
function lockHint() { toast('Auftrittsmodus: zum Entsperren das Schloss gedrückt halten'); }
function setLocked(on) {
  if (on && R.annotate) setAnnotate(false);
  settings.locked = on; saveSettings();
  applyLock();
  if (on && practice?.isOpen?.()) practice.close();
  toast(on ? 'Auftrittsmodus an: nur noch Umblättern' : 'Auftrittsmodus aus');
}
function initLockButton() {
  const b = $('#r-lock');
  let timer = null, fired = false;
  b.addEventListener('pointerdown', () => {
    fired = false;
    if (!settings.locked) return;
    timer = setTimeout(() => { fired = true; setLocked(false); }, 700);
  });
  const cancel = () => { clearTimeout(timer); timer = null; };
  b.addEventListener('pointerup', cancel); b.addEventListener('pointerleave', cancel); b.addEventListener('pointercancel', cancel);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  b.addEventListener('click', () => {
    if (fired) return;
    if (settings.locked) lockHint(); else setLocked(true);
  });
  applyLock();
}

/* ---------- Gesten und Tasten im Lesemodus ---------- */
let gesture = null;
function onStageDown(e) {
  if (R.annotate) { onDrawDown(e); if (drawing) return; }
  if (!e.isPrimary) { gesture = null; return; }
  gesture = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId };
  // 1.38: lange in die Bildmitte drücken öffnet die Anmerken-Leiste (wie forScore)
  clearTimeout(longPress.timer);
  if (!R.annotate && !settings.locked && R.doc) {
    const st = $('#stage').getBoundingClientRect(), rx = (e.clientX - st.left) / st.width;
    if (rx >= 0.3 && rx <= 0.7) {
      const g = gesture;
      longPress.timer = setTimeout(() => {
        if (gesture !== g || R.annotate || $('#reader').hidden) return;
        gesture = null; longPress.fired = Date.now();
        try { navigator.vibrate?.(15); } catch { /* egal */ }
        setAnnotate(true);
      }, LONG_PRESS_MS);
    }
  }
}
const LONG_PRESS_MS = 550;
const longPress = { timer: 0, fired: 0 };
function longPressMove(e) {
  if (gesture && e.pointerId === gesture.id && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 10) clearTimeout(longPress.timer);
}
function onStageUp(e) {
  clearTimeout(longPress.timer);
  if (R.annotate && drawing) { onDrawUp(e); return; }
  if (!gesture || e.pointerId !== gesture.id) return;
  const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y, dt = Date.now() - gesture.t;
  gesture = null;
  if (viewMode() !== 'width' || Math.abs(dx) > Math.abs(dy) * 1.5) {
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 800) {
      if (dx < 0) goNext(); else goPrev();
      return;
    }
  }
  if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && dt < 600) {
    if (R.annotate) return; // im Anmerke-Modus kein Umblättern per Tippen
    const link = !R.half && linkAt(e.clientX, e.clientY);
    if (link) { jumpTo(link); return; }
    const st = $('#stage').getBoundingClientRect();
    const rx = (e.clientX - st.left) / st.width;
    if (rx < 0.3) goPrev();
    else if (rx > 0.7) goNext();
    else { enterFullscreen(); showChrome(!chromeVisible()); }
  }
}

document.addEventListener('keydown', (e) => {
  if ($('#reader').hidden || $('#dlg').open || $('#sl-edit')) return;
  if (e.target.matches?.('input:not([type=range]), textarea, select')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (R.annotate && R.sel && (k === 'Backspace' || k === 'Delete')) { e.preventDefault(); deleteSelected(); return; }
  if (k === ' ' && e.shiftKey) { e.preventDefault(); goPrev(); return; }
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) { e.preventDefault(); goNext(); }
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); goPrev(); }
  else if (k === 'Home') { e.preventDefault(); R.page = 1; renderSpread(); }
  else if (k === 'End') { e.preventDefault(); R.page = R.doc.numPages; renderSpread(); }
  else if (k === 'Escape' && settings.locked) lockHint();
  else if (k === 'Escape') { if (R.annotate && R.sel) selectItem(null); else if (R.annotate) setAnnotate(false); else closeReader(); }
});

let resizeTimer;
window.addEventListener('resize', () => {
  if ($('#reader').hidden) return;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    for (const v of R.cache.values()) v.promise.then(freeView).catch(() => {});
    R.cache.clear();
    if (isTwoUp() && R.page % 2 === 0) R.page -= 1;
    renderSpread();
  }, 180);
});

/* ---------- Einstellungen und Sicherung ---------- */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}
/* Fertige Dateien ausliefern. Auf iPad/iPhone über das Teilen-Menü („In Dateien sichern“).
   Teilen verlangt einen frischen Fingertipp, nach langem Erstellen ist der alte verbraucht –
   deshalb zeigt ein Dialog einen eigenen Knopf. Auf dem Mac/PC ganz normal herunterladen. */
/* Native App (iPad/iPhone): Dateien stückweise an die App geben, die sie über das iOS-Teilenblatt
   („In Dateien sichern“) anbietet. WKWebView kann weder navigator.share noch Downloads.
   Vertrag mit der App (Nachricht an messageHandlers.notenreader, Antwort per window.__nativeFiles.resolve(id, {ok, value, error})):
   fileBegin {name, mime} → {token} · fileChunk {token, text} oder {token, b64} (anhängen) ·
   fileFinish {token} → {} · fileShare {tokens, title} → {completed} · fileAbort {token} */
const nfBridge = window.webkit?.messageHandlers?.notenreader || null;
let nfSeq = 0;
const nfPending = new Map();
window.__nativeFiles = {
  resolve(id, res) {
    const p = nfPending.get(id);
    if (!p) return;
    nfPending.delete(id);
    if (res && res.ok) p.resolve(res.value); else p.reject(new Error(res?.error || 'App: Fehler beim Speichern'));
  },
};
function nfCall(cmd, args = {}) {
  return new Promise((resolve, reject) => {
    const id = 'f' + (++nfSeq);
    nfPending.set(id, { resolve, reject });
    try { nfBridge.postMessage({ id, cmd, args, reply: '__nativeFiles' }); } catch (e) { nfPending.delete(id); reject(e); }
  });
}
let nativeFilesOk = null;
async function nativeFiles() {
  if (!nfBridge) return false;
  if (nativeFilesOk === null) {
    nativeFilesOk = await Promise.race([nfCall('fileCaps').then((r) => !!r?.share).catch(() => false), new Promise((r) => setTimeout(() => r(false), 1500))]);
  }
  return nativeFilesOk;
}
// Schreibt Text oder Blobs häppchenweise in eine Datei der App (wenig Speicher im WebView)
async function nativeSink(name, mime) {
  const { token } = await nfCall('fileBegin', { name, mime });
  let buf = '';
  const flush = async () => { if (buf) { const text = buf; buf = ''; await nfCall('fileChunk', { token, text }); } };
  return {
    token,
    async text(str) {
      // nie mehr als ~2 MB pro Nachricht, sonst kopiert WebKit riesige Strings
      for (let o = 0; o < str.length; o += 1_000_000) { buf += str.slice(o, o + 1_000_000); if (buf.length >= 1_000_000) await flush(); }
    },
    async blob(b) {
      await flush();
      const CH = 3 * 1024 * 1024; // Vielfaches von 3, damit Base64 ohne Füllzeichen in der Mitte bleibt
      for (let o = 0; o < b.size; o += CH) await nfCall('fileChunk', { token, b64: await blobToBase64(b.slice(o, o + CH)) });
    },
    async b64of(b) { // PDF als Base64-Text mitten in JSON
      await flush();
      const CH = 3 * 1024 * 1024;
      for (let o = 0; o < b.size; o += CH) await nfCall('fileChunk', { token, text: await blobToBase64(b.slice(o, o + CH)) });
    },
    async finish() { await flush(); await nfCall('fileFinish', { token }); return token; },
    abort() { nfCall('fileAbort', { token }).catch(() => {}); },
  };
}
async function nativeShare(tokens, title) {
  const r = await nfCall('fileShare', { tokens, title });
  return !!r?.completed;
}
async function deliverFiles(files, title, hint) {
  const mb = files.reduce((a, f) => a + f.size, 0) / 1048576;
  if (await nativeFiles()) {
    try {
      const tokens = [];
      for (const f of files) { const s = await nativeSink(f.name, f.type || 'application/octet-stream'); await s.blob(f); tokens.push(await s.finish()); }
      return await nativeShare(tokens, title);
    } catch (e) { console.error(e); toast('Speichern ging nicht: ' + (e.message || e), 6000); return false; }
  }
  const canShare = !!navigator.canShare?.({ files });
  const download = () => {
    for (const f of files) {
      const a = h('a', { href: URL.createObjectURL(f), download: f.name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 120000);
    }
  };
  if (!canShare) { download(); toast(files.length > 1 ? `${files.length} Dateien gespeichert (Downloads)` : 'Gespeichert (Downloads)', 4000); return; }
  let shared = false;
  const r = await dialog({
    title,
    body: [
      h('p', {}, files.length > 1 ? `${files.length} Dateien, zusammen ${mb.toFixed(0)} MB.` : `${files[0].name} (${mb < 1 ? mb.toFixed(1) : mb.toFixed(0)} MB)`),
      h('p', { class: 'note' }, hint),
      h('button', { type: 'button', class: 'btn primary', style: 'width:100%', onclick: async (e) => {
        try { await navigator.share({ files, title }); shared = true; $('#dlg').closeWith('ok'); }
        catch (err) {
          if (err.name === 'AbortError') return;
          console.error(err);
          toast('Teilen ging nicht. Versuch es mit weniger Daten oder nochmal.', 5000);
        }
      } }, icon('upload'), files.length > 1 ? `${files.length} Dateien teilen / sichern` : 'Teilen / In Dateien sichern'),
    ],
    actions: [{ label: 'Schließen', value: null }],
  });
  return shared || r === 'ok';
}

/* Alle PDFs als ZIP (ohne Kompression, PDFs sind schon gepackt). Stück für Stück geschrieben. */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function pdfFileName(s, used) {
  let base = (s.file || s.title || s.id || 'Noten').replace(/\.pdf$/i, '');
  base = base.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Noten';
  let name = base + '.pdf', k = 2;
  while (used.has(name.toLowerCase())) name = `${base} (${k++}).pdf`;
  used.add(name.toLowerCase());
  return name;
}
let zipBusy = false;
async function exportPdfZip() {
  if (zipBusy) { toast('Export läuft schon …', 2000); return; }
  zipBusy = true;
  const enc = new TextEncoder();
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const zipName = `Notenreader-PDFs-${d.toISOString().slice(0, 10)}.zip`;
  const native = await nativeFiles();
  let sink = null; const parts = [];
  const write = async (blob) => { if (native) await sink.blob(blob); else parts.push(blob); };
  try {
    toast('PDFs werden gesammelt …', 60000);
    if (native) sink = await nativeSink(zipName, 'application/zip');
    const ids = await db.keys('scores');
    const used = new Set(), central = [];
    let offset = 0, n = 0;
    for (const id of ids) {
      const s = await db.get('scores', id);
      const f = await db.get('files', id);
      if (!s || !f?.data) continue;
      const data = new Uint8Array(f.data);
      const name = enc.encode(pdfFileName(s, used));
      const crc = crc32(data), size = data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      await write(new Blob([lh.buffer, name, data]));
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + size;
      if (++n % 25 === 0) toast(`PDFs werden gesammelt … ${n} von ${ids.length}`, 60000);
    }
    const cdSize = central.reduce((a, u) => a + u.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, n, true); end.setUint16(10, n, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    await write(new Blob([...central, end.buffer]));
    toast(`${n} PDFs gesammelt`, 1500);
    if (native) { const token = await sink.finish(); await nativeShare([token], 'Notenreader-PDFs'); }
    else await deliverFiles([new File(parts, zipName, { type: 'application/zip' })], 'PDFs fertig', 'Die ZIP-Datei enthält alle Noten als einzelne PDFs. In der Dateien-App einmal antippen, dann wird sie entpackt.');
  } catch (e) {
    console.error(e); sink?.abort();
    toast('Export ging nicht: ' + (e.message || e), 6000);
  } finally { zipBusy = false; }
}

/* NAS-Sicherung (1.36): Die App schreibt in einen Ordner, den Jörg einmal in der Dateien-App wählt (z. B. SMB-Freigabe
   smb://192.168.0.3/joerg/Notenreader). Abgleich bleibt iCloud.
   Vertrag mit der App (wie die Datei-Brücke, Antwort per window.__nativeFiles.resolve):
   nasCaps → {ok:true, folder: Name|null} · nasPick → {folder: Name|null} · nasStat {path} → {exists, size} ·
   nasBegin {path, mime} → {token}, danach fileChunk/fileFinish/fileAbort mit diesem token (schreibt atomar) ·
   nasList {dir} → {names: [...]} · nasDelete {path} → {}
   Ablage im Ordner: pdf/<id>.pdf (nur neue oder geänderte) und stand/Notenreader-Stand-JJJJ-MM-TT_HHMM.json (ohne PDFs, ohne Vorschaubilder),
   die letzten NAS_KEEP Stände bleiben. */
const NAS_KEEP = 14;
async function nasCaps() {
  if (!nfBridge) return null;
  try { return await Promise.race([nfCall('nasCaps'), new Promise((r) => setTimeout(() => r(null), 1500))]); } catch { return null; }
}
function sinkFor(token) {
  let buf = '';
  const flush = async () => { if (buf) { const text = buf; buf = ''; await nfCall('fileChunk', { token, text }); } };
  return {
    async text(str) { for (let o = 0; o < str.length; o += 1_000_000) { buf += str.slice(o, o + 1_000_000); if (buf.length >= 1_000_000) await flush(); } },
    async blob(b) { await flush(); const CH = 3 * 1024 * 1024; for (let o = 0; o < b.size; o += CH) await nfCall('fileChunk', { token, b64: await blobToBase64(b.slice(o, o + CH)) }); },
    async finish() { await flush(); await nfCall('fileFinish', { token }); },
    abort() { nfCall('fileAbort', { token }).catch(() => {}); },
  };
}
let nasBusy = false;
async function nasBackup({ quiet = false } = {}) {
  if (nasBusy) { if (!quiet) toast('NAS-Sicherung läuft schon …', 2000); return false; }
  const caps = await nasCaps();
  if (!caps?.folder) { if (!quiet) toast('Bitte zuerst den NAS-Ordner wählen (Einstellungen → Abgleich und Sicherung)', 5000); return false; }
  nasBusy = true;
  let sink = null;
  try {
    if (!quiet) toast('NAS-Sicherung läuft …', 60000);
    const ids = await db.keys('scores');
    // leeres Gerät (z. B. frisch installiert): keinen leeren Stand schreiben, der gute Stände verdrängt
    if (!ids.length) { if (!quiet) toast('Auf diesem Gerät sind keine Noten, nichts zu sichern', 4000); return false; }
    let neu = 0, n = 0;
    for (const id of ids) {
      const f = await db.get('files', id);
      if (!f?.data) continue;
      const path = `pdf/${id}.pdf`, size = f.data.byteLength ?? f.data.size;
      const st = await nfCall('nasStat', { path });
      if (!st?.exists || st.size !== size) {
        const { token } = await nfCall('nasBegin', { path, mime: 'application/pdf' });
        sink = sinkFor(token); await sink.blob(new Blob([f.data])); await sink.finish(); sink = null; neu++;
      }
      if (!quiet && ++n % 50 === 0) toast(`NAS-Sicherung … ${n} von ${ids.length}`, 60000);
    }
    const d = new Date(), pad = (x) => String(x).padStart(2, '0');
    const name = `stand/Notenreader-Stand-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.json`;
    const { token } = await nfCall('nasBegin', { path: name, mime: 'application/json' });
    sink = sinkFor(token);
    await sink.text(`{"app":"Notenreader","format":"nas-1","exported":${JSON.stringify(d.toISOString())},"pdfDir":"pdf","scores":[`);
    let c = 0;
    for (const id of ids) { const s = await db.get('scores', id); if (!s) continue; const { thumb, ...rest } = s; await sink.text((c++ ? ',' : '') + JSON.stringify(rest)); }
    await sink.text(`],"setlists":${JSON.stringify(await db.all('setlists'))},"annos":[`);
    const akeys = await db.keys('annos'); c = 0;
    for (const k of akeys) { const a = await db.get('annos', k); if (a) await sink.text((c++ ? ',' : '') + JSON.stringify(a)); }
    await sink.text(']}');
    await sink.finish(); sink = null;
    // alte Stände aufräumen
    try {
      const { names = [] } = await nfCall('nasList', { dir: 'stand' }) || {};
      const old = names.filter((x) => /^Notenreader-Stand-.*\.json$/.test(x)).sort().slice(0, -NAS_KEEP);
      for (const x of old) await nfCall('nasDelete', { path: `stand/${x}` });
    } catch (e) { console.warn('NAS aufräumen', e); }
    settings.nasLast = Date.now(); settings.nasLastInfo = `${ids.length} Stücke, ${neu} PDFs neu`; saveSettings();
    if (!quiet) toast(`NAS-Sicherung fertig: ${ids.length} Stücke, ${neu} PDFs neu`, 4000);
    return true;
  } catch (e) {
    console.error(e); sink?.abort();
    settings.nasError = String(e.message || e); saveSettings();
    if (!quiet) toast('NAS-Sicherung ging nicht: ' + (e.message || e) + '. Bist du im Heimnetz?', 7000);
    return false;
  } finally { nasBusy = false; }
}

/* Wiederherstellen vom NAS (1.37): nasRead {path, offset, length} → {b64, size}. Ergänzt nur, was auf dem Gerät fehlt
   (Stücke mit PDF, deren Anmerkungen, Setlists); vorhandene Stücke bleiben unverändert. */
async function nasReadAll(path, onPart) {
  const CH = 3 * 1024 * 1024, parts = [];
  for (let off = 0; ; off += CH) {
    const r = await nfCall('nasRead', { path, offset: off, length: CH });
    const bin = Uint8Array.from(atob(r?.b64 || ''), (c) => c.charCodeAt(0));
    parts.push(bin);
    onPart?.(off + bin.length, r?.size);
    if (!bin.length || off + bin.length >= (r?.size ?? 0)) break;
  }
  return new Blob(parts);
}
async function nasStands() {
  const { names = [] } = await nfCall('nasList', { dir: 'stand' }) || {};
  return names.filter((x) => /^Notenreader-Stand-.*\.json$/.test(x)).sort().reverse();
}
async function nasRestore(name) {
  if (nasBusy) { toast('Am NAS läuft gerade etwas …', 2000); return; }
  nasBusy = true;
  try {
    toast('Stand wird vom NAS gelesen …', 60000);
    const data = JSON.parse(await (await nasReadAll(`stand/${name}`)).text());
    if (data.app !== 'Notenreader' || !Array.isArray(data.scores)) throw new Error('Kein Notenreader-Stand');
    const existing = new Set(scores.map((s) => s.id));
    const todo = data.scores.filter((s) => s?.id && !existing.has(s.id));
    let added = 0, missing = 0;
    for (const [i, s] of todo.entries()) {
      toast(`Wiederherstellen … ${i + 1} von ${todo.length}`, 60000);
      let buf;
      try { buf = await (await nasReadAll(`${data.pdfDir || 'pdf'}/${s.id}.pdf`)).arrayBuffer(); } catch { missing++; continue; }
      if (!buf.byteLength) { missing++; continue; }
      const rec = { ...s };
      try {
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
        try { rec.thumb = await renderThumb(doc); rec.pages = doc.numPages; } finally { doc.destroy(); }
      } catch (e) { console.warn('Vorschau', s.id, e); }
      await db.put('files', { id: s.id, data: buf });
      await db.put('scores', rec);
      added++;
    }
    let annos = 0;
    for (const a of data.annos || []) {
      const id = String(a?.key || '').split('|')[0];
      if (id && !existing.has(id)) { await db.put('annos', a); annos++; }
    }
    const slIds = new Set(setlists.map((s) => s.id));
    let sls = 0;
    for (const sl of data.setlists || []) if (!slIds.has(sl.id)) { await db.put('setlists', sl); sls++; }
    await loadData();
    renderLibrary(); renderSetlists();
    toast(`Vom NAS wiederhergestellt: ${added} Stücke, ${sls} Setlists${missing ? `, ${missing} PDFs fehlten` : ''}`, 6000);
  } catch (e) {
    console.error(e);
    toast('Wiederherstellen ging nicht: ' + (e.message || e) + '. Bist du im Heimnetz?', 7000);
  } finally { nasBusy = false; }
}
function nasRestoreMenu(box, redraw) {
  const list = h('div', { class: 'menu' }, h('p', { class: 'note' }, 'Stände werden gelesen …'));
  box.append(list);
  nasStands().then((names) => {
    if (!names.length) { list.replaceChildren(h('p', { class: 'note' }, 'Auf dem NAS liegt noch kein Stand.')); return; }
    const label = (n) => { const m = n.match(/(\d{4})-(\d\d)-(\d\d)_(\d\d)(\d\d)/); return m ? `${m[3]}.${m[2]}.${m[1]}, ${m[4]}:${m[5]}` : n; };
    list.replaceChildren(
      h('p', { class: 'note' }, 'Welchen Stand? Es wird nur ergänzt, was auf diesem Gerät fehlt. Vorhandene Stücke und Anmerkungen bleiben, wie sie sind.'),
      ...names.map((n, i) => h('button', { type: 'button', class: 'btn', onclick: async () => { await nasRestore(n); redraw(); } }, icon('download'), `Stand vom ${label(n)}${i === 0 ? ' (neuester)' : ''}`)));
  }).catch((e) => list.replaceChildren(h('p', { class: 'note' }, 'NAS nicht erreichbar: ' + (e.message || e))));
}
// Täglich automatisch, wenn die App offen ist und das NAS erreichbar (still, Fehler nur in den Einstellungen sichtbar)
function nasAutoCheck() {
  if (!nfBridge || settings.nasAuto === false || document.hidden) return;
  if (Date.now() - (settings.nasLast || 0) < 20 * 3600 * 1000) return;
  if (Date.now() - (nasAutoCheck.tried || 0) < 30 * 60 * 1000) return;
  nasAutoCheck.tried = Date.now();
  setTimeout(() => nasBackup({ quiet: true }), 8000);
}
document.addEventListener('visibilitychange', nasAutoCheck);
setTimeout(nasAutoCheck, 15000);
function nasSettingsSection() {
  const box = h('div', {});
  const draw = async () => {
    const caps = await nasCaps();
    if (!caps) { box.replaceChildren(); return; }
    const last = settings.nasLast ? `Letzte Sicherung: ${new Date(settings.nasLast).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}${settings.nasLastInfo ? ' (' + settings.nasLastInfo + ')' : ''}` : 'Noch keine Sicherung auf dem NAS.';
    box.replaceChildren(
      h('div', { class: 'section-title' }, 'Sicherung auf dem NAS'),
      h('p', { class: 'note' }, caps.folder ? `Ordner: ${caps.folder}. ${last}` : 'Wähle einmal einen Ordner auf dem NAS, z. B. in der Dateien-App unter „Mit Server verbinden“ smb://192.168.0.3, darin joerg/Notenreader. Gesichert werden alle PDFs (nur neue oder geänderte), Anmerkungen, Tags und Setlists. Die letzten 14 Stände bleiben erhalten.'),
      h('div', { class: 'menu' },
        h('button', { type: 'button', class: 'btn', onclick: async () => { try { const r = await nfCall('nasPick'); if (r?.folder) { settings.nasAuto = settings.nasAuto !== false; saveSettings(); toast(`NAS-Ordner: ${r.folder}`); } } catch (e) { toast('Ordner wählen ging nicht: ' + (e.message || e), 5000); } draw(); } }, icon('upload'), caps.folder ? 'Anderen Ordner wählen' : 'NAS-Ordner wählen'),
        caps.folder ? h('button', { type: 'button', class: 'btn', onclick: async () => { await nasBackup(); draw(); } }, icon('download'), 'Jetzt auf das NAS sichern') : null,
        caps.folder ? h('button', { type: 'button', class: 'btn', onclick: (e) => { e.currentTarget.disabled = true; nasRestoreMenu(box, draw); } }, icon('upload'), 'Vom NAS wiederherstellen …') : null),
      caps.folder ? h('label', { class: 'check-row' },
        h('input', { type: 'checkbox', checked: settings.nasAuto !== false, onchange: (e) => { settings.nasAuto = e.target.checked; saveSettings(); } }),
        h('span', {}, h('b', {}, 'Täglich automatisch sichern'), h('br'), h('small', { class: 'note' }, 'Einmal am Tag, wenn die App offen ist und du im Heimnetz bist.'))) : null,
      settings.nasError && caps.folder ? h('p', { class: 'note' }, `Letzter Fehler: ${settings.nasError}`) : null);
  };
  draw();
  return box;
}
let exportBusy = false;
async function exportBackup() {
  if (exportBusy) { toast('Sicherung läuft schon …', 2000); return; }
  exportBusy = true;
  try { await exportBackupZip(); } finally { exportBusy = false; }
}
async function exportBackupInner() {
  toast('Sicherung wird erstellt …', 60000);
  const date0 = new Date().toISOString().slice(0, 10);
  if (await nativeFiles()) {
    // In der App direkt in eine Datei schreiben, Stück für Stück (bei hunderten PDFs sonst zu viel Speicher)
    let sink = null;
    try {
      sink = await nativeSink(`Notenreader-Sicherung-${date0}.json`, 'application/json');
      // Alles einzeln lesen und schreiben: Vorschaubilder und forScore-Anmerkungsbilder sind zusammen sehr groß
      const ids = await db.keys('scores');
      await sink.text(`{"app":"Notenreader","format":1,"exported":${JSON.stringify(new Date().toISOString())},"scores":[`);
      let c = 0;
      for (const id of ids) { const s = await db.get('scores', id); if (s) await sink.text((c++ ? ',' : '') + JSON.stringify(s)); }
      await sink.text(`],"setlists":${JSON.stringify(await db.all('setlists'))},"annos":[`);
      const akeys = await db.keys('annos');
      c = 0;
      for (const k of akeys) { const a = await db.get('annos', k); if (a) await sink.text((c++ ? ',' : '') + JSON.stringify(a)); }
      await sink.text('],"files":[');
      let first = true, n = 0;
      for (const id of ids) {
        const s = { id };
        const f = await db.get('files', s.id);
        if (!f) continue;
        await sink.text(`${first ? '' : ','}{"id":${JSON.stringify(s.id)},"data":"`);
        await sink.b64of(new Blob([f.data]));
        await sink.text('"}');
        first = false;
        if (++n % 25 === 0) toast(`Sicherung wird erstellt … ${n} von ${ids.length}`, 60000);
      }
      await sink.text(']}');
      const token = await sink.finish();
      toast('Sicherung erstellt', 1500);
      await nativeShare([token], 'Notenreader-Sicherung');
    } catch (e) {
      console.error(e); sink?.abort();
      toast('Sicherung ging nicht: ' + (e.message || e), 6000);
    }
    return;
  }
  if (nfBridge) { toast('Bitte die Notenreader-App aktualisieren, diese Version kann keine Sicherung speichern.', 6000); return; }
  const [allScores, allSetlists, allAnnos] = await Promise.all([db.all('scores'), db.all('setlists'), db.all('annos')]);
  const parts = [`{"app":"Notenreader","format":1,"exported":${JSON.stringify(new Date().toISOString())},`,
    `"scores":${JSON.stringify(allScores)},"setlists":${JSON.stringify(allSetlists)},"annos":${JSON.stringify(allAnnos)},"files":[`];
  let first = true;
  for (const s of allScores) {
    const f = await db.get('files', s.id);
    if (!f) continue;
    const b64 = await blobToBase64(new Blob([f.data], { type: 'application/pdf' }));
    parts.push(`${first ? '' : ','}{"id":${JSON.stringify(s.id)},"data":"${b64}"}`);
    first = false;
  }
  parts.push(']}');
  const date = new Date().toISOString().slice(0, 10);
  const file = new File(parts, `Notenreader-Sicherung-${date}.json`, { type: 'application/json' });
  toast('Sicherung erstellt', 1500);
  await deliverFiles([file], 'Sicherung fertig', 'Am besten in iCloud Drive sichern.');
}
async function importFiles2(files) {
  files = [...files].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  if (files.length === 1) return importBackup(files[0]);
  const total = { changed: 0, added: 0, removed: 0, annos: 0, sets: 0, missing: 0 };
  let device = '', exported = 0;
  for (const [i, f] of files.entries()) {
    toast(`Teil ${i + 1} von ${files.length} wird gelesen …`, 60000);
    let data;
    try { data = JSON.parse(await f.text()); } catch { toast(`„${f.name}“ ist keine Abgleich-Datei`); continue; }
    if (data.app !== 'Notenreader' || data.type !== 'sync') { toast(`„${f.name}“ ist keine Abgleich-Datei`); continue; }
    const st = await importSync(data, { quiet: true });
    for (const k of Object.keys(total)) if (k !== 'missing') total[k] += st[k];
    total.missing = st.missing;
    device = data.device; exported = data.exported;
    data = null;
  }
  await showSyncSummary(total, { device, exported });
}

/* 1.47: Sicherung stückweise einlesen. Eine Sicherung mit allen PDFs ist mehrere hundert MB groß; file.text() + JSON.parse
   brauchten das Mehrfache an Speicher und scheiterten auf dem iPad. Jetzt wird die Datei in Häppchen gelesen und jedes
   Stück, jede Anmerkung, jede PDF einzeln verarbeitet. Ergänzt nur, was auf dem Gerät fehlt. */
class BackupFormatError extends Error {}
/* 1.49: Sicherung als ZIP (Jörgs Wunsch). Inhalt: PDFs/<Dateiname>.pdf (ungepackt, direkt lesbar) und notenreader.json
   (Stücke mit Vorschaubild, Setlists, Anmerkungen, Zuordnung id → PDF). Geschrieben wird Stück für Stück mit
   Datendeskriptor (CRC/Größe nach den Daten), damit nie alles gleichzeitig im Speicher liegt. */
function crc32Update(c, u8) { for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return c; }
function zipWriter(write) {
  const enc = new TextEncoder();
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const central = [];
  let offset = 0, count = 0;
  const local = (name) => {
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0808, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint16(26, name.length, true);
    return lh.buffer;
  };
  const close = async (name, start, crc, size) => {
    if (start + 30 + name.length + size + 16 > 0xfffffff0) throw new Error('Die Sicherung wäre größer als 4 GB, das kann das ZIP-Format hier nicht. Bitte melden.');
    const dd = new DataView(new ArrayBuffer(16));
    dd.setUint32(0, 0x08074b50, true); dd.setUint32(4, crc, true); dd.setUint32(8, size, true); dd.setUint32(12, size, true);
    await write(new Blob([dd.buffer]));
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0808, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, start, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + size + 16; count++;
  };
  return {
    async file(nameStr, u8) {
      const name = enc.encode(nameStr), start = offset;
      await write(new Blob([local(name), name, u8]));
      await close(name, start, (crc32Update(0xffffffff, u8) ^ 0xffffffff) >>> 0, u8.length);
    },
    async stream(nameStr) {
      const name = enc.encode(nameStr), start = offset;
      await write(new Blob([local(name), name]));
      let crc = 0xffffffff, size = 0, buf = '';
      const flush = async () => { if (!buf) return; const u8 = enc.encode(buf); buf = ''; crc = crc32Update(crc, u8); size += u8.length; await write(new Blob([u8])); };
      return {
        async text(str) { buf += str; if (buf.length >= 1_000_000) await flush(); },
        async end() { await flush(); await close(name, start, (crc ^ 0xffffffff) >>> 0, size); },
      };
    },
    async finish() {
      const cdSize = central.reduce((a, u) => a + u.length, 0);
      const end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true);
      end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
      await write(new Blob([...central, end.buffer]));
    },
  };
}
async function exportBackupZip() {
  const d = new Date();
  const zipName = `Notenreader-Sicherung-${d.toISOString().slice(0, 10)}.zip`;
  const native = await nativeFiles();
  if (!native && nfBridge) { toast('Bitte die Notenreader-App aktualisieren, diese Version kann keine Sicherung speichern.', 6000); return; }
  let sink = null; const parts = [];
  const write = async (blob) => { if (native) await sink.blob(blob); else parts.push(blob); };
  importCancel = false;
  try {
    showProgress(0, 0); $('#progress-text').textContent = 'Sicherung wird erstellt …';
    if (native) sink = await nativeSink(zipName, 'application/zip');
    const z = zipWriter(write);
    const ids = await db.keys('scores');
    const used = new Set(), pdfs = {};
    let n = 0;
    for (const id of ids) {
      if (importCancel) throw new Error('abgebrochen');
      const s = await db.get('scores', id), f = await db.get('files', id);
      n++;
      $('#progress-name').textContent = `PDFs ${n} von ${ids.length}`;
      $('#progress-bar').style.width = `${Math.round(n / ids.length * 90)}%`;
      if (!s || !f?.data) continue;
      const entry = 'PDFs/' + pdfFileName(s, used);
      await z.file(entry, new Uint8Array(f.data));
      pdfs[id] = entry;
    }
    // Mitspiel-Audio und Übe-Aufnahmen (1.49.1)
    $('#progress-name').textContent = 'Audio und Aufnahmen …';
    const media = {};
    for (const k of await db.keys('files')) {
      if (importCancel) throw new Error('abgebrochen');
      if (!/^(audio|rec)\|/.test(String(k))) continue;
      const f = await db.get('files', k);
      if (!f?.data) continue;
      const entry = 'Audio/' + encodeURIComponent(k);
      await z.file(entry, new Uint8Array(f.data));
      media[k] = { entry, type: f.type || '' };
    }
    const prefs = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^nr-/.test(k) && k !== 'nr-tomb') prefs[k] = localStorage.getItem(k); }
    $('#progress-name').textContent = 'Stücke, Anmerkungen und Setlists …';
    const js = await z.stream('notenreader.json');
    await js.text(`{"app":"Notenreader","format":"zip-1","exported":${JSON.stringify(d.toISOString())},"pdfs":${JSON.stringify(pdfs)},"media":${JSON.stringify(media)},"prefs":${JSON.stringify(prefs)},"scores":[`);
    let c = 0;
    for (const id of ids) { const s = await db.get('scores', id); if (s) await js.text((c++ ? ',' : '') + JSON.stringify(s)); }
    await js.text(`],"setlists":${JSON.stringify(await db.all('setlists'))},"annos":[`);
    c = 0;
    for (const k of await db.keys('annos')) { const a = await db.get('annos', k); if (a) await js.text((c++ ? ',' : '') + JSON.stringify(a)); }
    await js.text(']}');
    await js.end();
    await z.finish();
    $('#progress-bar').style.width = '100%';
    hideProgress();
    if (native) { const token = await sink.finish(); sink = null; await nativeShare([token], 'Notenreader-Sicherung'); }
    else await deliverFiles([new File(parts, zipName, { type: 'application/zip' })], 'Sicherung fertig', 'Am besten in iCloud Drive sichern oder per AirDrop aufs andere Gerät schicken.');
  } catch (e) {
    console.error(e); sink?.abort(); hideProgress();
    toast(importCancel ? 'Sicherung abgebrochen' : 'Sicherung ging nicht: ' + (e.message || e), 6000);
    importCancel = false;
  }
}
// ZIP lesen: Inhaltsverzeichnis am Dateiende, Einträge nur ungepackt (so schreibt der Notenreader)
async function readZipIndex(file) {
  const tail = Math.min(file.size, 65557);
  const u8 = new Uint8Array(await file.slice(file.size - tail, file.size).arrayBuffer());
  let e = -1;
  for (let i = u8.length - 22; i >= 0; i--) if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 5 && u8[i + 3] === 6) { e = i; break; }
  if (e < 0) throw new BackupFormatError('Kein gültiges ZIP');
  const dv = new DataView(u8.buffer, u8.byteOffset);
  const cnt = dv.getUint16(e + 10, true), cdSize = dv.getUint32(e + 12, true), cdOff = dv.getUint32(e + 16, true);
  const cd = new Uint8Array(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const cv = new DataView(cd.buffer, cd.byteOffset), dec = new TextDecoder();
  const map = new Map();
  for (let p = 0, k = 0; k < cnt && p + 46 <= cd.length; k++) {
    if (cv.getUint32(p, true) !== 0x02014b50) break;
    const method = cv.getUint16(p + 10, true), size = cv.getUint32(p + 20, true);
    const nl = cv.getUint16(p + 28, true), xl = cv.getUint16(p + 30, true), cl = cv.getUint16(p + 32, true), off = cv.getUint32(p + 42, true);
    map.set(dec.decode(cd.subarray(p + 46, p + 46 + nl)), { method, size, off });
    p += 46 + nl + xl + cl;
  }
  return map;
}
async function zipEntryFile(file, ent) {
  const lh = new DataView(await file.slice(ent.off, ent.off + 30).arrayBuffer());
  const start = ent.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
  if (ent.method !== 0) throw new BackupFormatError('Gepackte ZIP-Einträge werden nicht unterstützt');
  return { name: '', size: ent.size, slice: (a = 0, b = ent.size) => file.slice(start + a, start + Math.min(b, ent.size)), async arrayBuffer() { return file.slice(start, start + ent.size).arrayBuffer(); } };
}
async function importBackupZip(file, progress) {
  const fresh = !scores.length;
  const idx = await readZipIndex(file);
  const ent = idx.get('notenreader.json');
  if (!ent) throw new BackupFormatError('In der ZIP-Datei fehlt notenreader.json');
  const jf = await zipEntryFile(file, ent);
  const r = await importBackupStream(jf, (o, n, st) => progress(o / n * 0.1, 1, st, 'Daten werden gelesen …'));
  const pdfs = r.head.pdfs || {};
  const todo = [...r.pending.values()];
  let i = 0;
  for (const s of todo) {
    if (importCancel) throw new Error('abgebrochen');
    i++;
    progress(0.1 + 0.9 * i / todo.length, 1, { added: r.added }, `PDFs ${i} von ${todo.length}`);
    const pe = idx.get(pdfs[s.id] || `PDFs/${s.id}.pdf`);
    if (!pe) continue;
    const buf = await (await zipEntryFile(file, pe)).arrayBuffer();
    if (buf.byteLength !== pe.size) throw new Error(`PDF für „${s.title}“ unvollständig gelesen`);
    await db.put('files', { id: s.id, data: buf });
    await db.put('scores', s);
    r.pending.delete(s.id); r.added++;
  }
  let media = 0;
  for (const [k, m] of Object.entries(r.head.media || {})) {
    if (importCancel) throw new Error('abgebrochen');
    const pe = idx.get(m.entry);
    if (!pe || await db.get('files', k)) continue;
    const buf = await (await zipEntryFile(file, pe)).arrayBuffer();
    if (buf.byteLength !== pe.size) continue;
    await db.put('files', { id: k, data: buf, type: m.type || '' });
    media++;
  }
  // Einstellungen nur auf einem leeren Gerät übernehmen
  let prefs = false;
  if (fresh && r.head.prefs) {
    for (const [k, v] of Object.entries(r.head.prefs)) if (typeof v === 'string') localStorage.setItem(k, v);
    // gerätebezogene Werte nicht mitnehmen
    try {
      const st = JSON.parse(r.head.prefs['nr-settings'] || '{}');
      for (const k of ['deviceName', 'syncSince', 'syncLastExport', 'nasLast', 'nasLastInfo', 'nasError']) delete st[k];
      Object.assign(settings, st); saveSettings();
    } catch { /* egal */ }
    prefs = true;
  }
  return { ...r, files: r.files + todo.length, withoutPdf: r.pending.size, media, prefs };
}
async function importBackupStream(file, onProgress) {
  const CH = window.__backupChunk || 4 * 1024 * 1024;
  const dec = new TextDecoder();
  let buf = '', pos = 0, off = 0, done = false;
  const more = async () => {
    if (done) return false;
    if (off >= file.size) { buf = buf.slice(pos) + dec.decode(); pos = 0; done = true; return false; }
    const ab = await file.slice(off, off + CH).arrayBuffer();
    if (!ab.byteLength) throw new Error('Die Datei ließ sich nicht weiterlesen');
    off += ab.byteLength;
    buf = buf.slice(pos) + dec.decode(new Uint8Array(ab), { stream: true }); pos = 0;
    onProgress?.(off, file.size, st);
    return true;
  };
  const isWs = (c) => c === 32 || c === 10 || c === 13 || c === 9;
  const peek = async () => {
    for (;;) {
      while (pos < buf.length && isWs(buf.charCodeAt(pos))) pos++;
      if (pos < buf.length) return buf[pos];
      if (!await more()) return null;
    }
  };
  const expect = async (ch) => { const c = await peek(); if (c !== ch) throw new BackupFormatError(`Unerwartetes Zeichen ${c ?? 'Dateiende'}`); pos++; };
  // Rohtext genau eines JSON-Werts ab pos (Objekt, Liste, Text, Zahl …)
  const rawValue = async () => {
    await peek();
    let j = pos, depth = 0, inStr = false;
    const take = (end) => { const s = buf.slice(pos, end); pos = end; return s; };
    for (;;) {
      while (j < buf.length) {
        if (inStr) {
          const q = buf.indexOf('"', j), bs = buf.indexOf('\\', j);
          if (bs !== -1 && (q === -1 || bs < q)) { if (bs + 1 >= buf.length) { j = bs; break; } j = bs + 2; continue; }
          if (q === -1) { j = buf.length; break; }
          j = q + 1; inStr = false;
          if (depth === 0) return take(j);
          continue;
        }
        const c = buf.charCodeAt(j);
        if (c === 34) inStr = true;
        else if (c === 123 || c === 91) depth++;
        else if (c === 125 || c === 93) { if (depth === 0) return take(j); if (--depth === 0) return take(j + 1); }
        else if (c === 44 && depth === 0) return take(j);
        j++;
      }
      const old = pos;
      if (!await more()) { if (inStr || depth) throw new BackupFormatError('Die Datei ist unvollständig'); return take(buf.length); }
      j -= old;
    }
  };
  const head = {};
  const existing = new Set(scores.map((s) => s.id));
  const slIds = new Set(setlists.map((s) => s.id));
  const pending = new Map();
  const st = { added: 0, annos: 0, sets: 0, files: 0, had: 0 };
  const handle = async (key, el) => {
    if (importCancel) throw new Error('abgebrochen');
    if (key === 'scores') { if (el?.id && !existing.has(el.id)) pending.set(el.id, el); else if (el?.id) st.had++; }
    else if (key === 'setlists') { if (el?.id && !slIds.has(el.id)) { await db.put('setlists', el); st.sets++; } }
    else if (key === 'annos') { const id = String(el?.key || '').split('|')[0]; if (id && !existing.has(id)) { await db.put('annos', el); st.annos++; } }
    else if (key === 'files') {
      st.files++;
      const s = el?.id && pending.get(el.id);
      if (!s || typeof el.data !== 'string') return;
      const bin = Uint8Array.from(atob(el.data), (c) => c.charCodeAt(0));
      await db.put('files', { id: el.id, data: bin.buffer });
      await db.put('scores', s);
      pending.delete(el.id); st.added++;
    }
  };
  await expect('{');
  for (;;) {
    const c = await peek();
    if (c === '}' || c === null) break;
    if (c === ',') { pos++; continue; }
    const key = JSON.parse(await rawValue());
    await expect(':');
    if (await peek() === '[' && ['scores', 'setlists', 'annos', 'files'].includes(key)) {
      if (head.app !== 'Notenreader') throw new BackupFormatError('Keine Notenreader-Sicherung');
      if (head.type === 'sync') throw new BackupFormatError('sync');
      pos++;
      for (;;) {
        const d = await peek();
        if (d === ']') { pos++; break; }
        if (d === ',') { pos++; continue; }
        if (d === null) throw new BackupFormatError('Die Datei ist unvollständig');
        await handle(key, JSON.parse(await rawValue()));
      }
    } else head[key] = JSON.parse(await rawValue());
  }
  if (head.app !== 'Notenreader') throw new BackupFormatError('Keine Notenreader-Sicherung');
  return { ...st, head, pending, withoutPdf: pending.size };
}
async function importBackup(file) {
  if (!file) return;
  if (!file.size) { toast('Die Datei ist leer. Liegt sie noch nicht ganz auf dem Gerät (iCloud lädt noch)? Bitte in der Dateien-App einmal öffnen und dann erneut versuchen.', 9000); return; }
  const mb = Math.round(file.size / 1048576);
  const fmtMB = (x) => (x < 10485760 ? (x / 1048576).toFixed(1).replace('.', ',') : String(Math.round(x / 1048576)));
  // 1.48.1: Fortschrittsbalken statt Hinweiszeile (Jörgs Wunsch)
  const progress = (o, n, st, label) => {
    const p = Math.min(100, Math.floor(o / n * 100));
    $('#progress-text').textContent = `Sicherung wird eingelesen … ${p} %`;
    $('#progress-name').textContent = `${label || `${fmtMB(o)} von ${fmtMB(n)} MB`}${st?.added ? ` · ${st.added} ${st.added === 1 ? 'Stück' : 'Stücke'} übernommen` : ''}`;
    $('#progress-bar').style.width = p + '%';
  };
  let r;
  importCancel = false;
  showProgress(0, 0); progress(0, file.size || 1);
  try {
    const isZip = /\.zip$/i.test(file.name || '') || new TextDecoder().decode(await file.slice(0, 2).arrayBuffer()) === 'PK';
    r = isZip ? await importBackupZip(file, progress) : await importBackupStream(file, progress);
  } catch (e) {
    hideProgress();
    if (importCancel) { importCancel = false; await loadData(); renderLibrary(); renderSetlists(); toast('Einlesen abgebrochen. Bereits übernommene Stücke bleiben, ein neuer Versuch ergänzt den Rest.', 7000); return; }
    if (e instanceof BackupFormatError && e.message === 'sync') {
      try { toast('Abgleich wird eingelesen …', 60000); await importSync(JSON.parse(await file.text())); } catch (e2) { console.error(e2); toast('Abgleich ging nicht: ' + (e2.message || e2), 8000); }
      return;
    }
    console.error(e);
    await loadData(); renderLibrary(); renderSetlists();
    toast(e instanceof BackupFormatError ? `Die Datei „${file.name}“ ist keine vollständige Notenreader-Sicherung (${e.message}).` : `Einlesen abgebrochen: ${e.message || e}. Bereits eingelesene Stücke bleiben erhalten, ein zweiter Versuch ergänzt den Rest.`, 10000);
    return;
  }
  hideProgress();
  await loadData();
  renderLibrary(); renderSetlists();
  if (r.head.format === 'nas-1') { toast('Das ist ein NAS-Stand ohne PDFs. Bitte unter Einstellungen → Abgleich und Sicherung „Vom NAS wiederherstellen“ nehmen.', 9000); return; }
  const msg = `${r.added} ${r.added === 1 ? 'Stück' : 'Stücke'} wiederhergestellt, ${r.sets} Setlists, ${r.annos} Seiten mit Anmerkungen`;
  const skipped = r.had;
  await dialog({ title: 'Sicherung eingelesen', body: h('div', {},
    h('p', {}, msg + '.'),
    r.media ? h('p', { class: 'note' }, `${r.media} Audiodateien und Aufnahmen übernommen.`) : null,
    r.prefs ? h('p', { class: 'note' }, 'Die Einstellungen wurden übernommen. Bitte die App einmal neu starten.') : null,
    skipped > 0 ? h('p', { class: 'note' }, `${skipped} Stücke waren schon auf diesem Gerät und blieben unverändert.`) : null,
    r.withoutPdf ? h('p', { class: 'note' }, `${r.withoutPdf} Stücke hatten in der Sicherung keine PDF und wurden ausgelassen.`) : null),
  actions: [{ label: 'OK', value: 'ok', primary: true }] });
}

const DEFAULT_THEME = 'forscore';
const THEMES = [
  ['forscore', 'forScore dunkel', 'Dunkelgraue Leisten, hellblaue Symbole', ['#3a3a3c', '#4a4a4c', '#1fa8e0', '#5a5a5c']],
  ['forscore-light', 'forScore hell', 'Helle Leisten, blaue Symbole, dunkle Schrift', ['#f2f2f7', '#ffffff', '#0a84d6', '#c7c7cc']],
  ['forscore-auto', 'forScore automatisch', 'Hell oder dunkel wie das Gerät', ['linear-gradient(90deg,#f2f2f7 50%,#3a3a3c 50%)', '#ffffff', '#1fa8e0', '#8e8e93']],
  ['classic', 'Klassisch', 'Warmes Papier, Bernstein', ['#f5f2ec', '#ffffff', '#c9821f', '#1f2a44']],
  ['blue', 'Blau', 'Kühl und ruhig', ['#eef2f8', '#ffffff', '#2f6fd0', '#16233f']],
  ['green', 'Salbei', 'Grün und natürlich', ['#eef2ec', '#ffffff', '#3f8a5a', '#1e3326']],
  ['bordeaux', 'Bordeaux', 'Konzertsaal, Weinrot', ['#f6efee', '#ffffff', '#9c2f45', '#2e1a20']],
  ['contrast', 'Kontrast', 'Schwarz-weiß, gut lesbar auf der Bühne', ['#ffffff', '#ffffff', '#111111', '#000000']],
];
// Nachtansicht: Noten hell auf schwarz (settings.night: 'off' | 'on' | 'auto' = wenn das Gerät dunkel ist)
function nightOn() {
  const n = settings.night || 'off';
  return n === 'on' || (n === 'auto' && document.documentElement.hasAttribute('data-dark'));
}
function applyNight() {
  const on = nightOn();
  document.getElementById('reader')?.classList.toggle('night', on);
  document.getElementById('r-night')?.classList.toggle('active', on);
}
function applyTheme() {
  const d = document.documentElement;
  const t = settings.theme || DEFAULT_THEME;
  const a = settings.appearance || 'auto';
  const dark = a === 'dark' || (a === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  // forScore automatisch: richtet sich nur nach dem Gerät
  d.dataset.theme = t === 'forscore-auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'forscore' : 'forscore-light') : t;
  if (dark) d.dataset.dark = ''; else delete d.dataset.dark;
  applyNight();
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = getComputedStyle(d).getPropertyValue('--bg').trim() || '#1f2a44';
}
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme()); } catch { /* alt */ }
applyTheme();

// Einstellungen: Übersicht mit Bereichen, jeder Bereich als eigene Seite
const settingsPages = []; // zusätzliche Seiten der iPad-App: { id, title, sub, icon, render(container) }
async function openSettings(startPage) {
  let storageInfo = '';
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.usage != null) storageInfo = `Belegt: ${(est.usage / 1048576).toFixed(1)} MB`;
    const persisted = await navigator.storage?.persisted?.();
    if (persisted) storageInfo += ' · dauerhaft gespeichert';
  } catch { /* egal */ }
  const radios = (name, opts, cur, onPick) => h('div', { class: 'choice' }, opts.map(([v, t, d]) => h('label', {},
    h('input', { type: 'radio', name, value: v, checked: cur === v, onchange: () => onPick(v) }),
    h('div', {}, h('b', {}, t), d ? h('small', {}, d) : null))));
  const check = (on, title, sub, onChange) => h('label', { class: 'check-row' },
    h('input', { type: 'checkbox', checked: on, onchange: (e) => onChange(e.target.checked) }),
    h('span', {}, h('b', {}, title), sub ? [h('br'), h('small', { class: 'note' }, sub)] : null));
  const viewName = { auto: 'Ganze Seite', single: 'Immer eine Seite', width: 'Breite füllen' };
  const themeName = () => (THEMES.find((t) => t[0] === (settings.theme || DEFAULT_THEME)) || THEMES[0])[1];
  const apName = { auto: 'automatisch hell/dunkel', light: 'hell', dark: 'dunkel' };
  const awakeName = { reading: 'beim Lesen an', always: 'immer an', off: 'geht aus' };
  const nightName = { off: 'aus', on: 'an', auto: 'wie das Gerät' };

  const pages = [
    { id: 'look', icon: 'grid', title: 'Darstellung', sub: () => `${themeName()}, ${apName[settings.appearance || 'auto']}, Nachtansicht ${nightName[settings.night || 'off']}`, render: () => {
      const themeGrid = h('div', { class: 'theme-grid' }, THEMES.map(([id, name, sub, [bg, sf, ac, ink]]) => h('button', {
        type: 'button', class: `theme-card${(settings.theme || DEFAULT_THEME) === id ? ' active' : ''}`,
        onclick: (e) => { settings.theme = id; saveSettings(); applyTheme(); for (const b of themeGrid.children) b.classList.toggle('active', b === e.currentTarget); },
      },
        h('span', { class: 'theme-prev', style: `background:${bg}` },
          h('span', { class: 'tp-bar', style: `background:${ink}` }),
          h('span', { class: 'tp-card', style: `background:${sf}` }, h('span', { class: 'tp-dot', style: `background:${ac}` })),
          h('span', { class: 'tp-card', style: `background:${sf}` }, h('span', { class: 'tp-line', style: `background:${ink}` }))),
        h('b', {}, name), h('small', {}, sub))));
      return [
        h('div', { class: 'section-title' }, 'Farben'), themeGrid,
        h('div', { class: 'section-title' }, 'Hell oder dunkel'),
        h('div', { class: 'seg-row' }, [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([v, l]) => h('label', { class: 'seg-opt' },
          h('input', { type: 'radio', name: 'sappear', value: v, checked: (settings.appearance || 'auto') === v, onchange: () => { settings.appearance = v; saveSettings(); applyTheme(); } }),
          h('span', {}, l)))),
        h('div', { class: 'section-title' }, 'Nachtansicht für Noten'),
        h('div', { class: 'seg-row' }, [['off', 'Aus'], ['on', 'An'], ['auto', 'Wie das Gerät']].map(([v, l]) => h('label', { class: 'seg-opt' },
          h('input', { type: 'radio', name: 'snight', value: v, checked: (settings.night || 'off') === v, onchange: () => { settings.night = v; saveSettings(); applyNight(); } }), h('span', {}, l)))),
        h('p', { class: 'note' }, 'Helle Noten auf dunklem Grund. Beim Lesen auch über den Mond-Knopf.'),
      ];
    } },
    { id: 'read', icon: 'book', title: 'Lesen und Umblättern', sub: () => `${viewName[settings.view] || 'Ganze Seite'}${settings.halfTurn ? ', halbe Seite' : ''}, Bildschirm ${awakeName[settings.keepAwake || 'reading']}`, render: () => [
      h('div', { class: 'section-title' }, 'Ansicht'),
      radios('sview', [
        ['auto', 'Ganze Seite', 'Im Querformat auf großen Bildschirmen zwei Seiten nebeneinander.'],
        ['single', 'Immer eine Seite', ''],
        ['width', 'Breite füllen', 'Zum Lesen auf dem iPhone im Querformat.'],
      ], settings.view, (v) => { settings.view = v; saveSettings(); }),
      check(settings.autoCrop !== false, 'Weiße Ränder abschneiden', 'Vergrößert den Notenbereich auf die ganze Anzeige. Pro Stück unter Ansicht änderbar.', (on) => { settings.autoCrop = on; saveSettings(); R.cache.clear(); }),
      h('div', { class: 'section-title' }, 'Umblättern'),
      check(!!settings.halfTurn, 'Halbe Seite umblättern', 'Erst kommt oben der Anfang der nächsten Seite, das Ende der aktuellen bleibt unten stehen.', (on) => { settings.halfTurn = on; saveSettings(); }),
      h('p', { class: 'note' }, 'Umblättern geht mit Tippen auf den rechten oder linken Rand, Wischen, einem Bluetooth-Pedal oder einer Tastatur (Pfeiltasten, Bild auf/ab, Leertaste).'),
      h('p', { class: 'note' }, 'Auftrittsmodus: in der Leseansicht das Schloss antippen, dann geht nur noch Umblättern. Zum Entsperren das Schloss gedrückt halten.'),
      h('div', { 'data-settings-slot': 'lesen' }),
      h('div', { class: 'section-title' }, 'Bildschirm'),
      check(settings.fullscreen !== false, 'Vollbild beim Lesen', 'Blendet auf dem iPad Uhrzeit und Statusleiste aus.', (on) => { settings.fullscreen = on; saveSettings(); }),
      check(settings.resume !== false, 'Beim Start im letzten Stück', 'Die App öffnet sich gleich mit den Noten, die zuletzt offen waren.', (on) => { settings.resume = on; saveSettings(); }),
      radios('sawake', [
        ['reading', 'Beim Lesen anlassen', 'Solange Noten offen sind, geht der Bildschirm nicht aus.'],
        ['always', 'Immer anlassen', 'Auch in der Übersicht.'],
        ['off', 'Normal ausgehen lassen', ''],
      ], settings.keepAwake || 'reading', (v) => { settings.keepAwake = v; saveSettings(); updateKeepAwake(); }),
    ] },
    { id: 'sync', icon: 'upload', title: 'Abgleich und Sicherung', slot: 'abgleich', sub: () => (settings.syncLastExport ? `Letzter Abgleich: ${new Date(settings.syncLastExport).toLocaleDateString('de-DE')}` : 'Noten zwischen Geräten austauschen, sichern'), render: () => [
      h('div', { 'data-settings-slot': 'abgleich' }),
      h('div', { class: 'section-title' }, 'Abgleich per Datei'),
      h('p', { class: 'note' }, 'Tags, Anmerkungen, Setlists und neue Noten per Datei austauschen: hier exportieren, in iCloud Drive sichern und auf dem anderen Gerät einlesen. Die neuere Änderung gewinnt.'),
      h('div', { class: 'menu' },
        h('button', { type: 'button', class: 'btn', onclick: () => { $('#dlg').closeWith(null); exportSync(); } }, icon('upload'), 'Abgleich exportieren'),
        pickOption({ iconName: 'download', title: 'Abgleich einlesen', sub: 'Bei mehreren Teilen alle markieren', accept: '.json,application/json', multiple: true, onFiles: (f) => importFiles2(f) })),
      h('div', { class: 'section-title' }, 'Sicherung'),
      h('p', { class: 'note' }, 'Eine Sicherung enthält alle PDFs, Anmerkungen und Setlists dieses Geräts.'),
      h('div', { class: 'menu' },
        h('button', { type: 'button', class: 'btn', onclick: () => { $('#dlg').closeWith(null); exportBackup(); } }, icon('download'), 'Sicherung exportieren (ZIP)'),
        pickOption({ iconName: 'upload', title: 'Sicherung einlesen', sub: 'Notenreader-Sicherung (.zip oder .json)', accept: '.zip,.json,application/zip,application/json', onFiles: (f) => importBackup(f[0]) })),
      nasSettingsSection(),
      h('div', { class: 'section-title' }, 'PDFs'),
      h('p', { class: 'note' }, 'Alle Noten als einzelne PDF-Dateien in einer ZIP-Datei, mit dem ursprünglichen Dateinamen. Anmerkungen sind darin nicht enthalten.'),
      h('div', { class: 'menu' },
        h('button', { type: 'button', class: 'btn', onclick: () => { $('#dlg').closeWith(null); exportPdfZip(); } }, icon('download'), 'Alle PDFs als ZIP exportieren')),
    ] },
    { id: 'about', icon: 'more', title: 'Über die App', sub: () => `Version ${APP_VERSION}, ${scores.length} Stücke`, render: () => [
      h('p', {}, `Notenreader ${APP_VERSION}`),
      h('p', { class: 'note' }, `${scores.length} Stücke, ${setlists.length} Setlists. ${storageInfo}`),
      h('p', { class: 'note' }, 'PDF-Darstellung mit PDF.js (Apache-2.0), Notenschrift Bravura (SIL Open Font License).'),
    ] },
  ];
  const appPages = settingsPages.map((p) => ({ ...p, sub: () => (typeof p.sub === 'function' ? p.sub() : p.sub || ''), native: true }));
  const body = h('div', { class: 'settings' });
  const row = (p) => h('button', { type: 'button', class: 'set-row', onclick: () => show(p) },
    h('span', { class: 'set-ic' }, icon(p.icon || 'sliders')),
    h('span', { class: 'set-txt' }, h('b', {}, p.title), h('small', {}, p.sub())),
    icon('chev'));
  const showMain = () => {
    body.dataset.settingsPage = 'main';
    body.replaceChildren(...[
      h('div', { class: 'set-list' }, pages.map(row)),
      appPages.length ? h('div', { class: 'section-title' }, 'iPad-App') : null,
      appPages.length ? h('div', { class: 'set-list' }, appPages.map(row)) : null,
    ].filter(Boolean));
    window.dispatchEvent(new CustomEvent('notenreader-settings', { detail: { page: 'main', container: body } }));
  };
  const show = (p) => {
    body.dataset.settingsPage = p.id;
    const box = h('div', { class: 'set-page', 'data-settings-page': p.id });
    body.replaceChildren(
      h('button', { type: 'button', class: 'btn small set-back', onclick: showMain }, icon('back'), 'Einstellungen'),
      h('h3', { class: 'set-h' }, p.title), box);
    if (p.native) { try { p.render(box); } catch (e) { console.error(e); box.append(h('p', { class: 'note' }, 'Dieser Bereich lässt sich gerade nicht anzeigen.')); } }
    else {
      try { box.append(...[p.render()].flat().filter(Boolean)); }
      catch (e) { console.error(e); box.append(h('p', { class: 'note' }, 'Fehler: ' + (e?.message || e))); }
    }
    // Die iPad-App füllt die Platzhalter [data-settings-slot] (lesen, abgleich) selbst
    window.dispatchEvent(new CustomEvent('notenreader-settings', { detail: { page: p.id, container: box } }));
    body.closest('.dlg-body, form')?.scrollTo?.(0, 0);
  };
  const start = [...pages, ...appPages].find((p) => p.id === startPage);
  if (start) show(start); else showMain();
  await dialog({ title: 'Einstellungen', body, actions: [{ label: 'Fertig', value: null, primary: true }] });
}


/* ---------- Noten abfotografieren ---------- */
const isImageFile = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name);
const scanCapture = (label, sub, onFiles) => pickOption({ iconName: 'camera', title: label, sub, accept: 'image/*', capture: 'environment', onFiles });
const scanLibrary = (label, sub, onFiles) => pickOption({ iconName: 'image', title: label, sub, accept: 'image/*', multiple: true, onFiles });

let scanOpen = false;
async function scanFlow(initialFiles) {
  if (scanOpen) return;
  scanOpen = true;
  const pages = []; // { canvas, url }
  const queue = [...initialFiles];
  let cur = null;   // { src, quad: [[x,y]×4] normiert }
  let useEnhance = settings.scanEnhance !== false;
  const root = h('div', { id: 'scan', role: 'dialog', 'aria-label': 'Noten fotografieren' });
  document.body.append(root);
  document.body.classList.add('scanning');
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  let title = `Foto-Noten ${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()} ${pad(now.getHours())}.${pad(now.getMinutes())}`;

  const close = () => {
    for (const p of pages) URL.revokeObjectURL(p.url);
    root.remove();
    document.body.classList.remove('scanning');
    scanOpen = false;
  };
  const busy = (text) => root.replaceChildren(h('div', { class: 'scan-busy' }, h('div', { class: 'spinner' }), h('p', {}, text)));
  const addFiles = (files) => { queue.push(...files.filter(isImageFile)); if (!cur) nextPhoto(); };
  const cancel = async () => {
    if (pages.length && !await confirmDialog('Fotos verwerfen?', `${pages.length} ${pages.length === 1 ? 'Seite wird' : 'Seiten werden'} nicht gespeichert.`, 'Verwerfen')) return;
    close();
  };

  async function nextPhoto() {
    const f = queue.shift();
    if (!f) { cur = null; review(); return; }
    busy('Foto wird geladen …');
    try {
      const src = await loadPhoto(f);
      cur = { src, quad: [[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]] };
      edit();
    } catch (e) {
      console.error(e);
      toast(`„${f.name}“ konnte nicht gelesen werden`);
      nextPhoto();
    }
  }

  function edit() {
    const { src } = cur;
    const disp = h('canvas', { class: 'scan-img' });
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'scan-svg');
    const poly = document.createElementNS(svgNS, 'polygon');
    poly.setAttribute('class', 'scan-poly');
    svg.append(poly);
    const handles = cur.quad.map((_, i) => {
      const g = document.createElementNS(svgNS, 'g');
      g.setAttribute('class', 'scan-handle');
      g.dataset.i = i;
      const hit = document.createElementNS(svgNS, 'circle'); hit.setAttribute('r', 30); hit.setAttribute('class', 'hit');
      const dot = document.createElementNS(svgNS, 'circle'); dot.setAttribute('r', 13); dot.setAttribute('class', 'dot');
      g.append(hit, dot);
      svg.append(g);
      return g;
    });
    const loupe = h('canvas', { class: 'scan-loupe', width: 240, height: 240, hidden: true });
    const box = h('div', { class: 'scan-box' }, disp, svg, loupe);
    const stage = h('div', { class: 'scan-stage' }, box);
    let W = 0, H = 0;
    const layout = () => {
      const aw = stage.clientWidth - 24, ah = stage.clientHeight - 24;
      if (aw <= 0 || ah <= 0) return;
      const k = Math.min(aw / src.width, ah / src.height);
      W = Math.round(src.width * k); H = Math.round(src.height * k);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      disp.width = Math.round(W * dpr); disp.height = Math.round(H * dpr);
      disp.style.width = svg.style.width = box.style.width = `${W}px`;
      disp.style.height = svg.style.height = box.style.height = `${H}px`;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      disp.getContext('2d').drawImage(src, 0, 0, disp.width, disp.height);
      draw();
    };
    const draw = () => {
      poly.setAttribute('points', cur.quad.map(([x, y]) => `${x * W},${y * H}`).join(' '));
      handles.forEach((g, i) => g.setAttribute('transform', `translate(${cur.quad[i][0] * W},${cur.quad[i][1] * H})`));
    };
    const showLoupe = (i) => {
      const [x, y] = cur.quad[i];
      const ctx = loupe.getContext('2d');
      const r = 60; // Ausschnitt in Quellpixeln (Radius) → 2-fach
      const sx = x * src.width, sy = y * src.height;
      const span = r * Math.max(1, src.width / W) * 0.5;
      ctx.clearRect(0, 0, 240, 240);
      ctx.save();
      ctx.beginPath(); ctx.arc(120, 120, 118, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#222'; ctx.fillRect(0, 0, 240, 240);
      ctx.drawImage(src, sx - span, sy - span, span * 2, span * 2, 0, 0, 240, 240);
      ctx.restore();
      ctx.strokeStyle = '#e8a33d'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(120, 96); ctx.lineTo(120, 144); ctx.moveTo(96, 120); ctx.lineTo(144, 120); ctx.stroke();
      loupe.hidden = false;
      // Lupe über dem Finger, auf der anderen Seite wenn zu weit oben
      const lx = Math.min(Math.max(x * W - 60, 0), W - 120);
      const ly = y * H > 150 ? y * H - 150 : y * H + 30;
      loupe.style.left = `${lx}px`; loupe.style.top = `${ly}px`;
    };
    let dragI = -1;
    svg.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('.scan-handle');
      let i = g ? +g.dataset.i : -1;
      if (i < 0) { // nächstgelegene Ecke nehmen, wenn nah genug
        const r = svg.getBoundingClientRect();
        const px = e.clientX - r.left, py = e.clientY - r.top;
        let best = 1e9;
        cur.quad.forEach(([x, y], k) => { const d = Math.hypot(x * W - px, y * H - py); if (d < best) { best = d; i = k; } });
        if (best > 60) return;
      }
      dragI = i;
      svg.setPointerCapture(e.pointerId);
      e.preventDefault();
      showLoupe(i);
    });
    svg.addEventListener('pointermove', (e) => {
      if (dragI < 0) return;
      const r = svg.getBoundingClientRect();
      cur.quad[dragI] = [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
      draw();
      showLoupe(dragI);
    });
    const up = () => { dragI = -1; loupe.hidden = true; };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);

    const enhanceBox = h('input', { type: 'checkbox', checked: useEnhance, onchange: () => { useEnhance = enhanceBox.checked; settings.scanEnhance = useEnhance; saveSettings(); } });
    root.replaceChildren(
      h('div', { class: 'scan-top' },
        h('button', { class: 'btn small', onclick: cancel }, 'Abbrechen'),
        h('div', { class: 'scan-title' }, h('b', {}, `Seite ${pages.length + 1}`), h('small', {}, 'Die vier Punkte auf die Ecken des Notenblatts ziehen')),
        h('span', { class: 'scan-spacer' })),
      stage,
      h('div', { class: 'scan-bottom' },
        h('button', { class: 'btn', onclick: () => { cur.src = rotateCanvas(cur.src, 1); cur.quad = cur.quad.map(([x, y]) => [1 - y, x]); cur.quad = [cur.quad[3], cur.quad[0], cur.quad[1], cur.quad[2]]; edit(); } }, icon('rotate'), 'Drehen'),
        h('button', { class: 'btn', onclick: () => { cur.quad = [[0, 0], [1, 0], [1, 1], [0, 1]]; draw(); } }, 'Ganzes Foto'),
        h('label', { class: 'btn scan-toggle' }, enhanceBox, 'Scan-Optik'),
        h('button', { class: 'btn primary', onclick: accept }, icon('check'), 'Übernehmen')));
    requestAnimationFrame(layout);
    window.addEventListener('resize', layout);
    root._cleanup = () => window.removeEventListener('resize', layout);
  }

  async function accept() {
    root._cleanup?.();
    busy('Seite wird gerade gezogen …');
    await new Promise((r) => setTimeout(r, 30));
    try {
      const { src, quad } = cur;
      const q = quad.map(([x, y]) => [x * src.width, y * src.height]);
      let out = warpQuad(src, q);
      if (useEnhance) out = enhance(out);
      const blob = await new Promise((r) => out.toBlob(r, 'image/jpeg', 0.6));
      pages.push({ canvas: out, url: URL.createObjectURL(blob) });
      src.width = src.height = 0;
    } catch (e) {
      console.error(e);
      toast('Das Foto konnte nicht bearbeitet werden');
    }
    cur = null;
    nextPhoto();
  }

  function review() {
    if (!pages.length) { close(); return; }
    const titleInput = h('input', { value: title, autocomplete: 'off', oninput: () => { title = titleInput.value; } });
    const move = (i, d) => { const j = i + d; if (j < 0 || j >= pages.length) return; [pages[i], pages[j]] = [pages[j], pages[i]]; review(); };
    root.replaceChildren(
      h('div', { class: 'scan-top' },
        h('button', { class: 'btn small', onclick: cancel }, 'Abbrechen'),
        h('div', { class: 'scan-title' }, h('b', {}, pages.length === 1 ? '1 Seite' : `${pages.length} Seiten`), h('small', {}, 'Weitere Seiten fotografieren oder als Stück sichern')),
        h('span', { class: 'scan-spacer' })),
      h('div', { class: 'scan-pages' }, pages.map((p, i) => h('figure', { class: 'scan-page' },
        h('img', { src: p.url, alt: `Seite ${i + 1}` }),
        h('figcaption', {},
          h('button', { class: 'btn icon small', 'aria-label': 'Nach vorne', disabled: i === 0, onclick: () => move(i, -1) }, icon('back')),
          h('span', {}, `Seite ${i + 1}`),
          h('button', { class: 'btn icon small', 'aria-label': 'Nach hinten', disabled: i === pages.length - 1, onclick: () => move(i, 1) }, icon('chev')),
          h('button', { class: 'btn icon small danger', 'aria-label': 'Seite entfernen', onclick: () => { URL.revokeObjectURL(p.url); pages.splice(i, 1); review(); } }, icon('trash')))))),
      h('div', { class: 'scan-bottom scan-review' },
        h('div', { class: 'scan-more' },
          scanCapture('Weitere Seite fotografieren', '', addFiles),
          scanLibrary('Aus Fotos wählen', '', addFiles)),
        h('div', { class: 'scan-save' },
          h('label', { class: 'field' }, h('span', {}, 'Titel'), titleInput),
          h('button', { class: 'btn primary', onclick: save }, icon('check'), 'Als Stück sichern'))));
  }

  async function save() {
    busy('PDF wird erstellt …');
    try {
      const jpegs = [];
      for (const p of pages) jpegs.push(await canvasToJpeg(p.canvas, 0.82));
      const name = (title.trim() || 'Foto-Noten').replace(/[\\/:*?"<>|]/g, '-');
      const file = new File([makePdf(jpegs, name)], `${name}.pdf`, { type: 'application/pdf' });
      close();
      await importFiles([file]);
    } catch (e) {
      console.error(e);
      toast('PDF konnte nicht erstellt werden');
      review();
    }
  }

  nextPhoto();
}


/* ---------- Abgleich zwischen Geräten (Datei über iCloud Drive) ----------
   Jedes Stück wird geräteübergreifend über Dateiname + Größe erkannt (die IDs sind je Gerät verschieden).
   Geändert wird nach dem Prinzip „neuere Änderung gewinnt“ (Feld mod). Gelöschtes wird als Grabstein gemerkt. */
const SCORE_SYNC_FIELDS = ['title', 'composer', 'ref', 'instruments', 'genre', 'tags', 'keywords', 'rating', 'difficulty', 'inbox', 'group'];
const scoreSig = (s) => JSON.stringify(SCORE_SYNC_FIELDS.map((f) => s[f] ?? null));
const setSig = (sl) => JSON.stringify([sl.name, sl.items]);
const syncKey = (s) => `${normName(s.file || s.title)}|${s.size || 0}`;
{
  const rawPut = db.put;
  db.rawPut = rawPut;
  db.put = (store, v) => {
    if (store === 'scores') { const g = scoreSig(v); if (v.sig !== undefined && v.sig !== g) v.mod = Date.now(); v.sig = g; }
    else if (store === 'setlists') { const g = setSig(v); if (v.sig !== undefined && v.sig !== g) v.mod = Date.now(); v.sig = g; if (!v.sid) v.sid = uid(); }
    else if (store === 'annos') v.mod = Date.now();
    if (store !== 'files') notifyChange();
    return rawPut(store, v);
  };
}
// Änderungen an die iPad-App melden (gebündelt), damit sie den iCloud-Abgleich anstoßen kann
const changeListeners = [];
let changeTimer = null;
function notifyChange() {
  if (!changeListeners.length) return;
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => changeListeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } }), 3000);
}
// Ausgangsstand festhalten, damit Änderungen danach erkannt werden
async function syncBaseline() {
  for (const s of scores) if (s.sig === undefined) { s.sig = scoreSig(s); await db.rawPut('scores', s); }
  for (const sl of setlists) if (sl.sig === undefined || !sl.sid) { sl.sig = setSig(sl); sl.sid = sl.sid || uid(); await db.rawPut('setlists', sl); }
  if (!settings.syncSince) { settings.syncSince = Date.now(); saveSettings(); }
}
function tombs() { try { return JSON.parse(localStorage.getItem('nr-tomb') || '[]'); } catch { return []; } }
function addTomb(k, id) {
  const list = tombs().filter((t) => !(t.k === k && t.id === id));
  list.push({ k, id, at: Date.now() });
  try { localStorage.setItem('nr-tomb', JSON.stringify(list.slice(-3000))); } catch { /* voll */ }
}

// Abgleich-Dateien bauen (auch für die iPad-App, die sie selbst in iCloud ablegt)
async function buildSyncFiles({ allPdf = false, since, onProgress, mark = true, limitMb, pdfIds } = {}) {
  const from = since ?? (settings.syncLastExport || settings.syncSince || Date.now());
  const pick = Array.isArray(pdfIds) ? new Set(pdfIds) : null;
  const withPdf = pick ? scores.filter((s) => pick.has(s.id)) : allPdf ? scores : scores.filter((s) => !s.syncedIn && (s.added || 0) > from);
  const keyById = new Map(scores.map((s) => [s.id, syncKey(s)]));
  const outScores = scores.map((s) => {
    const o = { k: keyById.get(s.id), mod: s.mod || 0, file: s.file || '', size: s.size || 0, pages: s.pages, added: s.added };
    for (const f of SCORE_SYNC_FIELDS) o[f] = s[f] ?? null;
    return o;
  });
  const outSets = setlists.map((sl) => ({ sid: sl.sid, name: sl.name, items: sl.items.map((id) => (isPh(id) ? id : keyById.get(id))).filter(Boolean), mod: sl.mod || 0, created: sl.created }));
  const outAnnos = [];
  for (const a of await db.all('annos')) {
    if (!a.strokes?.length) continue;
    const [id, page] = a.key.split('|');
    const k = keyById.get(id);
    if (k) outAnnos.push({ k, p: +page, strokes: a.strokes, mod: a.mod || 0 });
  }
  const outTombs = tombs().map((t) => {
    if (t.k !== 'anno') return t;
    const [id, page] = t.id.split('|');
    return keyById.has(id) ? { k: 'anno', id: `${keyById.get(id)}#${page}`, at: t.at } : null;
  }).filter(Boolean);
  const exported = Date.now();
  const head = JSON.stringify({ app: 'Notenreader', type: 'sync', format: 1, device: settings.deviceName || '', exported, scores: outScores, setlists: outSets, annos: outAnnos, tombs: outTombs }).slice(0, -1);
  const d = new Date(exported);
  const pad = (n) => String(n).padStart(2, '0');
  const base = `Notenreader-Abgleich ${(settings.deviceName || 'iPad').replace(/[\\/:*?"<>|]/g, '-')} ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}`;
  // Große Mengen in mehrere Dateien teilen: jede Datei ist für sich vollständig lesbar
  const LIMIT = (limitMb || window.__syncLimitMb || 40) * 1048576;
  const chunks = [[]];
  let cur = 0;
  for (const s of withPdf) {
    const sz = s.size || 0;
    if (cur && cur + sz > LIMIT) { chunks.push([]); cur = 0; }
    chunks[chunks.length - 1].push(s); cur += sz;
  }
  const out = [];
  let done = 0;
  for (const [ci, list] of chunks.entries()) {
    const parts = [head, `,"part":${ci + 1},"parts":${chunks.length},"files":[`];
    let first = true;
    for (const s of list) {
      onProgress?.(done++, withPdf.length, s.title);
      const f = await db.get('files', s.id);
      if (!f) continue;
      const b64 = await blobToBase64(new Blob([f.data], { type: 'application/pdf' }));
      parts.push(`${first ? '' : ','}{"k":${JSON.stringify(keyById.get(s.id))},"thumb":${JSON.stringify(s.thumb || '')},"data":"${b64}"}`);
      first = false;
    }
    parts.push(']}');
    const name = chunks.length > 1 ? `${base} Teil ${String(ci + 1).padStart(2, '0')} von ${chunks.length}.json` : `${base}.json`;
    out.push(new File(parts, name, { type: 'application/json' }));
  }
  if (mark) { settings.syncLastExport = exported; saveSettings(); }
  return { files: out, exported };
}

async function exportSync() {
  const since = settings.syncLastExport || settings.syncSince || Date.now();
  const fresh = scores.filter((s) => !s.syncedIn && (s.added || 0) > since);
  const allPdf = h('input', { type: 'checkbox' });
  const devName = h('input', { value: settings.deviceName || '', placeholder: 'z. B. iPad Jörg', autocomplete: 'off' });
  const freshMb = fresh.reduce((a, s) => a + (s.size || 0), 0) / 1048576;
  const ok = await dialog({
    title: 'Abgleich exportieren',
    body: [
      h('p', { class: 'note' }, 'Schreibt alle Tags, Anmerkungen und Setlists in eine Datei. Neue Noten seit dem letzten Abgleich kommen als PDF mit. Sichere die Datei in iCloud Drive und lies sie auf dem anderen iPad unter Einstellungen → „Abgleich einlesen“ ein.'),
      field('Name dieses Geräts', devName),
      h('p', {}, fresh.length ? `${fresh.length} neue ${fresh.length === 1 ? 'Stück' : 'Stücke'} mit PDF (${freshMb.toFixed(1)} MB)` : 'Keine neuen Stücke seit dem letzten Abgleich.'),
      h('label', { class: 'check-row' }, allPdf, h('span', {}, `Alle PDFs mitnehmen (${(scores.reduce((a, s) => a + (s.size || 0), 0) / 1048576).toFixed(0)} MB, nur nötig, wenn das andere Gerät noch gar keine Noten hat)`)),
    ],
    actions: [{ label: 'Abbrechen', value: null }, { label: 'Exportieren', value: 'ok', primary: true }],
  });
  if (ok !== 'ok') return;
  settings.deviceName = devName.value.trim(); saveSettings();
  showProgress(0, 0); $('#progress-text').textContent = 'Abgleich wird erstellt …';
  try {
    const { files: out } = await buildSyncFiles({ allPdf: allPdf.checked, onProgress: showProgress });
    hideProgress();
    await deliverFiles(out, 'Abgleich fertig', out.length > 1
      ? 'Im Teilen-Menü „In Dateien sichern“ wählen und einen Ordner in iCloud Drive nehmen. Auf dem anderen Gerät bei „Abgleich einlesen“ alle Teile auf einmal auswählen.'
      : 'Im Teilen-Menü „In Dateien sichern“ wählen und in iCloud Drive ablegen. Auf dem anderen Gerät unter Einstellungen → „Abgleich einlesen“.');
  } catch (e) {
    console.error(e);
    hideProgress();
    toast('Abgleich konnte nicht erstellt werden');
  }
}

async function importSync(data, { quiet = false } = {}) {
  const stats = { changed: 0, added: 0, removed: 0, annos: 0, sets: 0, missing: 0 };
  const byKey = new Map(scores.map((s) => [syncKey(s), s]));
  const files = new Map((data.files || []).map((f) => [f.k, f]));
  showProgress(0, 0); $('#progress-text').textContent = 'Abgleich wird eingelesen …';
  try {
    // Stücke
    const remoteScores = data.scores || [];
    for (const [i, r] of remoteScores.entries()) {
      let s = byKey.get(r.k);
      if (!s) {
        const f = files.get(r.k);
        if (!f) { stats.missing++; continue; }
        if (tombs().some((t) => t.k === 'score' && t.id === r.k && t.at >= (r.mod || 0))) continue;
        showProgress(i, remoteScores.length, r.title);
        const bin = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
        const id = uid();
        let thumb = f.thumb || '', pages = r.pages || 1;
        if (!thumb) {
          const doc = await pdfjsLib.getDocument({ data: bin.slice() }).promise;
          try { thumb = await renderThumb(doc); pages = doc.numPages; } finally { doc.destroy(); }
        }
        await db.put('files', { id, data: bin.buffer });
        s = { id, file: r.file, size: r.size, pages, added: r.added || Date.now(), opened: 0, lastPage: 1, thumb, syncedIn: true };
        for (const fld of SCORE_SYNC_FIELDS) s[fld] = r[fld];
        if (!Array.isArray(s.instruments)) s.instruments = [];
        if (!Array.isArray(s.tags)) s.tags = [];
        s.genre = s.genre || '';
        s.mod = r.mod || 0; s.sig = scoreSig(s);
        await db.rawPut('scores', s);
        scores.push(s); byKey.set(r.k, s);
        stats.added++;
        continue;
      }
      if ((r.mod || 0) > (s.mod || 0) && scoreSig(r) !== scoreSig(s)) {
        for (const fld of SCORE_SYNC_FIELDS) s[fld] = r[fld];
        if (!Array.isArray(s.instruments)) s.instruments = [];
        if (!Array.isArray(s.tags)) s.tags = [];
        s.genre = s.genre || '';
        s.mod = r.mod; s.sig = scoreSig(s);
        await db.rawPut('scores', s);
        stats.changed++;
      }
      // PDF kommt in einem späteren Teil nach: fehlende Datei ergänzen
      const f = files.get(r.k);
      if (f && !(await db.get('files', s.id))) {
        await db.put('files', { id: s.id, data: Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)).buffer });
        if (f.thumb && !s.thumb) { s.thumb = f.thumb; await db.rawPut('scores', s); }
        stats.changed++;
      }
    }
    // Anmerkungen
    for (const a of data.annos || []) {
      const s = byKey.get(a.k);
      if (!s) continue;
      const key = `${s.id}|${a.p}`;
      const local = await db.get('annos', key);
      if (local && (local.mod || 0) >= (a.mod || 0)) continue;
      const rec = { ...(local || {}), key, strokes: a.strokes, mod: a.mod || 0 };
      await db.rawPut('annos', rec);
      stats.annos++;
    }
    // Gelöschtes
    for (const t of data.tombs || []) {
      if (t.k === 'score') {
        const s = byKey.get(t.id);
        if (s && (s.mod || 0) <= t.at && (s.added || 0) <= t.at) {
          await db.del('scores', s.id); await db.del('files', s.id); await db.del('files', 'audio|' + s.id); await db.delPrefix('annos', s.id + '|');
          scores = scores.filter((x) => x !== s); byKey.delete(t.id);
          for (const sl of setlists) if (sl.items.includes(s.id)) { sl.items = sl.items.filter((x) => x !== s.id); await db.put('setlists', sl); }
          stats.removed++;
        }
      } else if (t.k === 'anno') {
        const cut = t.id.lastIndexOf('#');
        const s = byKey.get(t.id.slice(0, cut));
        if (!s) continue;
        const key = `${s.id}|${t.id.slice(cut + 1)}`;
        const local = await db.get('annos', key);
        if (local?.strokes?.length && (local.mod || 0) <= t.at) {
          if (local.img) await db.rawPut('annos', { ...local, strokes: [], mod: t.at }); else await db.del('annos', key);
          stats.annos++;
        }
      } else if (t.k === 'set') {
        const sl = setlists.find((x) => x.sid === t.id);
        if (sl && (sl.mod || 0) <= t.at) { await db.del('setlists', sl.id); setlists = setlists.filter((x) => x !== sl); stats.sets++; }
      }
    }
    // Setlists
    for (const r of data.setlists || []) {
      if (tombs().some((t) => t.k === 'set' && t.id === r.sid && t.at >= (r.mod || 0))) continue;
      let sl = setlists.find((x) => x.sid === r.sid) || setlists.find((x) => x.name.toLowerCase() === String(r.name).toLowerCase());
      const items = r.items.map((k) => (isPh(k) ? k : byKey.get(k)?.id)).filter(Boolean);
      if (!sl) {
        sl = { id: uid(), sid: r.sid, name: r.name, items, created: r.created || Date.now(), mod: r.mod || 0 };
        sl.sig = setSig(sl);
        await db.rawPut('setlists', sl); setlists.push(sl); stats.sets++;
      } else if ((r.mod || 0) > (sl.mod || 0)) {
        sl.sid = r.sid; sl.name = r.name; sl.items = items; sl.mod = r.mod; sl.sig = setSig(sl);
        await db.rawPut('setlists', sl); stats.sets++;
      } else if (sl.sid === r.sid && (r.mod || 0) === (sl.mod || 0) && items.length > sl.items.length) {
        // Teil-Dateien: Stücke, die erst mit einem späteren Teil ankommen, nachtragen
        sl.items = items; sl.sig = setSig(sl);
        await db.rawPut('setlists', sl);
      } else if (sl.sid !== r.sid && (r.mod || 0) === 0 && (sl.mod || 0) === 0) {
        // gleiche Setlist aus forScore auf beiden Geräten: gemeinsame Kennung übernehmen
        sl.sid = r.sid; await db.rawPut('setlists', sl);
      }
    }
  } finally { hideProgress(); }
  renderLibrary(); renderSetlists();
  if (state.tab === 'inbox') renderInbox();
  if (quiet) return stats;
  await showSyncSummary(stats, data);
  return stats;
}
async function showSyncSummary(stats, data) {
  const parts = [];
  if (stats.added) parts.push(`${stats.added} neue Stücke`);
  if (stats.changed) parts.push(`${stats.changed} Stücke geändert`);
  if (stats.annos) parts.push(`${stats.annos} Seiten mit Anmerkungen`);
  if (stats.sets) parts.push(`${stats.sets} Setlists`);
  if (stats.removed) parts.push(`${stats.removed} gelöscht`);
  await dialog({
    title: 'Abgleich eingelesen',
    body: [
      h('p', {}, parts.length ? `Übernommen: ${parts.join(', ')}.` : 'Alles war schon auf dem neuesten Stand.'),
      data.device ? h('p', { class: 'note' }, `Von: ${data.device}, ${new Date(data.exported).toLocaleString('de-DE')}`) : null,
      stats.missing ? h('p', { class: 'note' }, `${stats.missing} Stücke gibt es auf dem anderen Gerät, hier aber nicht, und ihr PDF war nicht in der Datei. Dort beim Export „Alle PDFs mitnehmen“ wählen, falls du sie hier brauchst.`) : null,
    ],
    actions: [{ label: 'OK', value: null, primary: true }],
  });
}

/* ---------- Eingang: neue Noten verschlagworten ---------- */
// Ein Stück gehört in den Eingang, wenn es frisch importiert und noch nicht bestätigt wurde
// oder wenn es weder Instrument noch Genre noch Tags hat.
function needsTagging(s) {
  if (s.inbox === true) return true;
  if (s.inbox === false) return false;
  return !(s.instruments || []).length && !s.genre && !(s.tags || []).length;
}
const inboxList = () => scores.filter(needsTagging).sort((a, b) => (a.added || 0) - (b.added || 0));

function updateInboxBadge() {
  const n = inboxList().length;
  const b = $('#inbox-count');
  b.textContent = n;
  b.hidden = !n;
}

const previewCache = new Map(); // id -> objectURL der großen Vorschau
async function renderPreview(id) {
  if (previewCache.has(id)) return previewCache.get(id);
  const f = await db.get('files', id);
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(f.data.slice(0)) }).promise;
  try {
    const page = await doc.getPage(1);
    const vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 1100 / vp1.width });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    c.width = c.height = 0;
    const url = URL.createObjectURL(blob);
    previewCache.set(id, url);
    if (previewCache.size > 12) { const [k, u] = previewCache.entries().next().value; URL.revokeObjectURL(u); previewCache.delete(k); }
    return url;
  } finally { doc.destroy(); }
}

// Chip-Auswahl: mehrere (Instrument, Tags) oder genau einen Wert (Genre), plus Freitext für Neues
function chipPicker({ values, selected, single = false, placeholder }) {
  let sel = [...selected];
  const all = [...values];
  for (const v of sel) if (!all.some((x) => x.toLowerCase() === v.toLowerCase())) all.push(v);
  const wrap = h('div', { class: 'chip-picker' });
  const chips = h('div', { class: 'chips' });
  const input = h('input', { class: 'chip-input', placeholder, autocomplete: 'off', enterkeyhint: 'done' });
  const has = (v) => sel.some((x) => x.toLowerCase() === v.toLowerCase());
  const draw = () => {
    chips.replaceChildren(...all.map((v) => h('button', {
      type: 'button', class: `chip${has(v) ? ' on' : ''}`,
      onclick: () => {
        if (single) sel = has(v) ? [] : [v];
        else sel = has(v) ? sel.filter((x) => x.toLowerCase() !== v.toLowerCase()) : [...sel, v];
        draw();
      },
    }, v)));
  };
  const addTyped = () => {
    const vals = single ? [input.value.trim()].filter(Boolean) : splitList(input.value);
    if (!vals.length) return false;
    for (const v of vals) {
      if (!all.some((x) => x.toLowerCase() === v.toLowerCase())) all.push(v);
      if (single) sel = [v]; else if (!has(v)) sel.push(v);
    }
    input.value = '';
    draw();
    return true;
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' || (e.key === ',' && !single)) { if (addTyped()) e.preventDefault(); } });
  input.addEventListener('blur', addTyped);
  draw();
  wrap.append(chips, input);
  wrap.value = () => { addTyped(); return sel; };
  return wrap;
}

let inboxIndex = 0;
function renderInbox() {
  const root = $('#view-inbox');
  const list = inboxList();
  updateInboxBadge();
  const dropBox = h('div', { class: 'inbox-drop' },
    h('div', {}, h('b', {}, 'Neue Noten hinzufügen'),
      h('div', { class: 'note' }, 'PDF-Anhänge aus der Mail hierher ziehen, oder auf dem iPad/iPhone zuerst in „Dateien“ sichern und dann importieren.')),
    h('div', { class: 'inbox-picks' },
      scanCapture('Fotografieren', '', (f) => scanFlow(f)),
      pickOption({ iconName: 'plus', title: 'PDFs wählen', sub: '', accept: 'application/pdf,.pdf', multiple: true, onFiles: (f) => importFiles(f) }),
      h('button', { class: 'btn pick', type: 'button', onclick: importMenu }, icon('more'),
        h('span', {}, h('b', {}, 'Weitere Wege'), h('small', { class: 'sub' }, '')))));
  if (!list.length) {
    root.replaceChildren(dropBox, h('div', { class: 'empty' }, h('div', { class: 'empty-art' }, '✓'), h('h2', {}, 'Alles verschlagwortet'),
      h('p', {}, 'Neue Noten ohne Instrument, Genre oder Tags erscheinen hier automatisch.')));
    return;
  }
  if (inboxIndex >= list.length) inboxIndex = 0;
  const s = list[inboxIndex];

  const title = h('input', { value: s.title, autocomplete: 'off' });
  const ref = h('input', { value: s.ref || '', autocomplete: 'off', placeholder: nextRef() });
  const composer = h('input', { value: s.composer || '', autocomplete: 'off', list: 'dl-inbox-composer' });
  const keywords = h('input', { value: s.keywords || '', autocomplete: 'off', placeholder: 'weitere Begriffe für die Suche' });
  const inst = chipPicker({ values: allValues('instruments'), selected: s.instruments || [], placeholder: 'Neues Instrument eingeben …' });
  const genre = chipPicker({ values: allValues('genre'), selected: s.genre ? [s.genre] : [], single: true, placeholder: 'Neues Genre eingeben …' });
  const tags = chipPicker({ values: allValues('tags'), selected: s.tags || [], placeholder: 'Neuen Tag eingeben …' });
  const composers = [...new Set(scores.map((x) => x.composer).filter(Boolean))].sort(collator.compare);
  const img = h('img', { alt: `Erste Seite von ${s.title}`, src: s.thumb || '' });
  renderPreview(s.id).then((u) => { img.src = u; }).catch(() => {});

  const save = async (advance) => {
    const newRef = ref.value.trim() || nextRef();
    const clash = newRef !== (s.ref || "") && refConflict(newRef, s.id);
    if (clash && !await confirmDialog('ID schon vergeben', `Die ID ${newRef} hat bereits „${clash.title}“. Trotzdem sichern?`, 'Trotzdem sichern')) return;
    s.title = title.value.trim() || s.title;
    s.ref = newRef;
    s.composer = composer.value.trim();
    s.instruments = inst.value();
    s.genre = genre.value()[0] || '';
    s.tags = tags.value();
    s.keywords = keywords.value.trim();
    s.inbox = false;
    await db.put('scores', s);
    toast(`„${s.title}“ gesichert`);
    if (!advance) inboxIndex = Math.max(0, inboxIndex);
    renderInbox(); renderLibrary();
    window.scrollTo(0, 0);
  };

  const thumbs = h('div', { class: 'inbox-strip' }, list.map((x, i) => h('button', {
    class: `inbox-thumb${i === inboxIndex ? ' current' : ''}`, title: x.title,
    onclick: () => { inboxIndex = i; renderInbox(); },
  }, x.thumb ? h('img', { src: x.thumb, alt: '' }) : null, h('span', {}, x.title))));

  root.replaceChildren(
    dropBox,
    h('div', { class: 'inbox-head' },
      h('h2', {}, `Zu verschlagworten: ${list.length}`),
      h('span', { class: 'note' }, `Stück ${inboxIndex + 1} von ${list.length}`)),
    thumbs,
    h('div', { class: 'inbox-main' },
      h('div', { class: 'inbox-preview' },
        h('button', { class: 'preview-btn', title: 'Im Lesemodus öffnen', onclick: () => openReader([s.id], 0) }, img),
        h('div', { class: 'note' }, `${s.pages} ${s.pages === 1 ? 'Seite' : 'Seiten'}${s.file ? ' · ' + s.file : ''}`),
        h('button', { type: 'button', class: 'btn small', onclick: () => cropEditor(s, 1) }, icon('crop'), s.cropBox ? 'Zuschnitt ändern' : 'Zuschneiden')),
      h('form', { class: 'inbox-form', onsubmit: (e) => { e.preventDefault(); save(true); } },
        field('Titel', title),
        h('div', { class: 'field-row' }, field('ID', ref), field('Komponist', composer)),
        h('div', { class: 'field' }, h('span', {}, 'Instrument(e)'), inst),
        h('div', { class: 'field' }, h('span', {}, 'Genre'), genre),
        h('div', { class: 'field' }, h('span', {}, 'Tags'), tags),
        field('Suchbegriffe', keywords),
        datalist('dl-inbox-composer', composers),
        h('div', { class: 'inbox-actions' },
          h('button', { type: 'submit', class: 'btn primary' }, icon('check'), 'Sichern & weiter'),
          h('button', { type: 'button', class: 'btn', onclick: () => { inboxIndex = (inboxIndex + 1) % list.length; renderInbox(); } }, 'Überspringen'),
          h('button', { type: 'button', class: 'btn ghost danger', onclick: async () => { await deleteScore(s); renderInbox(); } }, icon('trash'), 'Löschen')))),
  );
}

// Schon verschlagwortete Stücke zum Überarbeiten in den Eingang legen (Werte bleiben vorausgefüllt)
async function sendToInbox(ids) {
  const list = ids.map(scoreById).filter(Boolean);
  if (!list.length) return;
  for (const s of list) { s.inbox = true; await db.put('scores', s); }
  if (state.selecting) setSelecting(false);
  setTab('inbox');
  const idx = inboxList().findIndex((x) => x.id === list[0].id);
  if (idx >= 0) { inboxIndex = idx; renderInbox(); }
  toast(list.length === 1 ? 'Im Eingang zum Neu-Taggen' : `${list.length} Stücke im Eingang zum Neu-Taggen`);
}

/* ---------- Tabs ---------- */
function setTab(tab) {
  if (tab === 'setlists') tab = 'library'; // 1.45: Setlists nur noch in der Leseansicht
  state.tab = tab;
  for (const b of $$('.tabs button')) b.classList.toggle('active', b.dataset.tab === tab);
  $('#view-library').hidden = tab !== 'library';
  $('#view-setlists').hidden = tab !== 'setlists';
  $('#view-inbox').hidden = tab !== 'inbox';
  if (tab === 'setlists') renderSetlists();
  if (tab === 'inbox') { inboxIndex = 0; renderInbox(); }
  renderResumeBar();
  renderSide();
  window.scrollTo(0, 0);
}

/* ---------- Start ---------- */
function bindUI() {
  hydrateIcons();
  $('#app-version').textContent = `Version ${APP_VERSION}`;
  for (const b of $$('.tabs button')) b.addEventListener('click', () => setTab(b.dataset.tab));
  const fileInput = $('#file-input');
  $('#btn-import-empty').addEventListener('click', importMenu);
  for (const inp of [fileInput, $('#folder-input'), $('#table-input'), $('#fs-input')]) {
    inp.addEventListener('change', () => { const f = [...(inp.files || [])]; inp.value = ''; if (f.length) importFiles(f); });
  }
  $('#progress-cancel').addEventListener('click', () => { importCancel = true; $('#progress-text').textContent = 'Wird abgebrochen …'; });
  $('#backup-input').addEventListener('change', (e) => { const f = e.target.files?.[0]; if (f) importBackup(f).finally(() => { e.target.value = ''; }); });
  $('#btn-settings').addEventListener('click', () => {
    openSettings().catch((e) => { console.error(e); toast('Einstellungen: ' + (e?.message || e), 6000); });
  });
  $('#btn-select').addEventListener('click', () => setSelecting(!state.selecting));
  $('#sel-done').addEventListener('click', () => setSelecting(false));
  $('#sel-all').addEventListener('click', () => {
    const list = filteredScores();
    if (list.every((s) => state.selected.has(s.id))) state.selected.clear();
    else list.forEach((s) => state.selected.add(s.id));
    renderLibrary();
  });
  $('#sel-tag').addEventListener('click', () => bulkTagDialog([...state.selected]));
  $('#sel-setlist').addEventListener('click', () => addToSetlistDialog([...state.selected]));
  $('#sel-inbox').addEventListener('click', () => sendToInbox([...state.selected]));
  const search = $('#search');
  let searchTimer = null;
  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = search.value;
      // Suchen zeigt immer Noten (aus Eingang/Setlists heraus), in Komponisten usw. wird die Liste gefiltert
      if (state.tab !== 'library') setTab('library');
      if (state.lib === 'setlists' || state.lib === 'recent') state.lib = 'all';
      renderLibrary(); window.scrollTo(0, 0);
    }, scores.length > 200 ? 150 : 0);
  });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') search.blur(); });
  $('#btn-side').addEventListener('click', () => {
    if (isWideSide()) { settings.sideHidden = !settings.sideHidden; saveSettings(); document.body.classList.toggle('side-collapsed', !!settings.sideHidden); }
    else sideOpen(!document.body.classList.contains('side-open'));
  });
  document.body.classList.toggle('side-collapsed', !!settings.sideHidden);
  $('#side-backdrop').addEventListener('click', () => sideOpen(false));
  addEventListener('resize', () => { if (isWideSide()) sideOpen(false); });
  $('#lib-clear').addEventListener('click', () => goLib(state.lib === 'recent' ? 'recent' : 'all'));
  for (const b of $$('#view-toggle button')) b.addEventListener('click', () => { settings.libView = b.dataset.view; saveSettings(); renderLibrary(); });
  bindAzBar();
  const topbar = $('.topbar');
  const setTopH = () => document.documentElement.style.setProperty('--topbar-h', `${topbar.offsetHeight}px`);
  setTopH();
  if (window.ResizeObserver) new ResizeObserver(setTopH).observe(topbar);
  // 1.46.1: Suche, Filter und Anzahl bleiben beim Blättern stehen (Jörgs Wunsch)
  const libHead = $('#lib-head');
  const setHeadH = () => document.documentElement.style.setProperty('--libhead-h', `${libHead.offsetHeight}px`);
  setHeadH();
  if (window.ResizeObserver) new ResizeObserver(setHeadH).observe(libHead);
  const sort = $('#sort');
  sort.value = settings.sort;
  sort.addEventListener('change', () => { settings.sort = sort.value; saveSettings(); renderLibrary(); });

  // Ziehen & Ablegen (Mac / PC)
  let dragDepth = 0;
  const dropOverlay = $('#drop-overlay');
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragenter', (e) => { if (!hasFiles(e) || !$('#reader').hidden) return; dragDepth++; dropOverlay.hidden = false; });
  document.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) dropOverlay.hidden = true; });
  document.addEventListener('dragover', (e) => { if ($('#reader').hidden && hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  document.addEventListener('drop', (e) => {
    dragDepth = 0; dropOverlay.hidden = true;
    if (!$('#reader').hidden) return;
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    if ($('#dlg').open) $('#dlg').closeWith(null);
    importFiles(files);
  });

  // Leseansicht
  const stage = $('#stage');
  stage.addEventListener('pointerdown', onStageDown);
  stage.addEventListener('pointermove', onDrawMove);
  stage.addEventListener('pointermove', longPressMove);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  stage.addEventListener('pointerup', onStageUp);
  stage.addEventListener('pointercancel', (e) => { clearTimeout(longPress.timer); if (drawing) onDrawUp(e); gesture = null; });
  stage.addEventListener('touchmove', (e) => { if (R.annotate && drawing) e.preventDefault(); }, { passive: false });
  $('#r-back').addEventListener('click', closeReader);
  $('#r-view').addEventListener('click', chooseView);
  $('#r-crop').addEventListener('click', () => { showChrome(true, false); cropEditor(R.score, R.page); });
  $('#r-annotate').addEventListener('click', () => setAnnotate(!R.annotate));
  initLockButton();
  $('#r-parts').addEventListener('click', chooseParts);
  $('#r-night').addEventListener('click', () => { settings.night = nightOn() ? 'off' : 'on'; saveSettings(); applyNight(); });
  applyNight();
  practice = initPractice({
    h, icon, settings, saveSettings, toast,
    getScore: () => (!$('#reader').hidden && R.score) || null,
    getScores: () => scores,
    saveScore: (sc) => db.put('scores', sc),
    db,
    share: (files) => deliverFiles(files, 'Aufnahme', 'Im Teilen-Menü z. B. „In Dateien sichern“ wählen oder sie per Nachricht verschicken.'),
  });
  $('#r-practice').addEventListener('click', () => practice.toggleTools());
  $('#btn-practice').addEventListener('click', () => practice.toggleTools());
  $('#r-music').addEventListener('click', () => practice.toggleMusic());
  $('#btn-music').addEventListener('click', () => practice.toggleMusic());
  $('#r-ueben').addEventListener('click', () => practice.toggleUeben());
  $('#btn-ueben').addEventListener('click', () => practice.toggleUeben());
  $('#a-done').addEventListener('click', () => setAnnotate(false));
  $('#a-undo').addEventListener('click', undoAnno);
  $('#a-redo').addEventListener('click', redoAnno);
  $('#a-cancel').addEventListener('click', cancelAnnotate);
  $('#a-prev').addEventListener('click', () => goPrev());
  $('#a-next').addEventListener('click', () => goNext());
  $('#r-lib').addEventListener('click', () => togglePanel('lib'));
  // 2.2: direkter Weg zur Hauptseite (springt zum Stück) und zurück über „Weiterspielen“
  $('#r-home').addEventListener('click', () => { closePanel(); showInLibrary(R.score); });
  $('#resume-bar').addEventListener('click', (e) => {
    if (e.target.closest('.rb-x')) { state.resumeHidden = state.lastRead?.id; renderResumeBar(); return; }
    resumeLastRead();
  });
  $('#r-sets').addEventListener('click', () => togglePanel('sets'));
  for (const k of ['marks', 'sync', 'more', 'tools', 'search']) $(PANEL_BTNS[k]).addEventListener('click', () => togglePanel(k));
  $('#r-gear').addEventListener('click', () => { closePanel(); chooseView(); });
  // Tipp auf den Titel oben: Titel und Schlagwörter bearbeiten (wie forScore)
  { const t = $('.fs-pill .r-title'); t.setAttribute('role', 'button'); t.setAttribute('aria-label', 'Titel und Schlagwörter bearbeiten');
    t.addEventListener('click', (e) => { e.stopPropagation(); if ($('#reader').classList.contains('locked') || !R.score) return; closePanel(); editScore(R.score); }); }
  addEventListener('resize', () => { if (panelKind) closePanel(); });
  $('#reader').addEventListener('pointerdown', (e) => { if (panelKind && !e.target.closest('#r-panel, #dlg, ' + Object.values(PANEL_BTNS).join(', '))) closePanel(); }, true);
  $('#a-clear').addEventListener('click', clearPageAnnos);
  $('#a-delete').addEventListener('click', deleteSelected);
  $('#a-ruler').addEventListener('click', () => toggleRuler());
  {
    const ci = $('#a-color-in');
    const sync = () => { const c = R.tool === 'hl' ? R.hlColor : R.color; if (/^#[0-9a-f]{6}$/i.test(c)) ci.value = c; };
    ci.addEventListener('focus', sync);
    const apply = () => {
      const c = ci.value.toLowerCase();
      if (R.tool === 'hl') { R.hlColor = c; settings.hlColor = c; }
      else { if (R.tool !== 'pen') R.tool = 'pen'; R.color = c; settings.penColor = c; }
      saveSettings(); selectItem(null); updateToolUI(); renderPenPop();
    };
    ci.addEventListener('input', apply);
    ci.addEventListener('change', apply);
  }
  initTextBar();
  initGroupBar();
  initTextStyle();
  initPenPop();
  $('#a-presets').addEventListener('click', () => { settings.showPresets = !settings.showPresets; presetEdit = false; saveSettings(); updateToolUI(); });
  if (settings.showPresets && !settings.presetsV2) { settings.showPresets = false; } settings.presetsV2 = true;
  initRuler();
  $('#a-retouch').addEventListener('click', () => {
    if (!RETOUCH_TOOLS.includes(R.tool)) R.tool = settings.retouchTool || 'line';
    selectItem(null); updateToolUI();
  });
  for (const b of $$('#retouch-bar .tool')) b.addEventListener('click', () => { R.tool = b.dataset.rt; settings.retouchTool = R.tool; saveSettings(); selectItem(null); updateToolUI(); });
  buildStampBar();
  document.fonts?.load(`40px ${STAMP_FONT}`).then(() => { for (const w of $$('#pages .page')) if (w.view) paintAnnos(w.view); }).catch(() => {});
  for (const b of $$('#anno-bar .tool[data-tool]')) {
    b.addEventListener('click', () => { const again = R.tool === b.dataset.tool && ['pen', 'hl'].includes(R.tool); R.tool = b.dataset.tool; R.presetText = null; if (again) { if ($('#pen-pop').hidden) openPenPop(); else closePenPop(); return; } if (b.dataset.color && R.tool === 'pen') { R.color = b.dataset.color; settings.penColor = R.color; saveSettings(); } if (!['select', 'stamp', 'text', 'rect', 'link'].includes(R.tool)) selectItem(null); updateToolUI(); if (R.tool === 'text') $('#a-text-in').focus(); });
  }
  for (const b of $$('#anno-bar .tool[data-size]')) {
    b.addEventListener('click', () => { settings.penSize = +b.dataset.size; if (settings.penW) settings.penW = { ...settings.penW, [R.tool === 'hl' ? 'hl' : 'pen']: null }; saveSettings(); updateToolUI(); renderPenPop(); });
  }
  const slider = $('#r-slider');
  slider.addEventListener('input', () => { $('#r-page').textContent = `${slider.value} / ${slider.max}`; showChrome(true); showSliderPreview(+slider.value); });
  slider.addEventListener('pointerup', hideSliderPreview);
  slider.addEventListener('change', () => {
    hideSliderPreview();
    let p = +slider.value;
    if (isTwoUp() && p % 2 === 0) p -= 1;
    R.page = Math.max(1, p); renderSpread();
  });
  $('#sl-prev').addEventListener('click', () => gotoScore(-1));
  $('#sl-next').addEventListener('click', () => gotoScore(1));
  for (const bar of ['#reader-top', '#reader-bottom']) {
    $(bar).addEventListener('pointerdown', () => showChrome(true));
  }

  // Installationshinweis für iPhone/iPad in Safari
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && !standalone && !settings.hintClosed) $('#install-hint').hidden = false;
  $('#install-hint-close').addEventListener('click', () => { settings.hintClosed = true; saveSettings(); $('#install-hint').hidden = true; });
}

let markReady;
const appReady = new Promise((r) => { markReady = r; });
async function main() {
  bindUI();
  try {
    await loadData();
  } catch (e) {
    console.error(e);
    toast('Speicher nicht verfügbar. Ist privates Surfen aktiv?', 8000);
  }
  markReady(true);
  renderLibrary();
  // Wie forScore: beim Start gleich im zuletzt gespielten Stück
  const last = settings.last;
  if (settings.resume !== false && last && scoreById(last.id)) {
    const sl = last.sl && setlists.find((x) => x.id === last.sl);
    const ids = sl ? sl.items.filter((x) => scoreById(x)) : [];
    const qi = sl ? ids.indexOf(last.id) : -1;
    if (sl && qi >= 0) openReader(ids, qi, { setlist: sl }); else openReader([last.id], 0);
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker:', e));
    // Neue Version übernommen: einmal neu laden, damit sie sofort aktiv ist
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && $('#reader').hidden && !$('#dlg').open && $('#progress').hidden) location.reload(); });
  }
}
main();

// Für Tests im Browser
window.__notenreader = { deliver: (f, t, h) => deliverFiles(f, t, h), importFiles, R, settings, exportSync, importSync, db, editScore, skewOfCanvas, scoreById: (id) => scoreById(id) };
// Schnittstelle für die iPad/iPhone-App (iCloud-Abgleich, Kurzbefehle)

/* 1.48: Dateien, die andere Apps an den Notenreader schicken (Teilen-Menü, AirDrop, „Öffnen in …“) */
function nativeFileLike({ token, name, size }) {
  // in 3-MB-Schritten lesen und die Länge prüfen (die App kann größere Antworten kappen)
  const read = async (a, b) => {
    const end = Math.min(b, size), out = new Uint8Array(Math.max(0, end - a));
    for (let o = a; o < end;) {
      const r = await nfCall('inRead', { token, offset: o, length: Math.min(3 * 1024 * 1024, end - o) });
      const u = Uint8Array.from(atob(r?.b64 || ''), (c) => c.charCodeAt(0));
      if (!u.length) throw new Error('Datei ließ sich nicht vollständig lesen');
      out.set(u, o - a); o += u.length;
    }
    return out.buffer;
  };
  const f = {
    name, size,
    slice: (a = 0, b = size) => ({ arrayBuffer: () => read(a, b) }),
    async arrayBuffer() { const parts = []; for (let o = 0; o < size; o += 3 * 1024 * 1024) parts.push(new Uint8Array(await read(o, o + 3 * 1024 * 1024))); return new Blob(parts).arrayBuffer(); },
    async text() { return new TextDecoder().decode(await f.arrayBuffer()); },
  };
  return f;
}
async function openIncomingFile(info) {
  await appReady;
  const name = String(info?.name || 'Datei');
  try {
    if (!$('#reader').hidden) closeReader();
    const nf = nativeFileLike({ token: info.token, name, size: +info.size || 0 });
    if (/\.(json|zip)$/i.test(name)) await importBackup(nf);
    else {
      const type = /\.pdf$/i.test(name) ? 'application/pdf' : '';
      const file = new File([await nf.arrayBuffer()], name, { type });
      await importFiles([file]);
    }
  } catch (e) {
    console.error(e);
    toast(`„${name}“ ließ sich nicht übernehmen: ${e.message || e}`, 8000);
  } finally { nfCall('inDone', { token: info?.token }).catch(() => {}); }
}
window.notenreaderApp = {
  version: APP_VERSION,
  features: ['pdfIds', 'listScores', 'ready', 'incoming'],
  // 1.48: Datei aus dem Teilen-Menü / „Öffnen in Notenreader“. Die App ruft openIncoming({token, name, size}) auf;
  // gelesen wird stückweise über inRead {token, offset, length} → {b64}, am Ende inDone {token}.
  openIncoming: (info) => openIncomingFile(info),
  // Erfüllt, sobald Stücke, Setlists und Anmerkungen aus dem Speicher geladen sind
  ready: appReady,
  listScores: () => scores.map((s) => ({ id: s.id, size: s.size || 0, syncedIn: !!s.syncedIn })),
  listSetlists: () => setlists.map((sl) => ({ id: sl.id, sid: sl.sid, name: sl.name, count: slCount(sl) })),
  openSetlist: (id) => { const sl = setlists.find((x) => x.id === id || x.sid === id); if (!sl) return false; playSetlist(sl, 0); return true; },
  // Liefert die Abgleich-Dateien als JSON-Texte. since: nur PDFs von Stücken, die danach dazukamen (ms). mark: Zeitpunkt merken.
  // pdfIds: genau die PDFs dieser Stücke (für den häppchenweisen ersten Abgleich), Metadaten immer vollständig.
  async buildSync({ allPdf = false, since, mark = true, limitMb, pdfIds } = {}) {
    const { files, exported } = await buildSyncFiles({ allPdf, since, mark, limitMb, pdfIds });
    return { exported, device: settings.deviceName || '', parts: await Promise.all(files.map((f) => f.text())), names: files.map((f) => f.name) };
  },
  async importSync(data) {
    const obj = typeof data === 'string' ? JSON.parse(data) : data;
    if (obj?.app !== 'Notenreader' || obj.type !== 'sync') throw new Error('Keine Abgleich-Datei');
    return importSync(obj, { quiet: true });
  },
  onChange(fn) { if (typeof fn === 'function') changeListeners.push(fn); },
  // Eigene Einstellungs-Seite der iPad-App: { id, title, sub (Text oder Funktion), icon, render(container) }
  addSettingsPage(page) {
    if (!page?.id || typeof page.render !== 'function') return false;
    const i = settingsPages.findIndex((p) => p.id === page.id);
    if (i >= 0) settingsPages[i] = page; else settingsPages.push(page);
    return true;
  },
  openSettings: (id) => openSettings(id),
};
