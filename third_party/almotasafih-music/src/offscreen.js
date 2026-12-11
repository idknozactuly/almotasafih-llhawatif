'use strict';

let ctx = null;
let engine = null;
let captureNode = null;
let playNode = null;
let source = null;
let stream = null;
let accumL = [];
let accumR = [];
let accumLen = 0;
const PUSH = 44100;

function engineSend(m, transfer) {
  if (engine) engine.postMessage(m, transfer || []);
}

function startEngine(quality) {
  engine = new Worker(chrome.runtime.getURL('src/engine.worker.js'));
  engine.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'ready') chrome.runtime.sendMessage({ cmd: 'engine-status', status: 'ready', model: m.model, ep: m.ep }).catch(() => {});
    else if (m.type === 'progress') chrome.runtime.sendMessage({ cmd: 'engine-status', status: 'downloading', done: m.done, total: m.total }).catch(() => {});
    else if (m.type === 'error') chrome.runtime.sendMessage({ cmd: 'engine-status', status: 'error', error: m.error }).catch(() => {});
    else if (m.type === 'samples') playSamples(m);
  };
  engineSend({ type: 'load', quality });
}

function playSamples(m) {
  if (!playNode) return;
  playNode.port.postMessage({ idx: m.idx, l: m.left, r: m.right });
}

async function startLive(streamId, quality) {
  try {
    stopLive();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: streamId
        }
      },
      video: false
    });
    ctx = new AudioContext({ sampleRate: 44100, latencyHint: 'playback' });
    await ctx.audioWorklet.addModule(chrome.runtime.getURL('src/worklet.js'));
    source = ctx.createMediaStreamSource(stream);
    captureNode = new AudioWorkletNode(ctx, 'am-capture');
    playNode = new AudioWorkletNode(ctx, 'am-play', { outputChannelCount: [2] });
    captureNode.port.onmessage = (e) => {
      accumL.push(e.data.l);
      accumR.push(e.data.r);
      accumLen += e.data.l.length;
      if (accumLen >= PUSH) {
        const l = concat(accumL, accumLen);
        const r = concat(accumR, accumLen);
        accumL = []; accumR = []; accumLen = 0;
        engineSend({ type: 'stream-push', left: l, right: r }, [l.buffer, r.buffer]);
      }
    };
    source.connect(captureNode);
    playNode.connect(ctx.destination);
    startEngine(quality);
    chrome.runtime.sendMessage({ cmd: 'engine-status', status: 'running' }).catch(() => {});
    return { ok: true };
  } catch (e) {
    stopLive();
    return { ok: false, error: String(e) };
  }
}

function concat(arrs, total) {
  const out = new Float32Array(total);
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
}

function stopLive() {
  try { if (source) source.disconnect(); } catch (e) {}
  try { if (captureNode) captureNode.disconnect(); } catch (e) {}
  try { if (playNode) playNode.disconnect(); } catch (e) {}
  try { if (stream) stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
  try { if (ctx) ctx.close(); } catch (e) {}
  try { if (engine) engine.terminate(); } catch (e) {}
  source = captureNode = playNode = stream = ctx = engine = null;
  accumL = []; accumR = []; accumLen = 0;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg.cmd === 'offscreen-live-start') {
      sendResponse(await startLive(msg.streamId, msg.quality));
    } else if (msg.cmd === 'offscreen-live-stop') {
      stopLive();
      sendResponse({ ok: true });
    } else if (msg.cmd === 'offscreen-live-status') {
      sendResponse({ ok: true, running: !!engine });
    }
  })();
  return true;
});
