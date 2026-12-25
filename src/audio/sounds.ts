import { BarAmbience } from "./ambience";

/**
 * Collision sounds built with the Web Audio API.
 * Nothing plays until a user gesture starts the context.
 */

export class TableSounds {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;
  readonly ambience = new BarAmbience();

  get audio(): AudioContext | null {
    return this.context;
  }

  async unlock(): Promise<void> {
    if (!this.context) {
      const context = new AudioContext();
      const master = context.createGain();
      master.gain.value = this.muted ? 0 : 0.7;
      master.connect(context.destination);
      this.context = context;
      this.master = master;
      this.ambience.attach(context);
    }
    if (this.context.state !== "running") await this.context.resume();
    await this.ambience.start();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.7;
  }

  /** Harder hits are louder. Speed is the closing speed in m/s. */
  click(speed: number, kind: "ball" | "cushion" | "jaw"): void {
    if (!this.context || !this.master || this.muted) return;
    const loudness = Math.min(1, Math.max(0.04, speed / 7));
    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    const filter = this.context.createBiquadFilter();

    if (kind === "ball") {
      osc.type = "triangle";
      osc.frequency.value = 1400 + speed * 80;
      filter.type = "highpass";
      filter.frequency.value = 600;
    } else {
      osc.type = "sine";
      osc.frequency.value = kind === "jaw" ? 180 : 140;
      filter.type = "lowpass";
      filter.frequency.value = 500;
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18 * loudness, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === "ball" ? 0.07 : 0.12));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  pocket(): void {
    if (!this.context || !this.master || this.muted) return;
    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.18);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.22);
  }
}
