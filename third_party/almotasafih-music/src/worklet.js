'use strict';

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunk = new Float32Array(128 * 2);
    this.off = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const l = input[0] || silence();
    const r = input[1] || input[0] || silence();
    for (let i = 0; i < 128; i++) {
      this.chunk[this.off * 2] = l[i];
      this.chunk[this.off * 2 + 1] = r[i];
      this.off++;
    }
    if (this.off === 128) {
      this.port.postMessage({ l: this.chunk.slice(0, 128), r: this.chunk.slice(128) });
      this.off = 0;
    }
    return true;
  }
}

const gSilence = new Float32Array(128);
function silence() { return gSilence; }

class PlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Map();
    this.playIdx = 0;
    this.port.onmessage = (e) => {
      const { idx, l, r } = e.data;
      this.buffer.set(idx, [l, r]);
    };
  }
  process(_inputs, outputs) {
    const out = outputs[0];
    const l = out[0];
    const r = out[1] || out[0];
    for (let i = 0; i < 128; i++) {
      const s = this.buffer.get(this.playIdx + i);
      l[i] = s ? s[0][i] : 0;
      r[i] = s ? s[1][i] : 0;
    }
    for (let i = 0; i < 128; i++) this.buffer.delete(this.playIdx + i);
    this.playIdx += 128;
    return true;
  }
}

registerProcessor('am-capture', CaptureProcessor);
registerProcessor('am-play', PlaybackProcessor);
