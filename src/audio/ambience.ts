/**
 * Original bar room tone and late-night lounge music, built with the Web Audio API.
 * Nothing here is a recording.
 */

const CHORDS = [
  [146.83, 174.61, 220.0, 261.63, 329.63],
  [130.81, 164.81, 196.0, 246.94, 293.66],
  [116.54, 146.83, 174.61, 220.0, 261.63],
  [110.0, 138.59, 164.81, 207.65, 246.94],
  [146.83, 185.0, 220.0, 277.18, 329.63],
  [123.47, 155.56, 185.0, 233.08, 293.66],
  [130.81, 155.56, 196.0, 233.08, 311.13],
  [110.0, 146.83, 174.61, 220.0, 261.63],
];

const BASS = [73.42, 65.41, 58.27, 55.0, 73.42, 61.74, 65.41, 55.0];
const MELODY = [440.0, 392.0, 349.23, 329.63, 293.66, 349.23, 392.0, 329.63];

const MUSIC_LEVEL = 0.54;
const BAR_LEVEL = 0.44;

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
  roomFilter.frequency.value = 420;
  const roomGain = context.createGain();
  roomGain.gain.value = 0.28;
  roomSource.connect(roomFilter);
  roomFilter.connect(roomGain);
  roomGain.connect(barGain);
  roomSource.start();

  // A handful of voices, each a buzz through two formants, rising and falling.
  for (let i = 0; i < 6; i++) {
    const voice = context.createOscillator();
    voice.type = i % 2 === 0 ? "sawtooth" : "triangle";
    voice.frequency.value = 108 + i * 17;
    const breath = context.createBufferSource();
    breath.buffer = whiteNoise(context, 2);
    breath.loop = true;
    const breathGain = context.createGain();
    breathGain.gain.value = 0.08;
    const f1 = context.createBiquadFilter();
    f1.type = "bandpass";
    f1.frequency.value = 480 + (i % 3) * 90;
    f1.Q.value = 4.5;
    const f2 = context.createBiquadFilter();
    f2.type = "bandpass";
    f2.frequency.value = 1100 + (i % 4) * 180;
    f2.Q.value = 3.2;
    const gain = context.createGain();
    gain.gain.value = 0.0001;
    const lfo = context.createOscillator();
    lfo.frequency.value = 0.11 + i * 0.037;
    const lfoGain = context.createGain();
    lfoGain.gain.value = 0.34;
    const lift = context.createConstantSource();
    lift.offset.value = 0.3;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lift.connect(gain.gain);
    // Syllable-rate flutter so the murmur rises and falls like talk, not a steady buzz.
    const syllable = context.createOscillator();
    syllable.type = "square";
    syllable.frequency.value = 2.4 + i * 0.35;
    const syllableGain = context.createGain();
    syllableGain.gain.value = 0.12;
    syllable.connect(syllableGain);
    syllableGain.connect(gain.gain);
    syllable.start();
    const drift = context.createOscillator();
    drift.frequency.value = 0.07 + i * 0.02;
    const driftGain = context.createGain();
    driftGain.gain.value = 8 + i;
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

function piano(nodes: MixNodes, time: number, freqs: number[], length: number): void {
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
    partial.gain.value = 0.16;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.16, time + 0.04);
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

function bass(nodes: MixNodes, time: number, freq: number): void {
  const { context, musicGain } = nodes;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, time);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.985, time + 0.45);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.38, time + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.72);
  osc.connect(gain);
  gain.connect(musicGain);
  osc.start(time);
  osc.stop(time + 0.78);
}

function brush(nodes: MixNodes, time: number, level: number): void {
  const { context, musicGain } = nodes;
  const source = context.createBufferSource();
  source.buffer = whiteNoise(context, 0.14);
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 2400;
  filter.Q.value = 0.7;
  const gain = context.createGain();
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(musicGain);
  source.start(time);
}

function sax(nodes: MixNodes, time: number, freq: number, length: number): void {
  const { context, musicGain } = nodes;
  const osc = context.createOscillator();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  const vibrato = context.createOscillator();
  const vibratoGain = context.createGain();
  osc.type = "sawtooth";
  osc.frequency.value = freq;
  vibrato.frequency.value = 4.8;
  vibratoGain.gain.value = 3.4;
  vibrato.connect(vibratoGain);
  vibratoGain.connect(osc.frequency);
  filter.type = "lowpass";
  filter.frequency.value = 980;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.11, time + 0.1);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(musicGain);
  osc.start(time);
  vibrato.start(time);
  osc.stop(time + length + 0.05);
  vibrato.stop(time + length + 0.05);
}

function clink(nodes: MixNodes, time: number): void {
  const { context, barGain } = nodes;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = "sine";
  osc.frequency.value = 1900 + ((time * 17) % 700);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.12, time + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
  osc.connect(gain);
  gain.connect(barGain);
  osc.start(time);
  osc.stop(time + 0.22);
}

function playStep(nodes: MixNodes, time: number, step: number): void {
  const bar = Math.floor(step / 4) % CHORDS.length;
  const chord = CHORDS[bar] ?? CHORDS[0]!;
  const root = BASS[bar] ?? 55;
  const beat = step % 4;

  if (beat === 0) {
    bass(nodes, time, root);
    piano(nodes, time, chord.slice(0, 4), 1.7);
  } else if (beat === 2) {
    bass(nodes, time, root * 1.5);
    piano(nodes, time, chord.slice(1, 4), 1.15);
  } else {
    bass(nodes, time, beat === 1 ? root * 1.25 : root * 0.75);
  }

  brush(nodes, time, beat % 2 === 0 ? 0.05 : 0.028);

  if (step % 8 === 6) {
    const note = MELODY[Math.floor(step / 8) % MELODY.length] ?? 349.23;
    sax(nodes, time, note, 1.45);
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
    const beat = 60 / 66;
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
  const beat = 60 / 66;
  let time = 0.15;
  let step = 0;
  while (time < seconds - 0.2) {
    playStep(nodes, time, step);
    step += 1;
    time += beat;
  }
  return context.startRendering();
}
