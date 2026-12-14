import * as THREE from 'three';
import { clamp, damp, dampAngle } from './mathUtils.js';

// Smooth third-person follow camera.
// yaw is the horizontal look direction; movement input is relative to it.
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0.34;
    this.distance = 9.5;
    this.autoFollow = true; // when true, camera eases behind the player's facing
    this.target = new THREE.Vector3(0, 0, 0);
    this.hasTarget = false;
    this.smoothPos = new THREE.Vector3(0, 6, -10);
    this.smoothLook = new THREE.Vector3(0, 1.5, 0);
    this.shake = 0;
    this.shakeScale = 1;
    this.lookSensitivity = 1;
    this._desired = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
  }

  setTarget(vec3) {
    this.target = vec3;
    this.hasTarget = true;
  }

  onLook(dx, dy) {
    this.yaw -= dx * 0.0026 * this.lookSensitivity;
    this.pitch = clamp(this.pitch + dy * 0.0022 * this.lookSensitivity, -0.1, 0.95);
  }

  addShake(amount) {
    if (this.shakeScale <= 0) return;
    this.shake = Math.min(0.55, this.shake + amount * this.shakeScale);
  }

  // Teleport the smoothing state (used on spawn/respawn so the camera does not fly across the map).
  snap(actorYaw = 0) {
    this.yaw = actorYaw;
    this._computeDesired();
    this.smoothPos.copy(this._desired);
    this.smoothLook.copy(this._look);
    this.shake = 0;
  }

  _computeDesired() {
    const cosP = Math.cos(this.pitch);
    this._desired.set(
      this.target.x - Math.sin(this.yaw) * this.distance * cosP,
      this.target.y + 1.7 + this.distance * Math.sin(this.pitch),
      this.target.z - Math.cos(this.yaw) * this.distance * cosP
    );
    this._look.set(this.target.x, this.target.y + 1.35, this.target.z);
  }

  update(dt, actorYaw, arena) {
    if (!this.hasTarget) return;

    if (this.autoFollow) {
      // Ease behind the hero so the camera never snaps around.
      this.yaw = dampAngle(this.yaw, actorYaw, 2.4, dt);
    }

    this._computeDesired();

    // Never let the camera dip into the floor or a platform.
    const support = arena ? arena.supportHeight(this._desired.x, this._desired.z, this._desired.y) : 0;
    this._desired.y = Math.max(this._desired.y, support + 0.9, 1.0);
    this._desired.x = clamp(this._desired.x, -34, 34);
    this._desired.z = clamp(this._desired.z, -34, 34);

    this.smoothPos.x = damp(this.smoothPos.x, this._desired.x, 9, dt);
    this.smoothPos.y = damp(this.smoothPos.y, this._desired.y, 9, dt);
    this.smoothPos.z = damp(this.smoothPos.z, this._desired.z, 9, dt);
    this.smoothLook.x = damp(this.smoothLook.x, this._look.x, 12, dt);
    this.smoothLook.y = damp(this.smoothLook.y, this._look.y, 12, dt);
    this.smoothLook.z = damp(this.smoothLook.z, this._look.z, 12, dt);

    this.camera.position.copy(this.smoothPos);
    if (this.shake > 0.002) {
      const s = this.shake;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s * 0.6;
      this.camera.position.z += (Math.random() - 0.5) * s;
      this.shake *= Math.exp(-9 * dt);
    }
    this.camera.lookAt(this.smoothLook);
  }
}
