// src/core/UIManager.ts — HTML overlay
import type { PerspectiveCamera, Vector3 } from 'three';

const el = <T extends HTMLElement>(selector: string): T => {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing UI element ${selector}`);
  return node;
};

export class UIManager {
  private readonly name = el('#sport-name');
  private readonly help = el('#help-sport');
  private readonly status = el('#status');
  private readonly fill = el('#power-fill');
  private readonly value = el('#power-value');
  private readonly target = el('#target');
  private readonly distance = el('#target-dist');
  private readonly buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('#sports button'));

  onSelect(handler: (index: number) => void): void {
    this.buttons.forEach((b, i) =>
      b.addEventListener('click', () => {
        b.blur();
        handler(i);
      }),
    );
  }

  setSport(index: number, name: string, hint: string): void {
    this.name.textContent = name;
    this.help.textContent = hint;
    this.buttons.forEach((b, i) => b.classList.toggle('active', i === index));
  }

  setStatus(text: string): void {
    if (this.status.textContent !== text) this.status.textContent = text;
  }

  setPower(power: number): void {
    this.fill.style.transform = `scaleX(${power})`;
    this.value.textContent = `${Math.round(power * 100)}%`;
  }

  setTarget(point: Vector3 | null, camera: PerspectiveCamera, meters: number): void {
    if (point) {
      const p = point.clone().project(camera);
      if (p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1) {
        this.target.style.display = 'block';
        this.target.style.transform = `translate(${((p.x + 1) / 2) * window.innerWidth}px, ${((1 - p.y) / 2) * window.innerHeight}px)`;
        this.distance.textContent = `${meters.toFixed(1)} m`;
        return;
      }
    }
    this.target.style.display = 'none';
  }
}
