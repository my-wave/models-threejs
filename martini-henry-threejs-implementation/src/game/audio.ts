/** WebAudio playback of CC0 recordings (see README for sources). */
import { CONFIG } from "./config";
import shot1 from "../assets/audio/shot1.mp3";
import shot2 from "../assets/audio/shot2.mp3";
import shot3 from "../assets/audio/shot3.mp3";
import lever_open from "../assets/audio/lever_open.mp3";
import block_drop from "../assets/audio/block_drop.mp3";
import extract from "../assets/audio/extract.mp3";
import insert from "../assets/audio/insert.mp3";
import lever_close from "../assets/audio/lever_close.mp3";
import dry from "../assets/audio/dry.mp3";
import brass1 from "../assets/audio/brass1.mp3";
import brass2 from "../assets/audio/brass2.mp3";
import thud from "../assets/audio/thud.mp3";
import steel from "../assets/audio/steel.mp3";

const FILES = { shot1, shot2, shot3, lever_open, block_drop, extract, insert, lever_close, dry, brass1, brass2, thud, steel };
export type Sound = keyof typeof FILES;

export class Audio {
  private ctx: AudioContext | null = null;
  private buffers: Partial<Record<Sound, AudioBuffer>> = {};
  private master!: GainNode;
  private reverb!: ConvolverNode;
  /** every cue requested, for tests */
  log: Sound[] = [];

  /** must be called from a user gesture */
  async unlock() {
    if (this.ctx) return void this.ctx.resume();
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = CONFIG.audio.master;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    // synthetic outdoor tail: decaying noise plus a few slap-backs off the range walls
    const len = ctx.sampleRate * 2.4;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += ((Math.random() * 2 - 1) - lp) * 0.18;
        d[i] = lp * Math.pow(1 - i / len, 3.2) * 0.55;
      }
      for (const s of [0.09, 0.21, 0.37]) d[Math.floor((s + ch * 0.007) * ctx.sampleRate)] += 0.5 * (1 - s);
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = ir;
    this.reverb.connect(this.master);
    await Promise.all(
      (Object.keys(FILES) as Sound[]).map(async (k) => {
        const data = await (await fetch(FILES[k])).arrayBuffer();
        this.buffers[k] = await ctx.decodeAudioData(data);
      }),
    );
  }

  play(name: Sound, o: { gain?: number; rate?: number; pan?: number; wet?: number; delay?: number } = {}) {
    this.log.push(name);
    if (this.log.length > 200) this.log.shift();
    const ctx = this.ctx;
    const buf = this.buffers[name];
    if (!ctx || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = o.gain ?? 1;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
    src.connect(g).connect(p).connect(this.master);
    if (o.wet) {
      const w = ctx.createGain();
      w.gain.value = o.wet;
      p.connect(w).connect(this.reverb);
    }
    src.start(ctx.currentTime + (o.delay ?? 0));
  }

  shot() {
    const rate = 0.9 + Math.random() * 0.08;
    const s = (["shot1", "shot2", "shot3"] as Sound[])[Math.floor(Math.random() * 3)];
    this.play(s, { gain: 1, rate, wet: 0.9 });
    const ctx = this.ctx;
    if (!ctx) return;
    // low-frequency thump under the recording (synthesised)
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(110, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(32, ctx.currentTime + 0.35);
    g.gain.setValueAtTime(0.8, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + 0.42);
  }
}
