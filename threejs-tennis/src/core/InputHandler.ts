// src/core/InputHandler.ts
export interface InputEvents {
  onRelease(power: number): void;
  onSport(index: number): void;
  onNewBall(): void;
}

const CHARGE_TIME = 1.1;

export class InputHandler {
  yaw = 0;
  pitch = -0.02;
  charging = false;
  power = 0;

  constructor(private readonly element: HTMLElement, private readonly events: InputEvents) {
    element.addEventListener('pointerdown', this.down);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.cancel);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('keydown', this.key);
    window.addEventListener('blur', this.cancel);
    element.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private get locked(): boolean {
    return document.pointerLockElement === this.element;
  }

  private down = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (e.pointerType === 'mouse' && !this.locked) {
      // pointer lock is optional: sandboxed frames may refuse it
      try {
        const request = this.element.requestPointerLock() as unknown as Promise<void> | undefined;
        request?.catch(() => undefined);
      } catch {
        /* absolute mouse aiming still works */
      }
    }
    this.charging = true;
    this.power = 0;
  };

  private up = (e: PointerEvent): void => {
    if (e.button !== 0 || !this.charging) return;
    this.charging = false;
    this.events.onRelease(this.power);
    this.power = 0;
  };

  private cancel = (): void => {
    this.charging = false;
    this.power = 0;
  };

  private move = (e: PointerEvent): void => {
    if (this.locked) {
      this.yaw -= e.movementX * 0.0018;
      this.pitch -= e.movementY * 0.0018;
    } else {
      this.yaw = -((e.clientX / window.innerWidth) * 2 - 1) * 0.85;
      this.pitch = -((e.clientY / window.innerHeight) * 2 - 1) * 0.65;
    }
    this.yaw = Math.max(-1.3, Math.min(1.3, this.yaw));
    this.pitch = Math.max(-0.85, Math.min(0.95, this.pitch));
  };

  private key = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    const sport = ['1', '2', '3'].indexOf(e.key);
    if (sport >= 0) this.events.onSport(sport);
    else if (e.key.toLowerCase() === 'r') this.events.onNewBall();
  };

  update(dt: number): void {
    if (this.charging) this.power = Math.min(1, this.power + dt / CHARGE_TIME);
  }
}
