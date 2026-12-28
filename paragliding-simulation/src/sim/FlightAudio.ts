/** Synthesised wind rush and variometer tones (no audio assets). */
export class FlightAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private varioGain: GainNode | null = null;
  private vario: OscillatorNode | null = null;
  private nextBeep = 0;
  muted = false;

  /** Must be called from a user gesture. */
  start(): void {
    if (this.context) {
      void this.context.resume();
      return;
    }
    const ctx = new AudioContext();
    this.context = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);

    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "lowpass";
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(this.windFilter).connect(this.windGain).connect(this.master);
    noise.start();

    this.vario = ctx.createOscillator();
    this.vario.type = "triangle";
    this.varioGain = ctx.createGain();
    this.varioGain.gain.value = 0;
    this.vario.connect(this.varioGain).connect(this.master);
    this.vario.start();
  }

  update(airspeed: number, verticalSpeed: number, active: boolean): void {
    const ctx = this.context;
    if (!ctx || !this.master || !this.windGain || !this.windFilter || !this.vario || !this.varioGain) return;
    const t = ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted || !active ? 0 : 1, t, 0.05);
    this.windGain.gain.setTargetAtTime(Math.min(0.32, (airspeed / 17) ** 3 * 0.3), t, 0.2);
    this.windFilter.frequency.setTargetAtTime(200 + airspeed * airspeed * 5, t, 0.2);

    if (verticalSpeed > 0.2) {
      if (t >= this.nextBeep) {
        const period = Math.max(0.13, 0.55 - verticalSpeed * 0.1);
        this.vario.frequency.setValueAtTime(520 + verticalSpeed * 140, t);
        this.varioGain.gain.cancelScheduledValues(t);
        this.varioGain.gain.setTargetAtTime(0.09, t, 0.008);
        this.varioGain.gain.setTargetAtTime(0, t + period * 0.5, 0.012);
        this.nextBeep = t + period;
      }
    } else if (verticalSpeed < -3.5) {
      this.vario.frequency.setTargetAtTime(260 + verticalSpeed * 8, t, 0.05);
      this.varioGain.gain.setTargetAtTime(0.06, t, 0.05);
    } else {
      this.varioGain.gain.setTargetAtTime(0, t, 0.04);
    }
  }

  dispose(): void {
    void this.context?.close();
    this.context = null;
  }
}
