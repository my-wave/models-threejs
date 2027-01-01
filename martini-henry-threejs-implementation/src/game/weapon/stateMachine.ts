/** Pure weapon logic: no rendering, no DOM, so it can be tested headlessly. */
import { CONFIG } from "../config";

export type WeaponState = "ready" | "firing" | "spent" | "opening" | "open" | "inserting" | "closing" | "aborting";
export type Chamber = "live" | "spent" | "empty";
export type WeaponEvent =
  | "fire" | "dry" | "leverOpen" | "extract" | "eject" | "grab" | "insert"
  | "leverClose" | "closed" | "returnRound" | "interrupted";

const T = CONFIG.timing;

export class Weapon {
  state: WeaponState = "ready";
  chamber: Chamber = "live";
  /** 0 closed .. 1 open */
  lever = 0;
  /** 1 fully cocked .. 0 striker fallen */
  cocked = 1;
  reserve: number;
  inHand = 0;
  fired = 0;
  /** seconds inside the current timed state */
  t = 0;
  private events: WeaponEvent[] = [];
  total: number;
  /** R pressed during the recoil of a shot is remembered, not dropped */
  private queued = false;

  constructor(reserve = CONFIG.ammo.reserve) {
    this.reserve = reserve;
    this.total = reserve + 1;
  }

  /** cartridge conservation: this must always equal `total` */
  accounted() {
    return this.reserve + this.inHand + (this.chamber === "live" ? 1 : 0) + this.fired;
  }

  get reloading() {
    return this.state === "opening" || this.state === "inserting" || this.state === "closing";
  }

  drain(): WeaponEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  private emit(e: WeaponEvent) {
    this.events.push(e);
  }
  private go(s: WeaponState) {
    this.state = s;
    this.t = 0;
  }

  /** Trigger pull. Fires only in Ready. */
  trigger(): boolean {
    if (this.state === "ready" && this.chamber === "live") {
      this.chamber = "spent";
      this.fired++;
      this.cocked = 0;
      this.go("firing");
      this.emit("fire");
      return true;
    }
    if (this.state === "spent" || this.state === "open") this.emit("dry");
    return false;
  }

  /** R key: start or resume the reload from wherever the action currently is. */
  reload() {
    if (this.state === "firing") {
      this.queued = true;
    } else if (this.state === "spent") {
      // closed on an empty chamber with nothing left: nothing to do
      if (this.chamber === "empty" && this.reserve === 0) return;
      this.go("opening");
      this.emit("leverOpen");
    } else if (this.state === "open") {
      if (this.lever < 1) {
        this.go("opening");
        this.emit("leverOpen");
      } else this.afterOpen();
    }
  }

  /**
   * Interruption rules:
   *  - a round in the hand but not yet seated goes back to the pouch
   *  - before extraction the lever is shut again (case stays chambered)
   *  - after extraction the breech stays open; R resumes from there
   *  - a seated round stays seated
   */
  interrupt() {
    if (!this.reloading) return;
    if (this.inHand) {
      this.inHand = 0;
      this.reserve++;
      this.emit("returnRound");
    }
    this.emit("interrupted");
    if (this.state === "opening" && this.chamber === "spent") this.go("aborting");
    else this.go("open");
  }

  refill(n = CONFIG.ammo.reserve) {
    const add = Math.max(0, n - this.reserve);
    this.reserve += add;
    this.total += add;
  }

  private afterOpen() {
    if (this.chamber === "empty" && this.reserve > 0) this.go("inserting");
    else this.startClose();
  }

  private startClose() {
    this.go("closing");
    this.emit("leverClose");
  }

  update(dt: number) {
    this.t += dt;
    switch (this.state) {
      case "firing":
        if (this.t >= T.fireLock) {
          this.go("spent");
          if (this.queued) {
            this.queued = false;
            this.reload();
          }
        }
        break;
      case "opening": {
        this.lever = Math.min(1, this.lever + dt / T.leverOpen);
        this.cocked = Math.max(this.cocked, this.lever * 0.8);
        if (this.chamber === "spent" && this.lever >= T.extractAt) {
          this.chamber = "empty";
          this.emit("extract");
          this.emit("eject");
        }
        if (this.lever >= 1) {
          this.go("open");
          this.afterOpen();
        }
        break;
      }
      case "aborting":
        this.lever = Math.max(0, this.lever - dt / T.leverClose);
        if (this.lever <= 0) {
          this.cocked = 0;
          this.go("spent");
        }
        break;
      case "open":
        // after an interruption the block settles fully open
        this.lever = Math.min(1, this.lever + dt / T.leverOpen);
        break;
      case "inserting": {
        const k = this.t / T.insert;
        if (k >= T.grabAt && !this.inHand && this.chamber === "empty" && this.reserve > 0) {
          this.reserve--;
          this.inHand = 1;
          this.emit("grab");
        }
        if (k >= T.seatAt && this.inHand) {
          this.inHand = 0;
          this.chamber = "live";
          this.emit("insert");
        }
        if (k >= 1) this.startClose();
        break;
      }
      case "closing":
        this.lever = Math.max(0, this.lever - dt / T.leverClose);
        this.cocked = Math.min(1, this.cocked + (dt / T.leverClose) * 0.25);
        if (this.lever <= 0) {
          this.cocked = 1;
          this.go(this.chamber === "live" ? "ready" : "spent");
          this.emit("closed");
        }
        break;
    }
  }
}
