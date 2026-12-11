'use strict';

// تجريبي: اعتراض مقاطع الصوت من MediaSource قبل تشغيلها.
// v1: رصد وتوثيق فقط — التنظيف المسبق يأتي في الإصدار التالي.

(() => {
  if (window.__almotasafihMusicTap) return;
  window.__almotasafihMusicTap = true;

  const origAppend = SourceBuffer.prototype.appendBuffer;
  SourceBuffer.prototype.appendBuffer = function (data) {
    try {
      const isAudio = this.mimeType && this.mimeType.startsWith('audio/');
      if (isAudio && data && data.byteLength > 0) {
        chrome.runtime.sendMessage({
          cmd: 'mse-audio-segment',
          bytes: data.byteLength
        }).catch(() => {});
      }
    } catch (e) {}
    return origAppend.call(this, data);
  };
})();
