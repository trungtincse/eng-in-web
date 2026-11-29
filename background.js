chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'qh-add',
      title: 'Lưu cụm từ "%s"',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: 'qh-add-blank',
      title: 'Thêm cụm từ mới…',
      contexts: ['page'],
    });
  });
  chrome.action.setBadgeBackgroundColor({ color: '#f9a825' });
});

// Send a message to the content script; inject it first if the tab was
// opened before the extension was installed/reloaded.
async function sendToTab(tabId, msg, frameId = 0) {
  const opts = { frameId };
  try {
    await chrome.tabs.sendMessage(tabId, msg, opts);
  } catch {
    try {
      const target = { tabId, frameIds: [frameId] };
      await chrome.scripting.insertCSS({ target, files: ['content.css'] });
      await chrome.scripting.executeScript({ target, files: ['common.js', 'content.js'] });
      await chrome.tabs.sendMessage(tabId, msg, opts);
    } catch (e) {
      // Restricted pages (chrome://, Web Store, …) cannot be scripted.
      console.warn('Term Highlighter: cannot open on this page', e);
    }
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  const text = info.menuItemId === 'qh-add' ? info.selectionText || '' : '';
  sendToTab(tab.id, { type: 'qh-open-add', text }, info.frameId || 0);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'add-term' && tab?.id) sendToTab(tab.id, { type: 'qh-open-add' }, 0);
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === 'qh-count' && sender.tab?.id != null) {
    chrome.action.setBadgeText({
      tabId: sender.tab.id,
      text: msg.count > 0 ? String(msg.count > 999 ? '999+' : msg.count) : '',
    });
  }
});
