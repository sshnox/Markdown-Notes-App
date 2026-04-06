/* ─────────────────────────────────────────────────────────────
   Inkwell — Markdown Notes App
   ───────────────────────────────────────────────────────────── */

'use strict';

// ── Configure marked ──────────────────────────────────────────
marked.setOptions({
  gfm: true,
  breaks: true,
  highlight(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      return hljs.highlight(code, { language: lang }).value;
    }
    return hljs.highlightAuto(code).value;
  }
});

// ── Storage helpers ───────────────────────────────────────────
const STORAGE_KEY = 'inkwell_notes_v1';

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return null;
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {}
}

// ── App state ─────────────────────────────────────────────────
let notes   = [];   // [{ id, title, body, createdAt, updatedAt }]
let activeId = null;
let saveTimer = null;
let layouts = ['split', 'editor-only', 'preview-only'];
let layoutIdx = 0;

// ── DOM refs ──────────────────────────────────────────────────
const editor      = document.getElementById('editor');
const preview     = document.getElementById('preview');
const noteTitle   = document.getElementById('noteTitle');
const noteMeta    = document.getElementById('noteMeta');
const notesTabs   = document.getElementById('notesTabs');
const btnNew      = document.getElementById('btnNew');
const btnDelete   = document.getElementById('btnDelete');
const btnToggle   = document.getElementById('btnToggleLayout');
const btnCopyHTML = document.getElementById('btnCopyHTML');
const panes       = document.getElementById('panes');
const statusSave  = document.getElementById('statusSave');
const statusWords = document.getElementById('statusWords');
const statusChars = document.getElementById('statusChars');
const statusLines = document.getElementById('statusLines');
const divider     = document.getElementById('divider');
const toastEl     = document.getElementById('toast');

// ── Utils ─────────────────────────────────────────────────────
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function formatDate(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    + '  ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

let toastTimeout;
function toast(msg, duration = 2000) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toastEl.classList.remove('show'), duration);
}

// ── Note CRUD ─────────────────────────────────────────────────
function createNote(title = '', body = '') {
  const now = Date.now();
  return { id: uid(), title: title || 'Untitled', body, createdAt: now, updatedAt: now };
}

const DEFAULT_BODY = `# Welcome to Inkwell ✦

A minimal **markdown notes** app that lives entirely in your browser.

## Features

- ✅ Live side-by-side preview
- ✅ Multiple notes with tabs
- ✅ Auto-save to localStorage
- ✅ Syntax-highlighted code blocks
- ✅ Resizable editor / preview panes
- ✅ Export HTML clipboard

---

## Markdown Cheatsheet

**Bold text** and *italic text* and \`inline code\`

> This is a blockquote — great for callouts and quotes.

\`\`\`javascript
// Code with syntax highlighting
function greet(name) {
  return \`Hello, \${name}!\`;
}
\`\`\`

### Tables

| Feature     | Status  |
|-------------|---------|
| Live render | ✅ Done |
| Auto-save   | ✅ Done |
| Themes      | 🔜 Soon |

### Lists

1. Ordered item one
2. Ordered item two
   - Nested unordered
   - Another nested

---

*Start writing your first note — just click **New** or edit this one.*
`;

function initNotes() {
  const state = loadState();
  if (state && Array.isArray(state.notes) && state.notes.length > 0) {
    notes = state.notes;
    activeId = state.activeId || notes[0].id;
  } else {
    const welcome = createNote('Welcome', DEFAULT_BODY);
    notes = [welcome];
    activeId = welcome.id;
  }
}

function activeNote() {
  return notes.find(n => n.id === activeId) || null;
}

function persistState() {
  saveState({ notes, activeId });
}

// ── Render tabs ───────────────────────────────────────────────
function renderTabs() {
  notesTabs.innerHTML = '';
  notes.forEach(note => {
    const tab = document.createElement('button');
    tab.className = 'note-tab' + (note.id === activeId ? ' active' : '');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', note.id === activeId);
    tab.dataset.id = note.id;
    const label = document.createElement('span');
    label.textContent = note.title || 'Untitled';
    tab.appendChild(label);
    tab.addEventListener('click', () => switchNote(note.id));
    notesTabs.appendChild(tab);
  });
}

// ── Load note into editor ─────────────────────────────────────
function loadNote(id) {
  const note = notes.find(n => n.id === id);
  if (!note) return;
  activeId = id;
  noteTitle.value = note.title;
  editor.value    = note.body;
  renderPreview();
  updateStats();
  updateMeta(note);
  renderTabs();
  setSaveStatus('saved');
}

function switchNote(id) {
  // flush current before switching
  flushCurrent();
  loadNote(id);
  editor.focus();
}

// ── Preview rendering ─────────────────────────────────────────
function renderPreview() {
  const raw = editor.value;
  try {
    preview.innerHTML = marked.parse(raw);
    // re-run hljs on code blocks not caught by marked
    preview.querySelectorAll('pre code:not(.hljs)').forEach(block => {
      hljs.highlightElement(block);
    });
    // make external links open in new tab
    preview.querySelectorAll('a[href^="http"]').forEach(a => {
      a.target = '_blank'; a.rel = 'noopener noreferrer';
    });
  } catch (e) {
    preview.innerHTML = `<p style="color:var(--red)">Parse error: ${e.message}</p>`;
  }
}

// ── Stats ─────────────────────────────────────────────────────
function updateStats() {
  const text  = editor.value;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const chars = text.length;
  const lines = text ? text.split('\n').length : 0;
  statusWords.textContent = `${words} word${words !== 1 ? 's' : ''}`;
  statusChars.textContent = `${chars} char${chars !== 1 ? 's' : ''}`;
  statusLines.textContent = `${lines} line${lines !== 1 ? 's' : ''}`;
}

function updateMeta(note) {
  noteMeta.textContent = note ? 'Updated ' + formatDate(note.updatedAt) : '';
}

// ── Save logic ────────────────────────────────────────────────
function setSaveStatus(state) {
  statusSave.className = 'statusbar__item statusbar__item--save';
  if (state === 'saving') {
    statusSave.classList.add('saving');
    statusSave.textContent = 'Saving…';
  } else if (state === 'unsaved') {
    statusSave.classList.add('unsaved');
    statusSave.textContent = '● Unsaved';
  } else {
    statusSave.textContent = 'All saved';
  }
}

function flushCurrent() {
  const note = activeNote();
  if (!note) return;
  note.title     = noteTitle.value.trim() || 'Untitled';
  note.body      = editor.value;
  note.updatedAt = Date.now();
  persistState();
}

function scheduleSave() {
  setSaveStatus('unsaved');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    flushCurrent();
    setSaveStatus('saved');
  }, 800);
}

// ── New note ──────────────────────────────────────────────────
function newNote() {
  flushCurrent();
  const note = createNote('Untitled', '');
  notes.unshift(note);
  loadNote(note.id);
  noteTitle.focus();
  noteTitle.select();
  persistState();
  toast('New note created');
}

// ── Delete note ───────────────────────────────────────────────
function deleteNote() {
  if (notes.length === 1) { toast('Can\'t delete the last note'); return; }
  const idx  = notes.findIndex(n => n.id === activeId);
  notes.splice(idx, 1);
  const next = notes[Math.min(idx, notes.length - 1)];
  loadNote(next.id);
  persistState();
  toast('Note deleted');
}

// ── Layout toggle ─────────────────────────────────────────────
function toggleLayout() {
  layoutIdx = (layoutIdx + 1) % layouts.length;
  const layout = layouts[layoutIdx];
  panes.className = 'panes';
  if (layout !== 'split') panes.classList.add('layout--' + layout);
  const labels = { 'split': 'Split view', 'editor-only': 'Editor only', 'preview-only': 'Preview only' };
  toast(labels[layout]);
}

// ── Resizable divider ─────────────────────────────────────────
(function setupDivider() {
  let dragging = false;
  let startX, startLeftW;

  function onPointerDown(e) {
    dragging = true;
    startX = e.clientX;
    startLeftW = document.getElementById('paneEditor').offsetWidth;
    divider.classList.add('dragging');
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!dragging) return;
    const delta   = e.clientX - startX;
    const total   = panes.offsetWidth;
    let newW = Math.max(200, Math.min(total - 200, startLeftW + delta));
    const pct = (newW / total * 100).toFixed(2);
    document.getElementById('paneEditor').style.flex = `0 0 ${pct}%`;
    document.getElementById('panePreview').style.flex = '1';
  }

  function onPointerUp() {
    if (!dragging) return;
    dragging = false;
    divider.classList.remove('dragging');
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }

  divider.addEventListener('mousedown', onPointerDown);
  document.addEventListener('mousemove', onPointerMove);
  document.addEventListener('mouseup', onPointerUp);

  // Touch support
  divider.addEventListener('touchstart', e => onPointerDown(e.touches[0]), { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches[0]) onPointerMove(e.touches[0]); });
  document.addEventListener('touchend', onPointerUp);
})();

// ── Keyboard shortcuts ────────────────────────────────────────
document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === 'n') { e.preventDefault(); newNote(); }
  if (mod && e.key === 's') { e.preventDefault(); flushCurrent(); setSaveStatus('saved'); toast('Saved'); }
  if (mod && e.key === 'p') { e.preventDefault(); toggleLayout(); }

  // Tab → insert 2 spaces in editor
  if (e.key === 'Tab' && document.activeElement === editor) {
    e.preventDefault();
    const { selectionStart: s, selectionEnd: end } = editor;
    if (s === end) {
      editor.setRangeText('  ', s, end, 'end');
    } else {
      // indent selection
      const lines = editor.value.substring(s, end).split('\n');
      editor.setRangeText(lines.map(l => '  ' + l).join('\n'), s, end, 'select');
    }
    scheduleSave();
  }
});

// ── Editor events ─────────────────────────────────────────────
editor.addEventListener('input', () => {
  renderPreview();
  updateStats();
  scheduleSave();
});

// ── Title events ──────────────────────────────────────────────
noteTitle.addEventListener('input', () => {
  const note = activeNote();
  if (!note) return;
  note.title = noteTitle.value || 'Untitled';
  renderTabs();
  scheduleSave();
});

noteTitle.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); editor.focus(); }
});

// ── Copy HTML ─────────────────────────────────────────────────
btnCopyHTML.addEventListener('click', () => {
  const html = preview.innerHTML;
  navigator.clipboard.writeText(html).then(() => toast('HTML copied to clipboard')).catch(() => {
    // fallback
    const ta = document.createElement('textarea');
    ta.value = html; document.body.appendChild(ta);
    ta.select(); document.execCommand('copy');
    document.body.removeChild(ta);
    toast('HTML copied');
  });
});

// ── Button bindings ───────────────────────────────────────────
btnNew.addEventListener('click', newNote);
btnDelete.addEventListener('click', deleteNote);
btnToggle.addEventListener('click', toggleLayout);

// ── Init ──────────────────────────────────────────────────────
initNotes();
loadNote(activeId);
editor.focus();

// Save on page hide
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushCurrent();
});
window.addEventListener('beforeunload', () => flushCurrent());
