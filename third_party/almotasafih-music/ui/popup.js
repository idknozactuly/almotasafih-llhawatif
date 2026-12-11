'use strict';

const $ = (id) => document.getElementById(id);
const statusEl = $('status');

$('files').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('pages/files.html') });
  window.close();
});

async function refreshStatus() {
  const res = await chrome.runtime.sendMessage({ cmd: 'live-status' }).catch(() => null);
  if (res && res.running) {
    statusEl.textContent = 'التنظيف المباشر يعمل — انقر لإيقافه';
    $('live').textContent = 'إيقاف التنظيف المباشر';
  } else {
    statusEl.textContent = '';
    $('live').textContent = 'تجريبي: تنظيف صوت هذا التبويب';
  }
}

$('live').addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({ cmd: 'live-status' }).catch(() => null);
  if (res && res.running) {
    await chrome.runtime.sendMessage({ cmd: 'live-stop' });
    await refreshStatus();
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  statusEl.textContent = 'جارٍ التشغيل… (قد يُنزَّل النموذج أول مرة)';
  const r = await chrome.runtime.sendMessage({ cmd: 'live-start', tabId: tab.id });
  statusEl.textContent = r.ok ? 'يعمل — الصوت سيتأخر قليلًا' : 'فشل: ' + (r.error || '');
  await refreshStatus();
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.cmd === 'engine-status') {
    if (msg.status === 'downloading') {
      statusEl.textContent = 'تنزيل النموذج: ' + Math.round((msg.done / msg.total) * 100) + '%';
    } else if (msg.status === 'error') {
      statusEl.textContent = 'خطأ: ' + msg.error;
    }
  }
});

refreshStatus();
