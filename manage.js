const { COLORS, norm, normalizeLink, getTerms, saveTerm, deleteTerm, importTerms, exportTerms } = QH;
const $ = (s) => document.querySelector(s);

let terms = [];
let colorFilter = null; // null = all colors
let editingId = null;
let selectedColor = COLORS[0];

const fmtDate = (ts) =>
  ts ? new Date(ts).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

const SORTERS = {
  updated: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
  created: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
  oldest: (a, b) => (a.createdAt || 0) - (b.createdAt || 0),
  az: (a, b) => a.term.localeCompare(b.term, 'vi', { sensitivity: 'base' }),
  za: (a, b) => b.term.localeCompare(a.term, 'vi', { sensitivity: 'base' }),
};

// Append `text` to `el`, wrapping case-insensitive occurrences of `q` in <mark class="hit">.
function appendHighlighted(el, text, q) {
  if (!q) return void (el.textContent = text);
  const lower = text.toLowerCase();
  let i = 0;
  let j;
  while ((j = lower.indexOf(q, i)) !== -1) {
    if (j > i) el.append(text.slice(i, j));
    const m = document.createElement('mark');
    m.className = 'hit';
    m.textContent = text.slice(j, j + q.length);
    el.append(m);
    i = j + q.length;
  }
  el.append(text.slice(i));
}

// ---------- Render ----------

function render() {
  const qNorm = norm($('#search').value);
  const qRaw = $('#search').value.trim().toLowerCase();
  const shown = terms
    .filter((t) => !colorFilter || (t.color || COLORS[0]) === colorFilter)
    .filter(
      (t) =>
        !qNorm || norm(t.term).includes(qNorm) || norm(t.definition).includes(qNorm) || norm(t.link).includes(qNorm)
    )
    .sort(SORTERS[$('#sort').value] || SORTERS.updated);

  const grid = $('#grid');
  grid.replaceChildren();
  for (const t of shown) grid.append(card(t, qRaw));

  const withDef = terms.filter((t) => t.definition).length;
  const withLink = terms.filter((t) => t.link).length;
  $('#stats').textContent = terms.length
    ? `${terms.length} cụm từ · ${withDef} có định nghĩa · ${withLink} có link` +
      (shown.length !== terms.length ? ` · đang hiện ${shown.length}` : '')
    : 'Chưa có cụm từ nào';

  const empty = $('#empty');
  empty.hidden = shown.length > 0;
  if (!terms.length) {
    empty.innerHTML =
      'Chưa có cụm từ nào.<br>Bôi đen một cụm từ trên trang → chuột phải → <b>Lưu cụm từ</b>, ' +
      'hoặc nhấn <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>.';
  } else {
    empty.textContent = 'Không có cụm từ nào khớp bộ lọc.';
  }

  renderColorFilter();
}

function card(t, q) {
  const el = document.createElement('article');
  el.className = 'card';
  el.style.setProperty('--c', t.color || COLORS[0]);

  const term = document.createElement('h3');
  term.className = 'term';
  appendHighlighted(term, t.term, q);

  const def = document.createElement('p');
  def.className = 'def' + (t.definition ? '' : ' none');
  if (t.definition) appendHighlighted(def, t.definition, q);
  else def.textContent = 'Chưa có định nghĩa';

  el.append(term, def);

  if (t.link) {
    const a = document.createElement('a');
    a.className = 'lnk';
    a.href = t.link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = t.link;
    a.textContent = '🔗 ' + t.link;
    el.append(a);
  }

  const foot = document.createElement('div');
  foot.className = 'foot';
  const date = document.createElement('span');
  date.textContent = 'Cập nhật ' + fmtDate(t.updatedAt);
  date.title = 'Lưu lần đầu ' + fmtDate(t.createdAt);
  const sp = document.createElement('span');
  sp.className = 'sp';
  const edit = document.createElement('button');
  edit.className = 'act';
  edit.textContent = '✎ Sửa';
  edit.addEventListener('click', () => openForm(t));
  const del = document.createElement('button');
  del.className = 'act del';
  del.textContent = 'Xóa';
  del.addEventListener('click', () => {
    if (!del.classList.contains('armed')) {
      del.classList.add('armed');
      del.textContent = 'Chắc chắn xóa?';
      setTimeout(() => {
        del.classList.remove('armed');
        del.textContent = 'Xóa';
      }, 3000);
      return;
    }
    deleteTerm(t.id);
  });
  foot.append(date, sp, edit, del);
  el.append(foot);
  return el;
}

function renderColorFilter() {
  const box = $('#colorFilter');
  const used = new Set(terms.map((t) => t.color || COLORS[0]));
  if (colorFilter && !used.has(colorFilter)) colorFilter = null;
  box.replaceChildren();
  if (used.size < 2) return; // nothing to filter

  const all = document.createElement('button');
  all.className = 'chip all';
  all.textContent = 'Tất cả';
  all.setAttribute('aria-pressed', String(!colorFilter));
  all.addEventListener('click', () => {
    colorFilter = null;
    render();
  });
  box.append(all);

  for (const c of COLORS) {
    if (!used.has(c)) continue;
    const b = document.createElement('button');
    b.className = 'chip';
    b.style.background = c;
    b.title = `${terms.filter((t) => (t.color || COLORS[0]) === c).length} cụm từ`;
    b.setAttribute('aria-pressed', String(colorFilter === c));
    b.addEventListener('click', () => {
      colorFilter = colorFilter === c ? null : c;
      render();
    });
    box.append(b);
  }
}

async function load() {
  terms = await getTerms();
  render();
}

// ---------- Add / edit dialog ----------

function setColor(c) {
  selectedColor = c;
  document.querySelectorAll('.sw').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === c)));
}

function openForm(entry = {}) {
  const form = $('#form');
  editingId = entry.id || null;
  $('#formTitle').textContent = editingId ? 'Sửa cụm từ' : 'Thêm cụm từ';
  $('#formErr').hidden = true;
  form.term.value = entry.term || '';
  form.definition.value = entry.definition || '';
  form.link.value = entry.link || '';
  setColor(entry.color || COLORS[0]);
  $('#dialog').showModal();
  (editingId ? form.definition : form.term).focus();
}

function showErr(msg) {
  $('#formErr').textContent = msg;
  $('#formErr').hidden = false;
}

$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const link = normalizeLink(form.link.value);
  if (link === null) return showErr('Link không hợp lệ (chỉ hỗ trợ http/https)');
  try {
    await saveTerm({ term: form.term.value, definition: form.definition.value, link, color: selectedColor }, editingId);
    $('#dialog').close();
  } catch (err) {
    showErr(err.message);
  }
});

$('#form').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#form').requestSubmit();
});
$('#cancelBtn').addEventListener('click', () => $('#dialog').close());
$('#dialog').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) e.currentTarget.close(); // click on backdrop
});
$('#dialog').addEventListener('close', () => (editingId = null));

for (const c of COLORS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sw';
  b.style.background = c;
  b.dataset.color = c;
  b.addEventListener('click', () => setColor(c));
  $('#colors').append(b);
}

// ---------- Toolbar ----------

$('#search').addEventListener('input', render);
$('#sort').addEventListener('change', () => {
  try {
    localStorage.setItem('qh-sort', $('#sort').value);
  } catch {}
  render();
});
$('#addBtn').addEventListener('click', () => openForm({ term: $('#search').value.trim() }));
$('#exportBtn').addEventListener('click', () => exportTerms(terms));
$('#enabled').addEventListener('change', (e) => chrome.storage.local.set({ enabled: e.target.checked }));

$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const status = $('#status');
  try {
    const { added, updated } = await importTerms(JSON.parse(await file.text()));
    status.textContent = `Đã nhập: +${added} mới, ${updated} cập nhật.`;
  } catch (err) {
    status.textContent = 'Lỗi nhập file: ' + err.message;
  }
  status.hidden = false;
  setTimeout(() => (status.hidden = true), 5000);
});

// "/" focuses search
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !$('#dialog').open && document.activeElement?.tagName !== 'INPUT' &&
      document.activeElement?.tagName !== 'TEXTAREA') {
    e.preventDefault();
    $('#search').focus();
  }
});

// Live sync with edits made in other tabs / the popup.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.terms) load();
  if (changes.enabled) $('#enabled').checked = changes.enabled.newValue !== false;
});

try {
  const s = localStorage.getItem('qh-sort');
  if (s && SORTERS[s]) $('#sort').value = s;
} catch {}
chrome.storage.local.get('enabled').then(({ enabled }) => {
  $('#enabled').checked = enabled !== false;
});
load();
