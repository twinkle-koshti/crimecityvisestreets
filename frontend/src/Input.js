// Unified desktop + touch input. Keyboard: WASD / arrows, Shift run or turbo,
// Space take-down, J jump / parachute, E interact (steal/exit area/garage/pad),
// F alias for interact & exiting vehicles, Q ability, Escape/P pause. Mouse
// click also triggers a take-down. Mobile: virtual stick + action buttons plus
// dedicated driving controls.

export class Input {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.keys = new Set();
    this.touchVector = { x: 0, z: 0, magnitude: 0 };
    this.touchActive = false;
    this.touchDrive = { accel: false, brake: false, left: false, right: false, boost: false };
    this._touchDriveBound = false;
    this.stickPointer = null;
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      (('ontouchstart' in window) || navigator.maxTouchPoints > 0) &&
      window.matchMedia('(pointer: coarse)').matches;
    this._bound = [];
    this._setupKeyboard();
    this._setupCanvasPointer();
    this._setupWindowCleanup();
  }

  _on(target, event, fn, opts) {
    target.addEventListener(event, fn, opts);
    this._bound.push([target, event, fn, opts]);
  }

  _isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  _setupKeyboard() {
    this._on(window, 'keydown', (e) => {
      if (e.target && this._isTypingTarget(e.target)) return;
      this.handlers.onGesture?.();
      const code = e.code;
      const gameplayActive = this.handlers.isGameplayActive
        ? !!this.handlers.isGameplayActive()
        : true;
      if (gameplayActive && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      const wasDown = this.keys.has(code);
      this.keys.add(code);
      if (wasDown || e.repeat) return;
      if (code === 'Space') {
        if (gameplayActive) this.handlers.onTakedown?.('key');
      } else if (code === 'KeyJ') {
        if (gameplayActive) this.handlers.onJump?.();
      } else if (code === 'KeyE' || code === 'KeyF') {
        if (gameplayActive) this.handlers.onInteract?.();
      } else if (code === 'KeyQ') {
        if (gameplayActive) this.handlers.onAbility?.();
      } else if (code === 'Escape' || code === 'KeyP') {
        this.handlers.onPause?.();
      }
    });
    this._on(window, 'keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _setupCanvasPointer() {
    this._on(this.canvas, 'pointerdown', (e) => {
      this.handlers.onGesture?.();
      if (e.pointerType === 'mouse' && e.button === 0) {
        this.handlers.onTakedown?.('click');
      }
    });
    this._on(this.canvas, 'contextmenu', (e) => e.preventDefault());
  }

  _setupWindowCleanup() {
    this._on(window, 'blur', () => {
      this.keys.clear();
      this._resetStick();
      this._resetTouchDrive();
    });
  }

  bindTouchControls({ zone, knob, takedownBtn, abilityBtn, jumpBtn, interactBtn }) {
    if (!zone || !knob) return;
    this.stickZone = zone;
    this.stickKnob = knob;
    const maxRadius = 44;

    const updateFromEvent = (e) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const len = Math.hypot(dx, dy);
      const clampedLen = Math.min(len, maxRadius);
      if (len > 0.001) {
        dx = (dx / len) * clampedLen;
        dy = (dy / len) * clampedLen;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / maxRadius;
      const ny = dy / maxRadius;
      const mag = Math.min(1, Math.hypot(nx, ny));
      this.touchVector.x = mag > 0.08 ? nx : 0;
      this.touchVector.z = mag > 0.08 ? ny : 0;
      this.touchVector.magnitude = mag;
      this.touchActive = mag > 0.08;
    };

    this._on(zone, 'pointerdown', (e) => {
      e.preventDefault();
      this.handlers.onGesture?.();
      this.stickPointer = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      zone.classList.add('active');
      updateFromEvent(e);
    });
    this._on(zone, 'pointermove', (e) => {
      if (this.stickPointer !== e.pointerId) return;
      e.preventDefault();
      updateFromEvent(e);
    });
    const end = (e) => {
      if (this.stickPointer !== e.pointerId) return;
      this._resetStick();
      zone.classList.remove('active');
    };
    this._on(zone, 'pointerup', end);
    this._on(zone, 'pointercancel', end);

    if (takedownBtn) {
      this._on(takedownBtn, 'pointerdown', (e) => {
        e.preventDefault();
        this.handlers.onGesture?.();
        this.handlers.onTakedown?.('touch');
      });
    }
    if (abilityBtn) {
      this._on(abilityBtn, 'pointerdown', (e) => {
        e.preventDefault();
        this.handlers.onGesture?.();
        this.handlers.onAbility?.();
      });
    }
    if (jumpBtn) {
      this._on(jumpBtn, 'pointerdown', (e) => {
        e.preventDefault();
        this.handlers.onGesture?.();
        this.handlers.onJump?.();
      });
    }
    if (interactBtn) {
      this._on(interactBtn, 'pointerdown', (e) => {
        e.preventDefault();
        this.handlers.onGesture?.();
        this.handlers.onInteract?.();
      });
    }
  }

  bindDriveControls({ accelBtn, brakeBtn, leftBtn, rightBtn, boostBtn, exitBtn }) {
    if (this._touchDriveBound) return;
    this._touchDriveBound = true;
    this.driveButtons = { accelBtn, brakeBtn, leftBtn, rightBtn, boostBtn, exitBtn };
    const bindHold = (btn, key) => {
      if (!btn) return;
      const down = (e) => {
        e.preventDefault();
        this.handlers.onGesture?.();
        this.touchDrive[key] = true;
        btn.classList.add('pressed');
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      };
      const up = (e) => {
        if (e) e.preventDefault();
        this.touchDrive[key] = false;
        btn.classList.remove('pressed');
      };
      this._on(btn, 'pointerdown', down);
      this._on(btn, 'pointerup', up);
      this._on(btn, 'pointercancel', up);
      this._on(btn, 'lostpointercapture', up);
    };
    bindHold(accelBtn, 'accel');
    bindHold(brakeBtn, 'brake');
    bindHold(leftBtn, 'left');
    bindHold(rightBtn, 'right');
    bindHold(boostBtn, 'boost');
    if (exitBtn) {
      this._on(exitBtn, 'pointerdown', (e) => {
        e.preventDefault();
        this.handlers.onGesture?.();
        this.handlers.onInteract?.();
      });
    }
  }

  getDriveInput() {
    const d = this.touchDrive;
    const throttle = (d.accel ? 1 : 0) - (d.brake ? 1 : 0);
    const steer = (d.right ? 1 : 0) - (d.left ? 1 : 0);
    return { throttle, steer, turbo: d.boost };
  }

  _resetTouchDrive() {
    this.touchDrive.accel = false;
    this.touchDrive.brake = false;
    this.touchDrive.left = false;
    this.touchDrive.right = false;
    this.touchDrive.boost = false;
    const b = this.driveButtons;
    if (b) {
      for (const btn of Object.values(b)) btn?.classList.remove('pressed');
    }
  }

  _resetStick() {
    this.stickPointer = null;
    this.touchActive = false;
    this.touchVector.x = 0;
    this.touchVector.z = 0;
    this.touchVector.magnitude = 0;
    if (this.stickKnob) this.stickKnob.style.transform = 'translate(0px, 0px)';
    if (this.stickZone) this.stickZone.classList.remove('active');
  }

  getMoveVector() {
    let x = 0;
    let z = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.touchActive) {
      x += this.touchVector.x;
      z += this.touchVector.z;
    }
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z, magnitude: Math.min(1, len) };
  }

  isRunning() {
    return (
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      (this.touchActive && this.touchVector.magnitude >= 0.86)
    );
  }

  isTurbo() {
    return (
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      !!this.touchDrive.boost
    );
  }

  clear() {
    this.keys.clear();
    this._resetStick();
    this._resetTouchDrive();
  }

  dispose() {
    for (const [target, event, fn, opts] of this._bound) {
      target.removeEventListener(event, fn, opts);
    }
    this._bound = [];
    this.keys.clear();
    this._resetStick();
    this._resetTouchDrive();
  }
}
