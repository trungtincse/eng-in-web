(() => {
  if (window.__qhLoaded) return;
  window.__qhLoaded = true;

  const { COLORS, norm, normalizeLink, getTerms, findDuplicate, saveTerm, deleteTerm } = globalThis.QH;
  const MARK = 'qh-mark';
  // Elements whose text must never be wrapped (whole subtree is skipped).
  const SKIP =
    'script,style,noscript,textarea,input,select,option,svg,math,iframe,canvas,video,audio,' +
    'qh-root,mark.qh-mark,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]';
  const IS_TOP = window === window.top;

  let terms = [];
  let enabled = true;
  let regex = null;
  let termMap = new Map(); // normalized term -> entry
  let byId = new Map();

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function rebuild() {
    termMap = new Map();
    byId = new Map();
    for (const t of terms) {
      if (!t?.term) continue;
      termMap.set(norm(t.term), t);
      byId.set(t.id, t);
    }
    const keys = [...termMap.keys()].sort((a, b) => b.length - a.length);
    if (!keys.length) {
      regex = null;
      return;
    }
    const parts = keys.map((k) => esc(k).replace(/ /g, '\\s+'));
    // Unicode-aware "whole word" boundaries (works for Vietnamese, etc.).
    regex = new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}_])(?:${parts.join('|')})(?![\\p{L}\\p{M}\\p{N}_])`,
      'giu'
    );
  }

  // ---------- Highlighting ----------

  function wrapText(node) {
    const text = node.nodeValue;
    regex.lastIndex = 0;
    let m;
    let last = 0;
    let frag = null;
    while ((m = regex.exec(text))) {
      const entry = termMap.get(norm(m[0]));
      if (!entry) continue;
      frag ??= document.createDocumentFragment();
      if (m.index > last) frag.append(text.slice(last, m.index));
      const mark = document.createElement('mark');
      mark.className = MARK;
      mark.dataset.qhId = entry.id;
      mark.style.setProperty('--qh-color', entry.color || COLORS[0]);
      mark.textContent = m[0];
      frag.append(mark);
      last = m.index + m[0].length;
    }
    if (!frag) return;
    if (last < text.length) frag.append(text.slice(last));
    node.replaceWith(frag);
  }

  function highlightIn(root) {
    if (!enabled || !regex || !root || !root.isConnected) return;
    if (root.nodeType === Node.TEXT_NODE) {
      const p = root.parentElement;
      if (p && !p.closest(SKIP) && !p.isContentEditable && root.nodeValue.trim()) wrapText(root);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    if (root.closest(SKIP) || root.isContentEditable) return;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === Node.ELEMENT_NODE) {
          return n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        }
        return n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) wrapText(n);
  }

  function unwrap(mark) {
    let text = document.createTextNode(mark.textContent);
    mark.replaceWith(text);
    const prev = text.previousSibling;
    if (prev && prev.nodeType === Node.TEXT_NODE) {
      prev.nodeValue += text.nodeValue;
      text.remove();
      text = prev;
    }
    const next = text.nextSibling;
    if (next && next.nodeType === Node.TEXT_NODE) {
      text.nodeValue += next.nodeValue;
      next.remove();
    }
  }

  function clearAll() {
    document.querySelectorAll('mark.' + MARK).forEach(unwrap);
  }

  // ---------- Dynamic pages ----------

  const observer = new MutationObserver(onMutations);
  const pending = new Set();
  let flushTimer = null;

  function observe() {
    if (document.body) observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function onMutations(muts) {
    for (const m of muts) {
      if (m.type === 'characterData') {
        pending.add(m.target);
        continue;
      }
      for (const n of m.addedNodes) {
        if (n.nodeType === Node.ELEMENT_NODE && (n.localName === 'qh-root' || n.classList.contains(MARK))) continue;
        if (n.nodeType === Node.ELEMENT_NODE || n.nodeType === Node.TEXT_NODE) pending.add(n);
      }
    }
    if (pending.size && !flushTimer) flushTimer = setTimeout(flush, 250);
  }

  function flush() {
    flushTimer = null;
    const nodes = [...pending];
    pending.clear();
    observer.disconnect();
    try {
      for (const n of nodes) highlightIn(n);
    } finally {
      if (enabled && regex) observe();
    }
    reportCount();
  }

  function refresh() {
    observer.disconnect();
    clearTimeout(flushTimer);
    flushTimer = null;
    pending.clear();
    hideTip();
    clearAll();
    rebuild();
    if (enabled && regex && document.body) {
      highlightIn(document.body);
      observe();
    }
    reportCount();
  }

  let countTimer = null;
  function reportCount() {
    if (!IS_TOP) return;
    clearTimeout(countTimer);
    countTimer = setTimeout(() => {
      const count = document.querySelectorAll('mark.' + MARK).length;
      try {
        chrome.runtime.sendMessage({ type: 'qh-count', count }).catch(() => {});
      } catch {
        /* extension reloaded; ignore */
      }
    }, 300);
  }

  async function load() {
    const data = await chrome.storage.local.get(['terms', 'enabled']);
    terms = Array.isArray(data.terms) ? data.terms : [];
    enabled = data.enabled !== false;
    refresh();
  }

  let reloadTimer = null;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(changes.terms || changes.enabled)) return;
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(load, 100);
  });

  // ---------- UI (shadow DOM, isolated from page styles) ----------

  const UI_CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .root {
      --bg: #ffffff; --fg: #1f2328; --muted: #656d76; --border: #d0d7de;
      --accent: #f9a825; --accent-fg: #1f2328; --danger: #cf222e; --field: #f6f8fa;
      font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: var(--fg);
    }
    @media (prefers-color-scheme: dark) {
      .root { --bg: #1f2328; --fg: #e6edf3; --muted: #9198a1; --border: #3d444d; --field: #151b23; --danger: #ff7b72; }
    }
    [hidden] { display: none !important; }

    .tip {
      position: fixed; z-index: 2147483647; max-width: 360px; min-width: 200px;
      background: var(--bg); color: var(--fg); border: 1px solid var(--border);
      border-radius: 10px; box-shadow: 0 8px 24px rgba(0,0,0,.18); padding: 10px 12px;
    }
    .tip-head { display: flex; align-items: center; gap: 8px; }
    .tip-term { font-weight: 600; flex: 1; word-break: break-word; }
    .tip-term::before { content: ""; display: inline-block; width: 10px; height: 10px; border-radius: 3px;
      background: var(--c); margin-right: 6px; vertical-align: 0; }
    .tip-def { margin-top: 6px; white-space: pre-wrap; word-break: break-word; max-height: 240px; overflow: auto; }
    .tip-def.empty { color: var(--muted); font-style: italic; }
    .tip-link { display: block; margin-top: 8px; color: #0969da; text-decoration: none; font-size: 13px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    @media (prefers-color-scheme: dark) { .tip-link { color: #4493f8; } }
    .tip-link:hover { text-decoration: underline; }

    .icon-btn { border: 0; background: transparent; color: var(--muted); cursor: pointer; padding: 2px 6px;
      border-radius: 6px; font: inherit; font-size: 12px; }
    .icon-btn:hover { background: var(--field); color: var(--fg); }

    .overlay { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,.35);
      display: flex; align-items: flex-start; justify-content: center; padding: 10vh 16px 16px; }
    .modal { width: 100%; max-width: 440px; background: var(--bg); color: var(--fg);
      border: 1px solid var(--border); border-radius: 12px; box-shadow: 0 16px 48px rgba(0,0,0,.3); padding: 18px; }
    .modal h2 { margin: 0 0 12px; font-size: 16px; font-weight: 600; }
    .warn { background: #fff8c5; color: #4d2d00; border-radius: 6px; padding: 6px 10px; margin-bottom: 10px; font-size: 13px; }
    .err { color: var(--danger); font-size: 13px; margin-top: 4px; min-height: 0; }
    label { display: block; margin-bottom: 10px; font-size: 12px; font-weight: 600; color: var(--muted); }
    .row { display: flex; gap: 6px; }
    input, textarea { width: 100%; margin-top: 4px; font: inherit; font-size: 14px; color: var(--fg);
      background: var(--field); border: 1px solid var(--border); border-radius: 6px; padding: 7px 9px; outline: none; }
    textarea { resize: vertical; min-height: 90px; }
    input:focus, textarea:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(249,168,37,.25); }
    .colors { display: flex; gap: 8px; margin-top: 6px; }
    .sw { width: 24px; height: 24px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; padding: 0;
      box-shadow: inset 0 0 0 1px rgba(0,0,0,.15); }
    .sw[aria-pressed="true"] { border-color: var(--fg); }
    .actions { display: flex; gap: 8px; margin-top: 16px; align-items: center; }
    .sp { flex: 1; }
    .btn { font: inherit; font-size: 13px; font-weight: 600; border-radius: 6px; padding: 6px 14px; cursor: pointer;
      border: 1px solid var(--border); background: var(--field); color: var(--fg); }
    .btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
    .btn.danger { color: var(--danger); }
    .btn.small { padding: 4px 8px; margin-top: 4px; white-space: nowrap; font-weight: 500; }
    .hint { font-size: 12px; color: var(--muted); }
  `;

  let host, shadow, tip, overlay, form;
  let editingId = null;
  let selectedColor = COLORS[0];

  function ensureUI() {
    if (host?.isConnected) return;
    host = document.createElement('qh-root');
    shadow = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(UI_CSS);
    shadow.adoptedStyleSheets = [sheet];

    const root = document.createElement('div');
    root.className = 'root';
    root.innerHTML = `
      <div class="tip" hidden></div>
      <div class="overlay" hidden>
        <form class="modal" autocomplete="off">
          <h2></h2>
          <div class="warn" hidden></div>
          <label>Cụm từ
            <input name="term" required maxlength="200">
          </label>
          <label>Định nghĩa / ghi chú
            <textarea name="definition" rows="5" placeholder="Nghĩa, ví dụ, ghi chú…"></textarea>
          </label>
          <label>Đường link
            <div class="row">
              <input name="link" placeholder="https://…">
              <button type="button" class="btn small use-page" title="Dùng URL của trang hiện tại">Trang này</button>
            </div>
            <div class="err link-err" hidden>Link không hợp lệ (chỉ hỗ trợ http/https)</div>
          </label>
          <label>Màu highlight
            <div class="colors"></div>
          </label>
          <div class="err form-err" hidden></div>
          <div class="actions">
            <button type="button" class="btn danger del" hidden>Xóa</button>
            <span class="hint">Ctrl+Enter để lưu</span>
            <span class="sp"></span>
            <button type="button" class="btn cancel">Hủy</button>
            <button type="submit" class="btn primary">Lưu</button>
          </div>
        </form>
      </div>`;
    shadow.append(root);
    document.documentElement.append(host);

    tip = root.querySelector('.tip');
    overlay = root.querySelector('.overlay');
    form = root.querySelector('form');

    const colors = form.querySelector('.colors');
    for (const c of COLORS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sw';
      b.style.background = c;
      b.dataset.color = c;
      b.title = c;
      b.addEventListener('click', () => setColor(c));
      colors.append(b);
    }

    tip.addEventListener('mouseenter', () => clearTimeout(hideT));
    tip.addEventListener('mouseleave', scheduleHide);

    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) closeModal();
    });
    // Keep page keyboard shortcuts from firing while typing in the dialog.
    for (const type of ['keydown', 'keyup', 'keypress']) {
      overlay.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type !== 'keydown') return;
        if (e.key === 'Escape') closeModal();
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit();
      });
    }
    form.querySelector('.cancel').addEventListener('click', closeModal);
    form.querySelector('.use-page').addEventListener('click', () => {
      form.link.value = location.href;
    });
    form.addEventListener('submit', onSubmit);

    const del = form.querySelector('.del');
    let armed = false;
    del.addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        del.textContent = 'Chắc chắn xóa?';
        setTimeout(() => {
          armed = false;
          del.textContent = 'Xóa';
        }, 3000);
        return;
      }
      armed = false;
      del.textContent = 'Xóa';
      if (editingId) await deleteTerm(editingId);
      closeModal();
    });
  }

  function setColor(c) {
    selectedColor = c;
    form.querySelectorAll('.sw').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === c)));
  }

  async function openModal(text = '') {
    ensureUI();
    hideTip();
    const term = String(text).trim().replace(/\s+/g, ' ').slice(0, 200);
    const list = await getTerms();
    const existing = term ? findDuplicate(list, term) : null;
    fillModal(existing || { term }, existing ? 'Cụm từ này đã được lưu — bạn có thể chỉnh sửa.' : '');
  }

  function openEdit(id) {
    const entry = byId.get(id);
    if (!entry) return;
    ensureUI();
    hideTip();
    fillModal(entry, '');
  }

  function fillModal(entry, warning) {
    editingId = entry.id || null;
    form.querySelector('h2').textContent = editingId ? 'Sửa cụm từ' : 'Lưu cụm từ mới';
    const warn = form.querySelector('.warn');
    warn.textContent = warning;
    warn.hidden = !warning;
    form.querySelector('.del').hidden = !editingId;
    form.querySelector('.link-err').hidden = true;
    form.querySelector('.form-err').hidden = true;
    form.term.value = entry.term || '';
    form.definition.value = entry.definition || '';
    form.link.value = entry.link || '';
    setColor(entry.color || COLORS[0]);
    overlay.hidden = false;
    const focusEl = form.term.value ? form.definition : form.term;
    setTimeout(() => focusEl.focus(), 0);
  }

  function closeModal() {
    if (overlay) overlay.hidden = true;
    editingId = null;
  }

  async function onSubmit(e) {
    e.preventDefault();
    const link = normalizeLink(form.link.value);
    const linkErr = form.querySelector('.link-err');
    const formErr = form.querySelector('.form-err');
    linkErr.hidden = link !== null;
    formErr.hidden = true;
    if (link === null) return;
    try {
      await saveTerm(
        { term: form.term.value, definition: form.definition.value, link, color: selectedColor },
        editingId
      );
      closeModal();
    } catch (err) {
      formErr.textContent = err.message;
      formErr.hidden = false;
    }
  }

  // ---------- Tooltip ----------

  let showT = null;
  let hideT = null;
  let currentMark = null;

  function showTip(mark) {
    const entry = byId.get(mark.dataset.qhId);
    if (!entry) return;
    ensureUI();
    currentMark = mark;
    tip.replaceChildren();
    tip.style.setProperty('--c', entry.color || COLORS[0]);

    const head = document.createElement('div');
    head.className = 'tip-head';
    const t = document.createElement('div');
    t.className = 'tip-term';
    t.textContent = entry.term;
    const edit = document.createElement('button');
    edit.className = 'icon-btn';
    edit.textContent = '✎ Sửa';
    edit.addEventListener('click', () => openEdit(entry.id));
    head.append(t, edit);

    const def = document.createElement('div');
    def.className = 'tip-def' + (entry.definition ? '' : ' empty');
    def.textContent = entry.definition || 'Chưa có định nghĩa';
    tip.append(head, def);

    if (entry.link) {
      const a = document.createElement('a');
      a.className = 'tip-link';
      a.href = entry.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = '🔗 ' + entry.link;
      a.title = entry.link;
      tip.append(a);
    }

    tip.hidden = false;
    const r = mark.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    tip.style.top = top + 'px';
    tip.style.left = left + 'px';
  }

  function hideTip() {
    clearTimeout(showT);
    clearTimeout(hideT);
    if (tip) tip.hidden = true;
    currentMark = null;
  }

  function scheduleHide() {
    clearTimeout(hideT);
    hideT = setTimeout(hideTip, 250);
  }

  document.addEventListener(
    'mouseover',
    (e) => {
      const mark = e.target.closest?.('mark.' + MARK);
      if (!mark) return;
      clearTimeout(hideT);
      if (mark === currentMark) return;
      clearTimeout(showT);
      showT = setTimeout(() => showTip(mark), 200);
    },
    true
  );
  document.addEventListener(
    'mouseout',
    (e) => {
      const mark = e.target.closest?.('mark.' + MARK);
      if (!mark || mark.contains(e.relatedTarget)) return;
      clearTimeout(showT);
      if (mark === currentMark) scheduleHide();
    },
    true
  );
  window.addEventListener(
    'scroll',
    (e) => {
      if (currentMark && e.target !== host) hideTip(); // ignore scrolling inside the tooltip
    },
    { passive: true, capture: true }
  );

  // ---------- Messages from background ----------

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'qh-open-add') {
      openModal(msg.text || window.getSelection()?.toString() || '');
    }
  });

  load();
})();
