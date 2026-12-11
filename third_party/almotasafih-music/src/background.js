'use strict';

const OFFSCREEN_URL = 'src/offscreen.html';

async function hasOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT']
  });
  return contexts.length > 0;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['AUDIO_PLAYBACK'],
    justification: 'معالجة الصوت محليًا: فصل الأصوات عن الموسيقى'
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg.cmd) {
      case 'live-start': {
        try {
          await ensureOffscreen();
          const streamId = await chrome.tabCapture.getMediaStreamId({
            targetTabId: msg.tabId
          });
          const res = await chrome.runtime.sendMessage({
            cmd: 'offscreen-live-start', streamId, quality: msg.quality
          });
          sendResponse(res);
        } catch (e) {
          sendResponse({ ok: false, error: String(e) });
        }
        break;
      }
      case 'live-stop': {
        const res = await chrome.runtime.sendMessage({ cmd: 'offscreen-live-stop' })
          .catch(() => ({ ok: false, error: 'offscreen not running' }));
        sendResponse(res);
        break;
      }
      case 'live-status': {
        const res = await chrome.runtime.sendMessage({ cmd: 'offscreen-live-status' })
          .catch(() => ({ ok: false, running: false }));
        sendResponse(res);
        break;
      }
      default:
        sendResponse({ ok: false, error: 'unknown cmd' });
    }
  })();
  return true;
});
