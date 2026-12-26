/**
 * Original late-night jazz and bar room tone, built with the Web Audio API.
 * Nothing here is a recording.
 */

const CHORDS = [
  [146.83, 174.61, 220.0, 261.63, 329.63],
  [196.0, 246.94, 293.66, 349.23, 440.0],
  [130.81, 164.81, 196.0, 246.94, 329.63],
  [110.0, 130.81, 164.81, 196.0, 261.63],
  [146.83, 174.61, 220.0, 277.18, 329.63],
  [164.81, 196.0, 246.94, 311.13, 392.0],
  [110.0, 138.59, 164.81, 207.65, 261.63],
  [146.83, 185.0, 220.0, 261.63, 349.23],
];

const WALK = [
  [73.42, 87.31, 110.0, 98.0],
  [98.0, 123.47, 146.83, 92.5],
  [65.41, 82.41, 98.0, 77.78],
  [55.0, 65.41, 82.41, 73.42],
  [73.42, 92.5, 110.0, 82.41],
  [82.41, 98.0, 123.47, 87.31],
  [55.0, 69.3, 82.41, 77.78],
  [73.42, 87.31, 110.0, 103.83],
];

const SAX_LINE = [
  [349.23, 392.0, 440.0, 392.0],
  [329.63, 349.23, 293.66, 329.63],
  [392.0, 440.0, 493.88, 440.0],
  [349.23, 329.63, 293.66, 261.63],
];

const MUSIC_LEVEL = 0.5;
const BAR_LEVEL = 0.28;

function brownNoise(context: BaseAudioContext, seconds: number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.98 + white * 0.02;
    data[i] = last;
  }
  return buffer;
}

function whiteNoise(context: BaseAudioContext, seconds: number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

interface MixNodes {
  context: BaseAudioContext;
  musicGain: GainNode;
  barGain: GainNode;
}

function startMurmur(nodes: MixNodes): void {
  const { context, barGain } = nodes;
  const room = brownNoise(context, 3);
  const roomSource = context.createBufferSource();
  roomSource.buffer = room;
  roomSource.loop = true;
  const roomFilter = context.createBiquadFilter();
  roomFilter.type = "lowpass";
  roomFilter.frequency.value = 380;
  const roomGain = context.createGain();
  roomGain.gain.value = 0.22;
  roomSource.connect(roomFilter);
  roomFilter.connect(roomGain);
  roomGain.connect(barGain);
  roomSource.start();

  for (let i = 0; i < 5; i++) {
    const voice = context.createOscillator();
    voice.type = i % 2 === 0 ? "sawtooth" : "triangle";
    voice.frequency.value = 104 + i * 16;
    const breath = context.createBufferSource();
    breath.buffer = whiteNoise(context, 2);
    breath.loop = true;
    const breathGain = context.createGain();
    breathGain.gain.value = 0.06;
    const f1 = context.createBiquadFilter();
    f1.type = "bandpass";
    f1.frequency.value = 460 + (i % 3) * 80;
    f1.Q.value = 4.2;
    const f2 = context.createBiquadFilter();
    f2.type = "bandpass";
    f2.frequency.value = 1050 + (i % 4) * 160;
    f2.Q.value = 3;
    const gain = context.createGain();
    gain.gain.value = 0.0001;
    const lfo = context.createOscillator();
    lfo.frequency.value = 0.1 + i * 0.03;
    const lfoGain = context.createGain();
    lfoGain.gain.value = 0.28;
    const lift = context.createConstantSource();
    lift.offset.value = 0.22;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lift.connect(gain.gain);
    const syllable = context.createOscillator();
    syllable.type = "square";
    syllable.frequency.value = 2.2 + i * 0.3;
    const syllableGain = context.createGain();
    syllableGain.gain.value = 0.1;
    syllable.connect(syllableGain);
    syllableGain.connect(gain.gain);
    syllable.start();
    const drift = context.createOscillator();
    drift.frequency.value = 0.06 + i * 0.018;
    const driftGain = context.createGain();
    driftGain.gain.value = 7 + i;
    drift.connect(driftGain);
    driftGain.connect(voice.frequency);
    voice.connect(f1);
    breath.connect(breathGain);
    breathGain.connect(f1);
    f1.connect(f2);
    f2.connect(gain);
    gain.connect(barGain);
    voice.start();
    breath.start();
    lfo.start();
    lift.start();
    drift.start();
  }
}

function chord(nodes: MixNodes, time: number, freqs: number[], length: number): void {
  const { context, musicGain } = nodes;
  for (const freq of freqs) {
    const osc = context.createOscillator();
    const overtone = context.createOscillator();
    const gain = context.createGain();
    osc.type = "sine";
    overtone.type = "triangle";
    osc.frequency.value = freq;
    overtone.frequency.value = freq * 2;
    const partial = context.createGain();
    partial.gain.value = 0.12;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.09, time + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(gain);
    overtone.connect(partial);
    partial.connect(gain);
    gain.connect(musicGain);
    osc.start(time);
    overtone.start(time);
    osc.stop(time + length + 0.05);
    overtone.stop(time + length + 0.05);
  }
}

function upright(nodes: MixNodes, time: number, freq: number): void {
  const { context, musicGain } = nodes;
  const osc = context.createOscillator();
  const body = context.createOscillator();
  const gain = context.createGain();
  osc.type = "sine";
  body.type = "triangle";
  osc.frequency.setValueAtTime(freq, time);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.992, time + 0.38);
  body.frequency.value = freq * 2;
  const bodyGain = context.createGain();
  bodyGain.gain.value = 0.08;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.34, time + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.55);
  osc.connect(gain);
  body.connect(bodyGain);
  bodyGain.connect(gain);
  gain.connect(musicGain);
  osc.start(time);
  body.start(time);
  osc.stop(time + 0.6);
  body.stop(time + 0.6);
}

function brush(nodes: MixNodes, time: number, level: number, tone: number): void {
  const { context, musicGain } = nodes;
  const source = context.createBufferSource();
  source.buffer = whiteNoise(context, 0.16);
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = tone;
  filter.Q.value = 0.8;
  const gain = context.createGain();
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(musicGain);
  source.start(time);
}

function sax(nodes: MixNodes, time: number, freq: number, length: number): void {
  const { context, musicGain } = nodes;
  const osc = context.createOscillator();
  const reed = context.createOscillator();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  const vibrato = context.createOscillator();
  const vibratoGain = context.createGain();
  const breath = context.createBufferSource();
  breath.buffer = whiteNoise(context, Math.max(0.2, length));
  const breathFilter = context.createBiquadFilter();
  breathFilter.type = "bandpass";
  breathFilter.frequency.value = 1800;
  breathFilter.Q.value = 0.7;
  const breathGain = context.createGain();
  breathGain.gain.value = 0.025;
  osc.type = "sawtooth";
  reed.type = "square";
  osc.frequency.value = freq;
  reed.frequency.value = freq;
  const reedGain = context.createGain();
  reedGain.gain.value = 0.08;
  vibrato.frequency.value = 5.1;
  vibratoGain.gain.value = 4.2;
  vibrato.connect(vibratoGain);
  vibratoGain.connect(osc.frequency);
  vibratoGain.connect(reed.frequency);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(720, time);
  filter.frequency.linearRampToValueAtTime(1280, time + 0.18);
  filter.Q.value = 1.4;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.13, time + 0.08);
  gain.gain.setValueAtTime(0.11, time + length * 0.7);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
  osc.connect(filter);
  reed.connect(reedGain);
  reedGain.connect(filter);
  breath.connect(breathFilter);
  breathFilter.connect(breathGain);
  breathGain.connect(filter);
  filter.connect(gain);
  gain.connect(musicGain);
  osc.start(time);
  reed.start(time);
  vibrato.start(time);
  breath.start(time);
  osc.stop(time + length + 0.05);
  reed.stop(time + length + 0.05);
  vibrato.stop(time + length + 0.05);
  breath.stop(time + length + 0.02);
}

function clink(nodes: MixNodes, time: number): void {
  const { context, barGain } = nodes;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = "sine";
  osc.frequency.value = 1800 + ((time * 17) % 640);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.08, time + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
  osc.connect(gain);
  gain.connect(barGain);
  osc.start(time);
  osc.stop(time + 0.2);
}

function playStep(nodes: MixNodes, time: number, step: number): void {
  const bar = Math.floor(step / 4) % CHORDS.length;
  const voicing = CHORDS[bar] ?? CHORDS[0]!;
  const walk = WALK[bar] ?? WALK[0]!;
  const beat = step % 4;
  const note = walk[beat] ?? 73.42;

  upright(nodes, time, note);
  if (beat === 0) chord(nodes, time, voicing.slice(0, 4), 1.85);
  if (beat === 2) chord(nodes, time + 0.04, voicing.slice(1, 5), 1.2);

  brush(nodes, time, beat === 1 || beat === 3 ? 0.045 : 0.022, beat % 2 === 0 ? 1800 : 3200);
  if (beat === 1 || beat === 3) brush(nodes, time + 0.02, 0.03, 4200);

  if (beat === 0 && bar % 2 === 0) {
    const phrase = SAX_LINE[Math.floor(bar / 2) % SAX_LINE.length] ?? SAX_LINE[0]!;
    sax(nodes, time + 0.08, phrase[0] ?? 349.23, 0.7);
    sax(nodes, time + 0.82, phrase[1] ?? 392.0, 0.62);
  } else if (beat === 2 && bar % 2 === 1) {
    const phrase = SAX_LINE[Math.floor(bar / 2) % SAX_LINE.length] ?? SAX_LINE[0]!;
    sax(nodes, time, phrase[2] ?? 440.0, 0.85);
    sax(nodes, time + 0.9, phrase[3] ?? 392.0, 1.05);
  }

  if (step % 16 === 11 || step % 16 === 3) clink(nodes, time + 0.12);
}

export class BarAmbience {
  private context: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private barGain: GainNode | null = null;
  private nextBeat = 0;
  private step = 0;
  private started = false;
  musicOn = true;
  barOn = true;

  attach(context: AudioContext): void {
    if (this.context) return;
    this.context = context;
    this.musicGain = context.createGain();
    this.barGain = context.createGain();
    this.musicGain.gain.value = 0;
    this.barGain.gain.value = 0;
    this.musicGain.connect(context.destination);
    this.barGain.connect(context.destination);
  }

  async start(): Promise<void> {
    if (!this.context || !this.musicGain || !this.barGain || this.started) return;
    this.started = true;
    startMurmur({ context: this.context, musicGain: this.musicGain, barGain: this.barGain });
    const now = this.context.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.barGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(0.0001, now);
    this.barGain.gain.setValueAtTime(0.0001, now);
    this.musicGain.gain.exponentialRampToValueAtTime(this.musicOn ? MUSIC_LEVEL : 0.0001, now + 1.6);
    this.barGain.gain.exponentialRampToValueAtTime(this.barOn ? BAR_LEVEL : 0.0001, now + 1.8);
    this.nextBeat = now + 0.2;
    window.setInterval(() => this.schedule(), 120);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (!this.context || !this.musicGain || !this.started) return;
    const now = this.context.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(on ? MUSIC_LEVEL : 0.0001, now, 0.08);
  }

  setBar(on: boolean): void {
    this.barOn = on;
    if (!this.context || !this.barGain || !this.started) return;
    const now = this.context.currentTime;
    this.barGain.gain.cancelScheduledValues(now);
    this.barGain.gain.setTargetAtTime(on ? BAR_LEVEL : 0.0001, now, 0.08);
  }

  setHidden(hidden: boolean): void {
    if (!this.context || !this.musicGain || !this.barGain || !this.started) return;
    const now = this.context.currentTime;
    this.musicGain.gain.setTargetAtTime(hidden || !this.musicOn ? 0.0001 : MUSIC_LEVEL, now, 0.05);
    this.barGain.gain.setTargetAtTime(hidden || !this.barOn ? 0.0001 : BAR_LEVEL, now, 0.05);
  }

  private schedule(): void {
    if (!this.context || !this.musicGain || !this.barGain) return;
    const beat = 60 / 84;
    const nodes = { context: this.context, musicGain: this.musicGain, barGain: this.barGain };
    while (this.nextBeat < this.context.currentTime + 0.35) {
      playStep(nodes, this.nextBeat, this.step);
      this.step += 1;
      this.nextBeat += beat;
    }
  }
}

/** Offline mix used to check loudness and to save a listening sample. */
export async function renderBarSample(seconds: number): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const context = new OfflineAudioContext(1, Math.ceil(sampleRate * seconds), sampleRate);
  const musicGain = context.createGain();
  const barGain = context.createGain();
  musicGain.gain.value = MUSIC_LEVEL;
  barGain.gain.value = BAR_LEVEL;
  musicGain.connect(context.destination);
  barGain.connect(context.destination);
  const nodes = { context, musicGain, barGain };
  startMurmur(nodes);
  const beat = 60 / 84;
  let time = 0.15;
  let step = 0;
  while (time < seconds - 0.2) {
    playStep(nodes, time, step);
    step += 1;
    time += beat;
  }
  return context.startRendering();
}
