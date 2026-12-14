import * as THREE from 'three';
import { clamp } from './mathUtils.js';

// Floating health bar used above enemies and remote players.
// Cheap to draw: two planes, no textures, billboarded toward the camera.
export class HealthBar {
  constructor(width = 1.2, color = 0x54ff9a) {
    this.width = width;
    this.group = new THREE.Group();

    const bgGeo = new THREE.PlaneGeometry(width + 0.08, 0.16);
    this.bgMat = new THREE.MeshBasicMaterial({ color: 0x101014, transparent: true, opacity: 0.75 });
    const bg = new THREE.Mesh(bgGeo, this.bgMat);
    this.group.add(bg);

    this.fillGeo = new THREE.PlaneGeometry(width, 0.1);
    this.fillMat = new THREE.MeshBasicMaterial({ color });
    this.fill = new THREE.Mesh(this.fillGeo, this.fillMat);
    this.fill.position.z = 0.01;
    this.group.add(this.fill);

    this.group.renderOrder = 10;
    this.setRatio(1);
  }

  setRatio(ratio) {
    const r = clamp(ratio, 0, 1);
    this.fill.scale.x = Math.max(r, 0.001);
    // Shift left edge so the bar shrinks from the right.
    this.fill.position.x = -(this.width * (1 - r)) / 2;
    this.fillMat.color.setHex(r > 0.5 ? 0x54ff9a : r > 0.25 ? 0xffb347 : 0xff4d4d);
  }

  billboard(camera) {
    this.group.quaternion.copy(camera.quaternion);
  }

  setVisible(v) {
    this.group.visible = v;
  }

  dispose() {
    this.bgMat.dispose();
    this.fillMat.dispose();
    this.fillGeo.dispose();
    this.group.traverse((o) => {
      if (o.isMesh && o.geometry && o.geometry !== this.fillGeo) o.geometry.dispose();
    });
  }
}
