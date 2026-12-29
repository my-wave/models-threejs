// src/rig/Bat.ts — lathe-turned wooden bat, origin at the grip centre, long axis +Y
import * as THREE from 'three';
import type { Implement } from './Implement';

function woodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c48a4b';
  g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 256;
    g.strokeStyle = `rgba(95,50,18,${0.12 + Math.random() * 0.3})`;
    g.lineWidth = 0.6 + Math.random() * 2.4;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 12, 170, x - 12, 340, x + 4, 512);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Bat implements Implement {
  readonly object = new THREE.Group();
  readonly sweetSpot = 0.48;
  private glow = 0;
  private readonly wood = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.38, metalness: 0.05 });

  constructor() {
    const profile: [number, number][] = [
      [0, -0.12], [0.026, -0.118], [0.026, -0.1], [0.0155, -0.085], [0.0155, 0.12], [0.018, 0.2],
      [0.025, 0.3], [0.033, 0.4], [0.0345, 0.56], [0.031, 0.63], [0.02, 0.652], [0, 0.655],
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 32), this.wood);
    const tape = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0172, 0.0172, 0.19, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.95 }),
    );
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0222, 0.0205, 0.025, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1b2a55, roughness: 0.5 }),
    );
    band.position.y = 0.24;
    this.object.add(body, tape, band);
  }

  onImpact(strength: number): void {
    this.glow = strength;
  }

  update(dt: number): void {
    this.glow *= Math.exp(-9 * dt);
    this.wood.emissive.setRGB(this.glow * 0.5, this.glow * 0.3, this.glow * 0.1);
  }
}
