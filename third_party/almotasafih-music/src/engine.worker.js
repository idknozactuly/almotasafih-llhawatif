'use strict';
importScripts('../vendor/ort.min.js');

const SAMPLE_RATE = 44100;
const WINDOW = 343980;
const HOP = 88200;

const MODELS = {
  balanced: {
    id: 'htdemucs_ft_vocals_fp16',
    url: 'https://huggingface.co/StemSplitio/htdemucs-ft-vocals-onnx/resolve/main/htdemucs_ft_vocals_fp16weights.onnx',
    sha256: '0cbe651f535415c9d26a7bb614f7d322dd5a080fa0298f2e50f478030a994dce',
    bytes: 165612636
  },
  high: {
    id: 'htdemucs_ft_vocals_fp32',
    url: 'https://huggingface.co/StemSplitio/htdemucs-ft-vocals-onnx/resolve/main/htdemucs_ft_vocals.onnx',
    sha256: '8c5d5e2da1f27050240bb80236673307ee3b40d4b064066d9350f4d64bfd544d',
    bytes: 316446953
  }
};

let session = null;
let sessionModel = null;
let inL = new Float32Array(0);
let inR = new Float32Array(0);
let outL = new Map();
let outR = new Map();
let consumed = 0;
let emitted = 0;

function post(m) { self.postMessage(m); }

async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function modelDir() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('models', { create: true });
}

async function loadModel(quality, onProgress) {
  const model = MODELS[quality] || MODELS.balanced;
  if (session && sessionModel === model.id) return;
  const dir = await modelDir();
  let bytes = null;
  try {
    const fh = await dir.getFileHandle(model.id + '.onnx');
    const f = await fh.getFile();
    if (f.size === model.bytes) {
      bytes = await f.arrayBuffer();
      const hex = await sha256Hex(bytes);
      if (hex !== model.sha256) bytes = null;
    }
  } catch (e) { bytes = null; }

  if (!bytes) {
    post({ type: 'progress', stage: 'download', total: model.bytes, done: 0 });
    const resp = await fetch(model.url);
    if (!resp.ok) throw new Error('model download failed: ' + resp.status);
    const reader = resp.body.getReader();
    const chunks = [];
    let done = 0;
    for (;;) {
      const { value, done: fin } = await reader.read();
      if (fin) break;
      chunks.push(value);
      done += value.length;
      onProgress && post({ type: 'progress', stage: 'download', total: model.bytes, done });
    }
    const merged = new Uint8Array(done);
    let off = 0;
    for (const c of chunks) { merged.set(c, off); off += c.length; }
    const hex = await sha256Hex(merged.buffer);
    if (hex !== model.sha256) throw new Error('model sha256 mismatch');
    bytes = merged.buffer;
    const fh = await dir.getFileHandle(model.id + '.onnx', { create: true });
    const w = await fh.createWritable();
    await w.write(bytes);
    await w.close();
  }

  const eps = (typeof navigator !== 'undefined' && navigator.gpu)
    ? ['webgpu', 'wasm'] : ['wasm'];
  ort.env.wasm.wasmPaths = '../vendor/';
  session = await ort.InferenceSession.create(bytes, {
    executionProviders: eps,
    graphOptimizationLevel: 'all'
  });
  sessionModel = model.id;
  post({ type: 'ready', model: model.id, ep: eps[0] });
}

function buildWindowTensor(winL, winR) {
  const data = new Float32Array(2 * WINDOW);
  data.set(winL, 0);
  data.set(winR, WINDOW);
  return new ort.Tensor('float32', data, [1, 2, WINDOW]);
}

function outputToStereo(output) {
  const t = output.stems || output.vocals || Object.values(output)[0];
  const d = t.data;
  const n = t.dims[t.dims.length - 1];
  let nSrc = 1;
  let nCh = 2;
  if (t.dims.length === 4) { nSrc = t.dims[1]; nCh = t.dims[2]; }
  else if (t.dims.length === 3) { nSrc = t.dims[0]; nCh = t.dims[1]; }
  const vocals = nSrc - 1;
  const base = vocals * nCh * n;
  const L = d.slice(base, base + n);
  const R = d.slice(base + n, base + 2 * n);
  return [L, R, n];
}

const hann = (() => {
  const h = new Float32Array(WINDOW);
  for (let i = 0; i < WINDOW; i++) h[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (WINDOW - 1)));
  return h;
})();

async function processReady(onEmit) {
  while (inL.length - consumed >= WINDOW) {
    const wL = inL.subarray(consumed, consumed + WINDOW);
    const wR = inR.subarray(consumed, consumed + WINDOW);
    const feeds = {};
    const inName = session.inputNames[0];
    feeds[inName] = buildWindowTensor(wL, wR);
    const out = await session.run(feeds);
    const [vL, vR, n] = outputToStereo(out);
    for (let i = 0; i < n; i++) {
      const abs = consumed + i;
      if (abs >= emitted) {
        const w = hann[i] * 1.9;
        outL.set(abs, (outL.get(abs) || 0) + vL[i] * w);
        outR.set(abs, (outR.get(abs) || 0) + vR[i] * w);
      }
    }
    consumed += HOP;
    const BATCH = 4410;
    while (emitted < consumed) {
      const n = Math.min(BATCH, consumed - emitted);
      const bl = new Float32Array(n);
      const br = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        bl[i] = outL.get(emitted + i) || 0;
        br[i] = outR.get(emitted + i) || 0;
        outL.delete(emitted + i);
        outR.delete(emitted + i);
      }
      onEmit(emitted, bl, br);
      emitted += n;
    }
  }
}

function appendInput(l, r) {
  const nl = new Float32Array(inL.length + l.length);
  nl.set(inL); nl.set(l, inL.length);
  inL = nl;
  const nr = new Float32Array(inR.length + r.length);
  nr.set(inR); nr.set(r, inR.length);
  inR = nr;
}

async function flush(onEmit) {
  const tail = WINDOW - (inL.length - consumed);
  if (tail > 0 && tail < WINDOW) {
    appendInput(new Float32Array(tail), new Float32Array(tail));
  }
  await processReady(onEmit);
  const BATCH = 4410;
  while (emitted < inL.length) {
    const n = Math.min(BATCH, inL.length - emitted);
    const bl = new Float32Array(n);
    const br = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      bl[i] = outL.get(emitted + i) || 0;
      br[i] = outR.get(emitted + i) || 0;
    }
    onEmit(emitted, bl, br);
    emitted += n;
  }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    switch (m.type) {
      case 'load':
        await loadModel(m.quality);
        break;
      case 'stream-push': {
        appendInput(new Float32Array(m.left), new Float32Array(m.right));
        await processReady((idx, l, r) => {
          post({ type: 'samples', idx, left: l, right: r }, [l.buffer, r.buffer]);
        });
        post({ type: 'pushed', queued: inL.length - consumed });
        break;
      }
      case 'stream-flush': {
        await flush((idx, l, r) => {
          post({ type: 'samples', idx, left: l, right: r }, [l.buffer, r.buffer]);
        });
        post({ type: 'flushed', total: emitted });
        break;
      }
      case 'reset':
        inL = new Float32Array(0); inR = new Float32Array(0);
        outL = new Map(); outR = new Map();
        consumed = 0; emitted = 0;
        post({ type: 'reset' });
        break;
    }
  } catch (err) {
    post({ type: 'error', error: String(err && err.message || err) });
  }
};
