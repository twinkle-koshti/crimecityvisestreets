import { clamp } from './mathUtils.js';

const FORWARD_KEYS = ['KeyW', 'ArrowUp'];
const BACK_KEYS = ['KeyS', 'ArrowDown'];
const LEFT_KEYS = ['KeyA', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyD', 'ArrowRight'];
const RUN_KEYS = ['ShiftLeft', 'ShiftRight'];

// Unified input for desktop (keyboard + mouse + pointer lock) and touch
// (virtual joystick + on-screen buttons + drag-to-look).
export class Controls {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.cb = callbacks; // { onLook(dx,dy), onPause(), onLockRequest() }
    this.enabled = false;
    this.keys = new Set();
    this.attackRequest = null;
    this.jumpRequest = false;
    this.joystick = { active: false, pointerId: null, x: 0, y: 0 };
    this.look = { active: false, pointerId: null, lastX: 0, lastY: 0 };

    this.joyBase = document.getElementById('joystick-base');
    this.joyKnob = document.getElementById('joystick-knob');

    this._bindKeyboard();
    this._bindMouse();
    this._bindTouch();
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Escape') {
        this.cb.onPause?.();
        return;
      }
      if (!this.enabled) return;

      if (['Space', ...FORWARD_KEYS, ...BACK_KEYS, ...LEFT_KEYS, ...RIGHT_KEYS].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);

      if (e.code === 'Space' && !e.repeat) this.jumpRequest = true;
      if (e.code === 'KeyQ' && !e.repeat) this.attackRequest = 'projectile';
      if (e.code === 'KeyF' && !e.repeat) this.attackRequest = 'special';
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _bindMouse() {
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0) {
        // First click grabs the mouse (pointer lock); after that clicks punch.
        if (document.pointerLockElement !== this.canvas) {
          this.cb.onLockRequest?.();
        } else {
          this.attackRequest = 'melee';
        }
      } else if (e.button === 2) {
        e.preventDefault();
        this.attackRequest = 'projectile';
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === this.canvas) {
        this.cb.onLook?.(e.movementX, e.movementY);
      }
    });
  }

  _bindTouch() {
    // Virtual joystick.
    if (this.joyBase) {
      const update = (e) => {
        if (this.joystick.pointerId !== e.pointerId) return;
        const rect = this.joyBase.getBoundingClientRect();
        const radius = rect.width / 2;
        const dx = e.clientX - (rect.left + radius);
        const dy = e.clientY - (rect.top + radius);
        let nx = clamp(dx / radius, -1, 1);
        let ny = clamp(dy / radius, -1, 1);
        const mag = Math.hypot(nx, ny);
        if (mag > 1) {
          nx /= mag;
          ny /= mag;
        }
        this.joystick.x = nx;
        this.joystick.y = -ny; // pushing up = forward
        if (this.joyKnob) {
          this.joyKnob.style.transform = `translate(${nx * radius * 0.55}px, ${ny * radius * 0.55}px)`;
        }
      };

      const end = (e) => {
        if (this.joystick.pointerId !== e.pointerId) return;
        this.joystick.active = false;
        this.joystick.pointerId = null;
        this.joystick.x = 0;
        this.joystick.y = 0;
        if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
      };

      this.joyBase.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        this.joystick.active = true;
        this.joystick.pointerId = e.pointerId;
        try { this.joyBase.setPointerCapture(e.pointerId); } catch { /* pointer may already be released */ }
        update(e);
      });
      this.joyBase.addEventListener('pointermove', update);
      this.joyBase.addEventListener('pointerup', end);
      this.joyBase.addEventListener('pointercancel', end);
    }

    // On-screen action buttons.
    const bindButton = (id, action) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        if (action === 'jump') this.jumpRequest = true;
        else this.attackRequest = action;
      });
    };
    bindButton('btn-jump', 'jump');
    bindButton('btn-punch', 'melee');
    bindButton('btn-bolt', 'projectile');
    bindButton('btn-special', 'special');

    // Drag anywhere on the 3D view (touch) to rotate the camera.
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.pointerType !== 'touch') return;
      this.look.active = true;
      this.look.pointerId = e.pointerId;
      this.look.lastX = e.clientX;
      this.look.lastY = e.clientY;
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* pointer may already be released */ }
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.look.active || this.look.pointerId !== e.pointerId) return;
      const dx = e.clientX - this.look.lastX;
      const dy = e.clientY - this.look.lastY;
      this.look.lastX = e.clientX;
      this.look.lastY = e.clientY;
      this.cb.onLook?.(dx * 1.5, dy * 1.5);
    });
    const endLook = (e) => {
      if (this.look.pointerId !== e.pointerId) return;
      this.look.active = false;
      this.look.pointerId = null;
    };
    this.canvas.addEventListener('pointerup', endLook);
    this.canvas.addEventListener('pointercancel', endLook);
  }

  getMove() {
    let x = 0;
    let z = 0;
    for (const k of RIGHT_KEYS) if (this.keys.has(k)) x += 1;
    for (const k of LEFT_KEYS) if (this.keys.has(k)) x -= 1;
    for (const k of FORWARD_KEYS) if (this.keys.has(k)) z += 1;
    for (const k of BACK_KEYS) if (this.keys.has(k)) z -= 1;

    x += this.joystick.x;
    z += this.joystick.y;

    const mag = Math.hypot(x, z);
    if (mag > 1) {
      x /= mag;
      z /= mag;
    }

    const stickRun = Math.hypot(this.joystick.x, this.joystick.y) > 0.95;
    const run = RUN_KEYS.some((k) => this.keys.has(k)) || stickRun;
    return { x, z, run, moving: Math.hypot(x, z) > 0.01 };
  }

  consumeAttack() {
    const attack = this.attackRequest;
    this.attackRequest = null;
    return this.enabled ? attack : null;
  }

  consumeJump() {
    const jump = this.jumpRequest;
    this.jumpRequest = false;
    return this.enabled && jump;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.attackRequest = null;
      this.jumpRequest = false;
      this.joystick.x = 0;
      this.joystick.y = 0;
      if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
    }
  }

  requestLock() {
    try {
      this.canvas.requestPointerLock?.();
    } catch {
      /* pointer lock can fail right after Esc; the game still works without it */
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
}
