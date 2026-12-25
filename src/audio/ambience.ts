/**
 * Original bar room tone and late-night lounge music, built with the Web Audio API.
 * Nothing here is a recording.
 */

const CHORDS = [
  [146.83, 174.61, 220.0, 261.63],
  [130.81, 164.81, 196.0, 246.94],
  [116.54, 146.83, 174.61, 220.0],
  [110.0, 138.59, 164.81, 207.65],
  [146.83, 185.0, 220.0, 277.18],
  [123.47, 155.56, 185.0, 233.08],
  [130.81, 155.56, 196.0, 233.08],
  [110.0, 146.83, 174.61, 220.0],
];

const BASS = [73.42, 65.41, 58.27, 55.0, 73.42, 61.74, 65.41, 55.0];

function midiNoise(context: BaseAudioContext, seconds: number): AudioBuffer {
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
    this.startMurmur();
    const now = this.context.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.barGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(0.0001, now);
    this.barGain.gain.setValueAtTime(0.0001, now);
    this.musicGain.gain.exponentialRampToValueAtTime(this.musicOn ? 0.07 : 0.0001, now + 1.6);
    this.barGain.gain.exponentialRampToValueAtTime(this.barOn ? 0.045 : 0.0001, now + 1.8);
    this.nextBeat = now + 0.2;
    window.setInterval(() => this.schedule(), 120);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (!this.context || !this.musicGain || !this.started) return;
    const now = this.context.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(on ? 0.07 : 0.0001, now, 0.08);
  }

  setBar(on: boolean): void {
    this.barOn = on;
    if (!this.context || !this.barGain || !this.started) return;
    const now = this.context.currentTime;
    this.barGain.gain.cancelScheduledValues(now);
    this.barGain.gain.setTargetAtTime(on ? 0.045 : 0.0001, now, 0.08);
  }

  setHidden(hidden: boolean): void {
    if (!this.context || !this.musicGain || !this.barGain || !this.started) return;
    const now = this.context.currentTime;
    this.musicGain.gain.setTargetAtTime(hidden || !this.musicOn ? 0.0001 : 0.07, now, 0.05);
    this.barGain.gain.setTargetAtTime(hidden || !this.barOn ? 0.0001 : 0.045, now, 0.05);
  }

  private startMurmur(): void {
    if (!this.context || !this.barGain) return;
    const noise = midiNoise(this.context, 3);
    for (let i = 0; i < 4; i++) {
      const source = this.context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = this.context.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 280 + i * 160;
      filter.Q.value = 0.7;
      const gain = this.context.createGain();
      gain.gain.value = 0.35;
      const lfo = this.context.createOscillator();
      lfo.frequency.value = 0.07 + i * 0.031;
      const lfoGain = this.context.createGain();
      lfoGain.gain.value = 0.22;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.barGain);
      source.start();
      lfo.start();
    }
  }

  private schedule(): void {
    if (!this.context || !this.musicGain || !this.barGain) return;
    const beat = 60 / 68;
    while (this.nextBeat < this.context.currentTime + 0.35) {
      this.playStep(this.nextBeat, this.step);
      this.step += 1;
      this.nextBeat += beat;
    }
  }

  private playStep(time: number, step: number): void {
    if (!this.context || !this.musicGain || !this.barGain) return;
    const bar = Math.floor(step / 4) % CHORDS.length;
    const chord = CHORDS[bar] ?? CHORDS[0]!;
    const bass = BASS[bar] ?? 55;

    if (step % 4 === 0) {
      this.bass(time, bass);
      this.piano(time, chord, 0.9);
    } else if (step % 4 === 2) {
      this.piano(time, chord.slice(1), 0.45);
    }

    this.brush(time, step % 2 === 0 ? 0.035 : 0.02);

    // A sparse muted line, different each chorus so the tune does not feel short.
    if (step % 8 === 6) {
      const note = chord[Math.floor(step / 8) % chord.length] ?? chord[0]!;
      this.sax(time, note * 2, 1.3);
    }

    if (step % 16 === 11) this.clink(time + 0.15);
  }

  private piano(time: number, freqs: number[], length: number): void {
    if (!this.context || !this.musicGain) return;
    for (const freq of freqs) {
      const osc = this.context.createOscillator();
      const overtone = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = "sine";
      overtone.type = "triangle";
      osc.frequency.value = freq;
      overtone.frequency.value = freq * 2;
      const partial = this.context.createGain();
      partial.gain.value = 0.18;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.16, time + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
      osc.connect(gain);
      overtone.connect(partial);
      partial.connect(gain);
      gain.connect(this.musicGain);
      osc.start(time);
      overtone.start(time);
      osc.stop(time + length + 0.05);
      overtone.stop(time + length + 0.05);
    }
  }

  private bass(time: number, freq: number): void {
    if (!this.context || !this.musicGain) return;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.98, time + 0.4);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.28, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.7);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.75);
  }

  private brush(time: number, level: number): void {
    if (!this.context || !this.musicGain) return;
    const source = this.context.createBufferSource();
    source.buffer = midiNoise(this.context, 0.12);
    const filter = this.context.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 1800;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    source.start(time);
  }

  private sax(time: number, freq: number, length: number): void {
    if (!this.context || !this.musicGain) return;
    const osc = this.context.createOscillator();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    const vibrato = this.context.createOscillator();
    const vibratoGain = this.context.createGain();
    osc.type = "sawtooth";
    osc.frequency.value = freq;
    vibrato.frequency.value = 4.6;
    vibratoGain.gain.value = 3.2;
    vibrato.connect(vibratoGain);
    vibratoGain.connect(osc.frequency);
    filter.type = "lowpass";
    filter.frequency.value = 900;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.07, time + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    vibrato.start(time);
    osc.stop(time + length + 0.05);
    vibrato.stop(time + length + 0.05);
  }

  private clink(time: number): void {
    if (!this.context || !this.barGain) return;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = "sine";
    osc.frequency.value = 1800 + Math.random() * 700;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.08, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    osc.connect(gain);
    gain.connect(this.barGain);
    osc.start(time);
    osc.stop(time + 0.2);
  }
}
