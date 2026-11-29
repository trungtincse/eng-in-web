const { COLORS, norm, normalizeLink, getTerms, saveTerm, deleteTerm, importTerms, exportTerms } = QH;
const $ = (s) => document.querySelector(s);

let terms = [];
let editingId = null;
let selectedColor = COLORS[0];

// ---------- List ----------

function render() {
  const q = norm($('#search').value);
  const list = $('#list');
  list.replaceChildren();

  const shown = terms
    .filter((t) => !q || norm(t.term).includes(q) || norm(t.definition).includes(q))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  for (const t of shown) {
    const li = document.createElement('li');
    li.className = 'item';
    li.addEventListener('click', () => openForm(t));

    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = t.color || COLORS[0];

    const body = document.createElement('div');
    body.className = 'body';
    const term = document.createElement('div');
    term.className = 'term';
    term.textContent = t.term;
    body.append(term);
    if (t.definition) {
      const def = document.createElement('div');
      def.className = 'def';
      def.textContent = t.definition;
      body.append(def);
    }
    if (t.link) {
      const a = document.createElement('a');
      a.className = 'lnk';
      a.href = t.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = t.link;
      a.addEventListener('click', (e) => e.stopPropagation());
      body.append(a);
    }
    li.append(dot, body);
    list.append(li);
  }

  $('#empty').hidden = terms.length > 0;
  $('#count').textContent = terms.length ? `${shown.length}/${terms.length} cụm từ` : '';
}

async function load() {
  terms = await getTerms();
  render();
}

// ---------- Form ----------

function setColor(c) {
  selectedColor = c;
  document.querySelectorAll('.sw').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === c)));
}

function openForm(entry = {}) {
  const form = $('#form');
  editingId = entry.id || null;
  $('#formTitle').textContent = editingId ? 'Sửa cụm từ' : 'Thêm cụm từ';
  $('#delBtn').hidden = !editingId;
  $('#formErr').hidden = true;
  form.term.value = entry.term || '';
  form.definition.value = entry.definition || '';
  form.link.value = entry.link || '';
  setColor(entry.color || COLORS[0]);
  $('#listView').hidden = true;
  $('#formView').hidden = false;
  form.term.focus();
}

function closeForm() {
  editingId = null;
  $('#formView').hidden = true;
  $('#listView').hidden = false;
  $('#search').focus();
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
    closeForm();
  } catch (err) {
    showErr(err.message);
  }
});

$('#form').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#form').requestSubmit();
  if (e.key === 'Escape') {
    e.preventDefault();
    closeForm();
  }
});

$('#cancelBtn').addEventListener('click', closeForm);

let delArmed = false;
$('#delBtn').addEventListener('click', async () => {
  const btn = $('#delBtn');
  if (!delArmed) {
    delArmed = true;
    btn.textContent = 'Chắc chắn xóa?';
    setTimeout(() => {
      delArmed = false;
      btn.textContent = 'Xóa';
    }, 3000);
    return;
  }
  delArmed = false;
  btn.textContent = 'Xóa';
  if (editingId) await deleteTerm(editingId);
  closeForm();
});

for (const c of COLORS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sw';
  b.style.background = c;
  b.dataset.color = c;
  b.title = c;
  b.addEventListener('click', () => setColor(c));
  $('#colors').append(b);
}

// ---------- Toolbar / footer ----------

$('#search').addEventListener('input', render);
$('#addBtn').addEventListener('click', () => openForm({ term: $('#search').value.trim() }));

$('#enabled').addEventListener('change', (e) => chrome.storage.local.set({ enabled: e.target.checked }));

$('#exportBtn').addEventListener('click', () => exportTerms(terms));
$('#fullBtn').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('manage.html') });
  window.close();
});

$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const { added, updated } = await importTerms(JSON.parse(await file.text()));
    $('#status').textContent = `· Đã nhập: +${added} mới, ${updated} cập nhật`;
  } catch (err) {
    $('#status').textContent = '· Lỗi nhập file: ' + err.message;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.terms) load();
});

chrome.storage.local.get('enabled').then(({ enabled }) => {
  $('#enabled').checked = enabled !== false;
});
load();
$('#search').focus();
