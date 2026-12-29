// src/rig/Racket.ts — origin at the grip centre, long axis +Y, string face +Z
import * as THREE from 'three';
import { createStringMaterial } from '../shaders/Shaders';
import type { Implement } from './Implement';

function gripTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1b1b1d';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#4a4a50';
  g.lineWidth = 5;
  for (let y = -128; y < 256; y += 26) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y + 52);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Racket implements Implement {
  readonly object = new THREE.Group();
  readonly sweetSpot = 0.45;
  private readonly strings = createStringMaterial();

  constructor() {
    const frame = new THREE.MeshStandardMaterial({ color: 0xc0261d, metalness: 0.85, roughness: 0.26 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 1, roughness: 0.2 });
    const grip = new THREE.MeshStandardMaterial({ map: gripTexture(), roughness: 0.9 });
    const cy = this.sweetSpot;
    const rx = 0.12;
    const ry = 0.155;

    const ellipse = (k: number) =>
      new THREE.CatmullRomCurve3(
        Array.from({ length: 48 }, (_, i) => {
          const a = (i / 48) * Math.PI * 2;
          return new THREE.Vector3(Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, 0);
        }),
        true,
      );
    this.add(new THREE.TubeGeometry(ellipse(1), 96, 0.0105, 10, true), frame);
    this.add(new THREE.TubeGeometry(ellipse(1.075), 96, 0.0035, 6, true), chrome);

    const bed = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, ry * 2), this.strings);
    bed.position.y = cy;
    this.object.add(bed);

    for (const side of [-1, 1]) {
      const throat = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.008, 0.1, 0),
        new THREE.Vector3(side * 0.028, 0.21, 0),
        new THREE.Vector3(side * rx * 0.72, cy - ry * 0.7, 0),
      ]);
      this.add(new THREE.TubeGeometry(throat, 24, 0.0095, 8), frame);
    }

    this.add(new THREE.CylinderGeometry(0.0165, 0.0175, 0.19, 8), grip);
    this.add(new THREE.CylinderGeometry(0.021, 0.021, 0.016, 8), chrome, -0.102);
    this.add(new THREE.CylinderGeometry(0.0185, 0.0185, 0.014, 8), chrome, 0.1);
  }

  private add(geo: THREE.BufferGeometry, mat: THREE.Material, y = 0): void {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = y;
    this.object.add(mesh);
  }

  onImpact(strength: number): void {
    this.strings.uniforms.uImpact.value = strength;
  }

  update(dt: number): void {
    this.strings.uniforms.uImpact.value *= Math.exp(-7 * dt);
  }
}
