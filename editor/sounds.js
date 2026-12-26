/* 內建配樂與音效：全部用 Web Audio 即時合成，不含任何錄音檔，沒有版權問題。
 * 提供 window.MLSUB_SOUNDS = { list, render(key) → Promise<AudioBuffer> }
 */
(() => {
'use strict';

const RATE = 48000;

// ---------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = s => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

/** 共用的白噪音緩衝（每次合成各自產生，結果可重現） */
function noiseBuffer(oc, rnd, sec = 2) {
  const b = oc.createBuffer(1, Math.ceil(sec * oc.sampleRate), oc.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
  return b;
}

/** 振幅包絡：attack 後以指數衰減到 0 */
function envGain(oc, t, a, peak, decay, out) {
  const g = oc.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
  g.gain.setValueAtTime(0, t + a + decay + 0.01);
  g.connect(out);
  return g;
}

function tone(oc, out, { t = 0, type = 'sine', f, f2, glide, a = 0.005, peak = 0.5, decay = 0.3, detune = 0 }) {
  const o = oc.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + (glide || decay));
  o.detune.value = detune;
  o.connect(envGain(oc, t, a, peak, decay, out));
  o.start(t);
  o.stop(t + a + decay + 0.05);
  return o;
}

function noise(oc, out, nb, { t = 0, type = 'bandpass', f = 1000, f2, glide, q = 1, a = 0.002, peak = 0.5, decay = 0.1, pan = 0 }) {
  const s = oc.createBufferSource();
  s.buffer = nb;
  s.loop = true;
  const flt = oc.createBiquadFilter();
  flt.type = type;
  flt.frequency.setValueAtTime(f, t);
  if (f2) flt.frequency.exponentialRampToValueAtTime(f2, t + (glide || decay));
  flt.Q.value = q;
  s.connect(flt);
  let node = flt;
  if (pan && oc.createStereoPanner) {
    const p = oc.createStereoPanner();
    p.pan.value = pan;
    flt.connect(p);
    node = p;
  }
  node.connect(envGain(oc, t, a, peak, decay, out));
  s.start(t, (t * 7.31) % 1.5);
  s.stop(t + a + decay + 0.05);
}

/** 人工殘響（衰減噪音當脈衝響應） */
function reverb(oc, rnd, sec, wet, out) {
  const len = Math.ceil(sec * oc.sampleRate);
  const ir = oc.createBuffer(2, len, oc.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  const conv = oc.createConvolver();
  conv.buffer = ir;
  const g = oc.createGain();
  g.gain.value = wet;
  conv.connect(g);
  g.connect(out);
  return conv;
}

// ---------------------------------------------------------------------
// 樂器
// ---------------------------------------------------------------------
const drums = {
  kick(oc, out, t, v = 1) {
    tone(oc, out, { t, f: 150, f2: 42, glide: 0.14, a: 0.002, peak: 0.95 * v, decay: 0.32 });
    tone(oc, out, { t, type: 'triangle', f: 1200, f2: 200, glide: 0.01, a: 0.001, peak: 0.08 * v, decay: 0.015 });
  },
  snare(oc, out, nb, t, v = 1) {
    noise(oc, out, nb, { t, type: 'highpass', f: 1600, q: 0.7, peak: 0.42 * v, decay: 0.17 });
    tone(oc, out, { t, type: 'triangle', f: 210, f2: 160, a: 0.001, peak: 0.35 * v, decay: 0.09 });
  },
  clap(oc, out, nb, t, v = 1) {
    for (let i = 0; i < 3; i++) noise(oc, out, nb, { t: t + i * 0.011, f: 1300, q: 1.4, peak: 0.45 * v, decay: 0.018 });
    noise(oc, out, nb, { t: t + 0.033, f: 1300, q: 1.2, peak: 0.4 * v, decay: 0.13 });
  },
  hat(oc, out, nb, t, v = 1, open = false) {
    noise(oc, out, nb, { t, type: 'highpass', f: 7500, q: 0.8, peak: 0.16 * v, decay: open ? 0.22 : 0.035 });
  },
};

function pluck(oc, out, t, f, { peak = 0.16, decay = 0.35, cutoff = 3200 } = {}) {
  const lp = oc.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(cutoff, t);
  lp.frequency.exponentialRampToValueAtTime(300, t + decay);
  const g = envGain(oc, t, 0.003, peak, decay, out);
  lp.connect(g);
  for (const [type, det] of [['sawtooth', -6], ['square', 6]]) {
    const o = oc.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = det;
    o.connect(lp);
    o.start(t);
    o.stop(t + decay + 0.05);
  }
}

/** 電鋼琴：基音 + 快速衰減的高次泛音 */
function epiano(oc, out, t, f, { peak = 0.13, decay = 1.8 } = {}) {
  tone(oc, out, { t, f, a: 0.006, peak, decay });
  tone(oc, out, { t, f: f * 2, a: 0.002, peak: peak * 0.35, decay: 0.35 });
  tone(oc, out, { t, f: f * 7.02, a: 0.001, peak: peak * 0.06, decay: 0.08 });
}

function bass(oc, out, t, f, { peak = 0.38, len = 0.4 } = {}) {
  const lp = oc.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 520;
  const g = oc.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.008);
  g.gain.setValueAtTime(peak, t + len * 0.75);
  g.gain.linearRampToValueAtTime(0, t + len);
  lp.connect(g);
  g.connect(out);
  for (const type of ['triangle', 'sawtooth']) {
    const o = oc.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const og = oc.createGain();
    og.gain.value = type === 'sawtooth' ? 0.35 : 1;
    o.connect(og);
    og.connect(lp);
    o.start(t);
    o.stop(t + len + 0.05);
  }
}

/** 柔和的長音鋪底：三個微走音的鋸齒波 + 低通 */
function pad(oc, out, t, freqs, len, { peak = 0.06, attack = 1.2, release = 1.6, cutoff = 1100 } = {}) {
  const lp = oc.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = cutoff;
  lp.Q.value = 0.5;
  const g = oc.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + len);
  g.gain.linearRampToValueAtTime(0, t + len + release);
  lp.connect(g);
  g.connect(out);
  for (const f of freqs) {
    for (const det of [-9, 0, 9]) {
      const o = oc.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + len + release + 0.05);
    }
  }
}

function bell(oc, out, t, f, peak = 0.08) {
  tone(oc, out, { t, f, a: 0.002, peak, decay: 1.6 });
  tone(oc, out, { t, f: f * 2.76, a: 0.001, peak: peak * 0.25, decay: 0.5 });
  tone(oc, out, { t, f: f * 5.4, a: 0.001, peak: peak * 0.08, decay: 0.2 });
}

// ---------------------------------------------------------------------
// 音效
// ---------------------------------------------------------------------
const SFX = {
  ding: { label: '叮（提示）', dur: 1.6, build(oc, out) {
    for (const [mul, p] of [[1, 0.5], [2, 0.18], [3, 0.06]]) tone(oc, out, { f: 1318.5 * mul, a: 0.002, peak: p, decay: 1.4 / mul });
  } },
  chime: { label: '成功音', dur: 1.5, build(oc, out) {
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => {
      tone(oc, out, { t: i * 0.085, f, a: 0.003, peak: 0.32, decay: 0.9 });
      tone(oc, out, { t: i * 0.085, type: 'triangle', f: f * 2, a: 0.002, peak: 0.05, decay: 0.3 });
    });
  } },
  pop: { label: '啵（出現）', dur: 0.25, build(oc, out, rnd, nb) {
    tone(oc, out, { f: 950, f2: 260, glide: 0.07, a: 0.002, peak: 0.85, decay: 0.11 });
    noise(oc, out, nb, { f: 2500, q: 2, peak: 0.12, decay: 0.012 });
  } },
  click: { label: '點擊', dur: 0.12, build(oc, out, rnd, nb) {
    noise(oc, out, nb, { type: 'highpass', f: 2500, peak: 0.6, decay: 0.012 });
    tone(oc, out, { f: 1900, a: 0.001, peak: 0.25, decay: 0.025 });
  } },
  whoosh: { label: '咻（轉場）', dur: 0.9, build(oc, out, rnd, nb) {
    const p = oc.createStereoPanner ? oc.createStereoPanner() : null;
    const dest = p || out;
    if (p) {
      p.pan.setValueAtTime(-0.8, 0);
      p.pan.linearRampToValueAtTime(0.8, 0.8);
      p.connect(out);
    }
    const s = oc.createBufferSource();
    s.buffer = nb;
    s.loop = true;
    const bp = oc.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(250, 0);
    bp.frequency.exponentialRampToValueAtTime(3200, 0.42);
    bp.frequency.exponentialRampToValueAtTime(700, 0.85);
    const g = oc.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.linearRampToValueAtTime(0.9, 0.4);
    g.gain.exponentialRampToValueAtTime(0.001, 0.86);
    s.connect(bp); bp.connect(g); g.connect(dest);
    s.start(0); s.stop(0.9);
  } },
  riser: { label: '上升（期待感）', dur: 2.3, build(oc, out, rnd, nb) {
    const s = oc.createBufferSource();
    s.buffer = nb;
    s.loop = true;
    const bp = oc.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2;
    bp.frequency.setValueAtTime(350, 0);
    bp.frequency.exponentialRampToValueAtTime(7000, 2.1);
    const g = oc.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.linearRampToValueAtTime(0.7, 2.05);
    g.gain.linearRampToValueAtTime(0, 2.15);
    s.connect(bp); bp.connect(g); g.connect(out);
    s.start(0); s.stop(2.2);
    const o = oc.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(110, 0);
    o.frequency.exponentialRampToValueAtTime(880, 2.1);
    const lp = oc.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    const og = oc.createGain();
    og.gain.setValueAtTime(0, 0);
    og.gain.linearRampToValueAtTime(0.12, 2.05);
    og.gain.linearRampToValueAtTime(0, 2.15);
    o.connect(lp); lp.connect(og); og.connect(out);
    o.start(0); o.stop(2.2);
  } },
  boom: { label: '重擊（震撼）', dur: 1.8, build(oc, out, rnd, nb) {
    tone(oc, out, { f: 95, f2: 32, glide: 0.9, a: 0.003, peak: 1, decay: 1.5 });
    noise(oc, out, nb, { type: 'lowpass', f: 1400, f2: 120, glide: 0.5, q: 0.7, a: 0.001, peak: 0.6, decay: 0.6 });
    noise(oc, out, nb, { type: 'highpass', f: 3000, a: 0.001, peak: 0.2, decay: 0.05 });
  } },
  shutter: { label: '相機快門', dur: 0.3, build(oc, out, rnd, nb) {
    for (const t of [0, 0.075]) {
      noise(oc, out, nb, { t, f: 3200, q: 0.9, peak: 0.7, decay: 0.028 });
      noise(oc, out, nb, { t: t + 0.004, type: 'lowpass', f: 600, peak: 0.45, decay: 0.03 });
    }
  } },
  beep: { label: '嗶（消音用）', dur: 1, build(oc, out) {
    const o = oc.createOscillator();
    o.frequency.value = 1000;
    const g = oc.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.linearRampToValueAtTime(0.5, 0.005);
    g.gain.setValueAtTime(0.5, 0.995);
    g.gain.linearRampToValueAtTime(0, 1);
    o.connect(g); g.connect(out);
    o.start(0); o.stop(1);
  } },
  error: { label: '錯誤 / 答錯', dur: 0.5, build(oc, out) {
    const lp = oc.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    lp.connect(out);
    for (const t of [0, 0.17]) {
      const o = oc.createOscillator();
      o.type = 'square';
      o.frequency.value = 196;
      const g = oc.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.3, t + 0.005);
      g.gain.setValueAtTime(0.3, t + 0.12);
      g.gain.linearRampToValueAtTime(0, t + 0.14);
      o.connect(g); g.connect(lp);
      o.start(t); o.stop(t + 0.15);
    }
  } },
  typing: { label: '打字聲', dur: 2.3, build(oc, out, rnd, nb) {
    let t = 0.02;
    while (t < 2.1) {
      const pan = rnd() * 0.6 - 0.3;
      noise(oc, out, nb, { t, f: 2600 + rnd() * 1800, q: 1.5, peak: 0.35 + rnd() * 0.25, decay: 0.018, pan });
      noise(oc, out, nb, { t: t + 0.003, type: 'lowpass', f: 450, peak: 0.25, decay: 0.03, pan });
      t += 0.07 + rnd() * 0.1 + (rnd() < 0.12 ? 0.18 : 0);
    }
  } },
  applause: { label: '掌聲', dur: 3.4, build(oc, out, rnd, nb) {
    const N = 520;
    for (let i = 0; i < N; i++) {
      const t = rnd() * 3.1;
      const dens = Math.min(1, t / 0.35) * Math.min(1, (3.2 - t) / 1.1);
      if (rnd() > dens) continue;
      noise(oc, out, nb, { t, f: 900 + rnd() * 1800, q: 0.9 + rnd(), peak: 0.12 + rnd() * 0.16, decay: 0.025 + rnd() * 0.035, pan: rnd() * 1.6 - 0.8 });
    }
  } },
  drumroll: { label: '鼓聲（揭曉）', dur: 3.4, build(oc, out, rnd, nb) {
    let t = 0;
    let gap = 0.11;
    while (t < 1.7) {
      drums.snare(oc, out, nb, t, 0.25 + 0.5 * t / 1.7);
      t += gap;
      gap = Math.max(0.035, gap * 0.93);
    }
    drums.kick(oc, out, 1.75, 1);
    drums.snare(oc, out, nb, 1.75, 0.9);
    noise(oc, out, nb, { t: 1.75, type: 'highpass', f: 4500, q: 0.6, a: 0.002, peak: 0.45, decay: 1.5 });
  } },
};

// ---------------------------------------------------------------------
// 配樂（可無縫循環）
// ---------------------------------------------------------------------
const BGM = {
  upbeat: { label: '輕快活潑', desc: '120 BPM・適合介紹、開箱', bpm: 120, bars: 8, tail: 1, build(oc, out, rnd, nb) {
    const beat = 60 / this.bpm;
    const chords = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]]; // C G Am F
    const rv = reverb(oc, rnd, 1.2, 0.18, out);
    for (let bar = 0; bar < this.bars; bar++) {
      const t0 = bar * 4 * beat;
      const ch = chords[bar % 4];
      for (let b = 0; b < 4; b++) {
        const t = t0 + b * beat;
        drums.kick(oc, out, t, 0.85);
        if (b % 2) drums.clap(oc, out, nb, t, 0.7);
        drums.hat(oc, out, nb, t + beat / 2, 0.9, b === 3);
        bass(oc, out, t, midi(ch[0] - 24), { len: beat * 0.45 });
        bass(oc, out, t + beat / 2, midi(ch[0] - 12), { len: beat * 0.4, peak: 0.26 });
        for (const n of ch) pluck(oc, out, t + beat / 2, midi(n), { peak: 0.07, decay: 0.22 });
        for (const n of ch) pluck(oc, rv, t + beat / 2, midi(n), { peak: 0.03, decay: 0.22 });
      }
      if (bar >= 4) {
        const arp = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[1] + 12];
        for (let k = 0; k < 8; k++) bell(oc, rv, t0 + k * beat / 2, midi(arp[k % 4]), 0.05);
      }
    }
  } },
  chill: { label: '輕鬆 Lo-fi', desc: '84 BPM・適合 Vlog、旅遊、生活', bpm: 84, bars: 8, tail: 2.5, build(oc, out, rnd, nb) {
    const beat = 60 / this.bpm;
    const sw = beat * 0.58; // 搖擺的後半拍
    const chords = [[65, 69, 72, 76], [64, 67, 71, 74], [62, 65, 69, 72], [60, 64, 67, 71]]; // Fmaj7 Em7 Dm7 Cmaj7
    const rv = reverb(oc, rnd, 2.2, 0.35, out);
    const lp = oc.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5200;
    lp.connect(out);
    for (let bar = 0; bar < this.bars; bar++) {
      const t0 = bar * 4 * beat;
      const ch = chords[bar % 4];
      ch.forEach((n, i) => {
        epiano(oc, lp, t0 + i * 0.022, midi(n), { peak: 0.08, decay: 2.4 });
        epiano(oc, rv, t0 + i * 0.022, midi(n), { peak: 0.04, decay: 2.4 });
      });
      ch.slice(1).forEach((n, i) => epiano(oc, lp, t0 + 2.5 * beat + i * 0.02, midi(n), { peak: 0.045, decay: 1.2 }));
      bass(oc, lp, t0, midi(ch[0] - 24), { len: beat * 1.6, peak: 0.3 });
      bass(oc, lp, t0 + 2.5 * beat, midi(ch[0] - 24), { len: beat * 1.2, peak: 0.24 });
      for (let b = 0; b < 4; b++) {
        const t = t0 + b * beat;
        if (b === 0 || b === 2) drums.kick(oc, lp, t, 0.6);
        if (b === 2 && bar % 2) drums.kick(oc, lp, t + sw, 0.4);
        if (b % 2) drums.snare(oc, lp, nb, t, 0.38);
        drums.hat(oc, lp, nb, t, 0.45);
        drums.hat(oc, lp, nb, t + sw, 0.3);
      }
      if (bar % 2 === 1) {
        const mel = [ch[3] + 12, ch[2] + 12, ch[1] + 12];
        mel.forEach((n, i) => bell(oc, rv, t0 + (1 + i * 0.75) * beat, midi(n), 0.035));
      }
    }
  } },
  ambient: { label: '溫和氛圍', desc: '無鼓・適合訪談、說明、旁白', bpm: 60, bars: 4, tail: 3, build(oc, out, rnd) {
    const bar = 4;
    const chords = [[48, 55, 64, 71], [45, 52, 60, 67], [41, 48, 57, 64], [43, 50, 59, 62]]; // Cmaj7 Am7 Fmaj7 G
    const rv = reverb(oc, rnd, 3.5, 0.55, out);
    chords.forEach((ch, i) => {
      pad(oc, out, i * bar, ch.map(midi), bar - 0.4, { peak: 0.04, attack: 1.4, release: 2.2, cutoff: 1000 });
      pad(oc, rv, i * bar, ch.map(midi), bar - 0.4, { peak: 0.03, attack: 1.4, release: 2.2, cutoff: 1000 });
      tone(oc, out, { t: i * bar, f: midi(ch[0] - 12), a: 0.8, peak: 0.16, decay: bar + 0.6 });
    });
    const scale = [72, 74, 76, 79, 81, 84];
    for (let k = 0; k < 16; k++) {
      if (rnd() < 0.35) continue;
      bell(oc, rv, k + rnd() * 0.15, midi(scale[Math.floor(rnd() * scale.length)]), 0.045);
    }
  } },
  tech: { label: '科技 / 資訊感', desc: '110 BPM・適合新聞、評論、教學', bpm: 110, bars: 8, tail: 1.5, build(oc, out, rnd, nb) {
    const beat = 60 / this.bpm;
    const chords = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]]; // Am F C G
    const rv = reverb(oc, rnd, 1.6, 0.25, out);
    for (let bar = 0; bar < this.bars; bar++) {
      const t0 = bar * 4 * beat;
      const ch = chords[bar % 4];
      pad(oc, out, t0, ch.map(n => midi(n - 12)), 4 * beat - 0.2, { peak: 0.025, attack: 0.4, release: 0.6, cutoff: 1400 });
      const arp = [ch[0], ch[1], ch[2], ch[0] + 12, ch[2], ch[1], ch[0] + 12, ch[2] + 12];
      for (let k = 0; k < 16; k++) {
        const t = t0 + k * beat / 4;
        pluck(oc, out, t, midi(arp[k % 8] + 12), { peak: 0.05, decay: 0.16, cutoff: 2600 });
        if (k % 4 === 2) pluck(oc, rv, t, midi(arp[k % 8] + 12), { peak: 0.03, decay: 0.16, cutoff: 2600 });
      }
      for (let b = 0; b < 4; b++) {
        const t = t0 + b * beat;
        if (b === 0 || b === 2 || (b === 3 && bar % 2)) drums.kick(oc, out, t + (b === 3 ? beat / 2 : 0), 0.7);
        if (bar >= 2 && b % 2) drums.snare(oc, out, nb, t, 0.35);
        drums.hat(oc, out, nb, t + beat / 2, 0.6);
        bass(oc, out, t, midi(ch[0] - 24), { len: beat * 0.8, peak: 0.28 });
      }
    }
  } },
};

// ---------------------------------------------------------------------
// 對外介面
// ---------------------------------------------------------------------
const list = [
  ...Object.entries(BGM).map(([k, d]) => ({ key: 'bgm-' + k, kind: 'bgm', label: d.label, desc: d.desc, dur: d.bars * 4 * 60 / d.bpm })),
  ...Object.entries(SFX).map(([k, d]) => ({ key: 'sfx-' + k, kind: 'sfx', label: d.label, dur: d.dur })),
];

const cache = new Map();

async function renderKey(key) {
  const [kind, name] = key.split(/-(.+)/);
  const def = kind === 'bgm' ? BGM[name] : SFX[name];
  if (!def) throw new Error('unknown sound ' + key);
  const rnd = mulberry32(hash(key));
  const loopDur = kind === 'bgm' ? def.bars * 4 * 60 / def.bpm : def.dur;
  const tail = kind === 'bgm' ? def.tail || 0 : 0;
  const len = Math.ceil((loopDur + tail) * RATE);
  const oc = new OfflineAudioContext(2, len, RATE);
  const out = oc.createGain();
  out.connect(oc.destination);
  const nb = noiseBuffer(oc, rnd, 2);
  def.build(oc, out, rnd, nb);
  const rendered = await oc.startRendering();

  // 配樂：把超出一個循環的殘響尾巴疊回開頭，循環播放時才不會有斷點
  const n = Math.round(loopDur * RATE);
  const buf = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: RATE });
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) {
    const src = rendered.getChannelData(ch);
    const dst = buf.getChannelData(ch);
    dst.set(src.subarray(0, n));
    for (let i = n; i < src.length; i++) dst[i - n] += src[i];
    for (let i = 0; i < n; i++) { const v = Math.abs(dst[i]); if (v > peak) peak = v; }
  }
  // 音量標準化
  const target = kind === 'bgm' ? 0.8 : 0.9;
  if (peak > 0) {
    const k = target / peak;
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] *= k;
    }
  }
  return buf;
}

function render(key) {
  if (!cache.has(key)) cache.set(key, renderKey(key).catch(err => { cache.delete(key); throw err; }));
  return cache.get(key);
}

window.MLSUB_SOUNDS = { list, render, RATE };
})();
