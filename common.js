// Shared helpers for content script and popup.
globalThis.QH = globalThis.QH || (() => {
  const COLORS = ['#fff176', '#a5d6a7', '#90caf9', '#f48fb1', '#ffcc80', '#ce93d8'];

  const norm = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // '' = empty, null = invalid, otherwise a normalized http(s) URL.
  function normalizeLink(input) {
    let s = String(input || '').trim();
    if (!s) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
    try {
      const u = new URL(s);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
    } catch {
      return null;
    }
  }

  async function getTerms() {
    const { terms = [] } = await chrome.storage.local.get('terms');
    return Array.isArray(terms) ? terms : [];
  }

  function findDuplicate(list, term, exceptId) {
    const key = norm(term);
    return list.find((t) => t.id !== exceptId && norm(t.term) === key) || null;
  }

  // data: { term, definition, link, color }. Returns the saved entry.
  async function saveTerm(data, id) {
    const list = await getTerms();
    const now = Date.now();
    const clean = {
      term: String(data.term || '').trim().replace(/\s+/g, ' '),
      definition: String(data.definition || '').trim(),
      link: data.link || '',
      color: data.color || COLORS[0],
    };
    if (!clean.term) throw new Error('Cụm từ không được để trống');
    const dup = findDuplicate(list, clean.term, id);
    if (dup) throw new Error(`Cụm từ "${dup.term}" đã tồn tại`);

    let entry;
    const idx = id ? list.findIndex((t) => t.id === id) : -1;
    if (idx >= 0) {
      entry = { ...list[idx], ...clean, updatedAt: now };
      list[idx] = entry;
    } else {
      entry = { id: uid(), ...clean, createdAt: now, updatedAt: now };
      list.push(entry);
    }
    await chrome.storage.local.set({ terms: list });
    return entry;
  }

  async function deleteTerm(id) {
    const list = await getTerms();
    await chrome.storage.local.set({ terms: list.filter((t) => t.id !== id) });
  }

  // Merge an exported JSON array into storage (same term = update). Returns { added, updated }.
  async function importTerms(data) {
    if (!Array.isArray(data)) throw new Error('File phải chứa một mảng cụm từ');
    const list = await getTerms();
    const index = new Map(list.map((t, i) => [norm(t.term), i]));
    const now = Date.now();
    let added = 0;
    let updated = 0;
    for (const raw of data) {
      const term = String(raw?.term || '').trim().replace(/\s+/g, ' ');
      if (!term) continue;
      const entry = {
        term,
        definition: String(raw.definition || ''),
        link: normalizeLink(raw.link) || '',
        color: COLORS.includes(raw.color) ? raw.color : COLORS[0],
      };
      const i = index.get(norm(term));
      if (i != null) {
        list[i] = { ...list[i], ...entry, updatedAt: now };
        updated++;
      } else {
        index.set(norm(term), list.length);
        list.push({ id: uid(), ...entry, createdAt: raw.createdAt || now, updatedAt: now });
        added++;
      }
    }
    await chrome.storage.local.set({ terms: list });
    return { added, updated };
  }

  function exportTerms(list) {
    const blob = new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `term-highlighter-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return {
    COLORS, norm, uid, normalizeLink, getTerms, findDuplicate, saveTerm, deleteTerm, importTerms, exportTerms,
  };
})();
