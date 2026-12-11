'use strict';

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
let clean = null;

const worker = new Worker(chrome.runtime.getURL('../src/engine.worker.js'));

function setProgress(frac) {
  $('bar').style.display = 'block';
  $('fill').style.width = Math.round(frac * 100) + '%';
}

worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'progress') {
    setProgress(m.done / m.total * 0.3);
    statusEl.textContent = 'تنزيل النموذج: ' + Math.round((m.done / m.total) * 100) + '%';
  } else if (m.type === 'ready') {
    statusEl.textContent = 'النموذج جاهز';
  } else if (m.type === 'samples') {
    collect(m);
    setProgress(0.3 + 0.7 * (m.idx / totalFrames));
  } else if (m.type === 'flushed') {
    finish();
  } else if (m.type === 'error') {
    statusEl.textContent = 'خطأ: ' + m.error;
  }
};

let outL = null;
let outR = null;
let totalFrames = 0;

function collect(m) {
  const len = Math.min(m.left.length, Math.max(0, totalFrames - m.idx));
  if (len <= 0) return;
  outL.set(m.left.subarray(0, len), m.idx);
  outR.set(m.right.subarray(0, len), m.idx);
}

async function handleFile(file) {
  statusEl.textContent = 'قراءة الملف…';
  clean = null;
  $('save').style.display = 'none';
  const buf = await file.arrayBuffer();
  const ctx = new AudioContext({ sampleRate: 44100 });
  const audio = await ctx.decodeAudioData(buf);
  await ctx.close();
  const left = audio.getChannelData(0);
  const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left;
  totalFrames = left.length;
  outL = new Float32Array(totalFrames);
  outR = new Float32Array(totalFrames);
  statusEl.textContent = 'فصل الموسيقى… (قد يستغرق عدة دقائق)';;
  setProgress(0.3);
  worker.postMessage({ type: 'stream-push', left, right }, [left.buffer, right.buffer]);
  worker.postMessage({ type: 'stream-flush' });
}

function finish() {
  setProgress(1);
  statusEl.textContent = 'اكتمل — يمكنك تنزيل الملف النظيف';
  clean = encodeWav(outL, outR, 44100);
  const url = URL.createObjectURL(new Blob([clean], { type: 'audio/wav' }));
  const a = $('save');
  a.href = url;
  a.download = 'clean-' + Date.now() + '.wav';
  a.style.display = 'inline-block';
}

function encodeWav(l, r, rate) {
  const n = l.length;
  const buf = new ArrayBuffer(44 + n * 4);
  const v = new DataView(buf);
  const w = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, l[i])) * 32767, true);
    v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r[i])) * 32767, true);
  }
  return buf;
}

const drop = $('drop');
drop.addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { if (e.target.files[0]) handleFile(e.target.files[0]); });
drop.addEventListener('dragover', (e) => { e.preventDefault(); });
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});
