// ============================================================
//  CameraRig — système de caméra d'observation complet.
//  Modes : orbite (aérienne), libre (vol), FPS, troisième
//  personne (suivi), souterrain, téléport (mode Dieu).
// ============================================================
import * as THREE from '../../vendor/three.module.js';
import { clamp } from '../core/util.js';
import { WORLD_SIZE } from '../world/world.js';

export class CameraRig {
  constructor(camera, dom, sim) {
    this.camera = camera;
    this.dom = dom;
    this.sim = sim;
    this.mode = 'orbit';
    this.focus = new THREE.Vector3(WORLD_SIZE / 2, 20, WORLD_SIZE / 2);
    this.spherical = { r: 90, theta: Math.PI / 4, phi: 0.55 };
    this.target = null; // personnage suivi
    this.keys = new Set();
    this._drag = false;
    this._last = { x: 0, y: 0 };
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._look = new THREE.Vector3();
    this._desired = new THREE.Vector3();

    this._bind();
  }

  _bind() {
    const dom = this.dom;
    dom.addEventListener('pointerdown', (e) => {
      this._drag = true;
      this._last = { x: e.clientX, y: e.clientY };
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener('pointermove', (e) => {
      if (!this._drag) return;
      const dx = e.clientX - this._last.x;
      const dy = e.clientY - this._last.y;
      this._last = { x: e.clientX, y: e.clientY };
      if (this.mode === 'orbit' || this.mode === 'follow') {
        this.spherical.theta -= dx * 0.005;
        this.spherical.phi = clamp(this.spherical.phi - dy * 0.004, 0.08, 1.45);
      } else {
        // vol libre / FPS : regard par glisser
        this._euler.setFromQuaternion(this.camera.quaternion);
        this._euler.y -= dx * 0.004;
        this._euler.x = clamp(this._euler.x + dy * 0.004, -1.3, 1.3);
        this.camera.quaternion.setFromEuler(this._euler);
      }
    });
    const end = () => (this._drag = false);
    dom.addEventListener('pointerup', end);
    dom.addEventListener('pointercancel', end);
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.mode === 'orbit' || this.mode === 'follow') {
        this.spherical.r = clamp(this.spherical.r + e.deltaY * 0.15, 6, 260);
      } else {
        this._desired.z = clamp(this._desired.z - e.deltaY * 0.05, 0.5, 60);
      }
    }, { passive: false });

    window.addEventListener('keydown', (e) => this.keys.add(e.key.toLowerCase()));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
  }

  cycleMode() {
    const order = ['orbit', 'free', 'fps', 'follow', 'underground'];
    const i = order.indexOf(this.mode);
    this.mode = order[(i + 1) % order.length];
    if (this.mode !== 'follow') this.target = null;
    if (this.mode === 'underground') {
      const h = this.sim.world.getHeight(Math.floor(this.focus.x), Math.floor(this.focus.z));
      this.camera.position.set(this.focus.x, Math.max(4, h - 14), this.focus.z);
    }
    return this.mode;
  }

  setMode(mode) {
    this.mode = mode;
    if (mode !== 'follow') this.target = null;
  }

  follow(target) {
    this.target = target;
    this.mode = 'follow';
    this.spherical.r = 10;
    this.spherical.phi = 0.7;
  }

  teleport(x, z, y = 30) {
    this.focus.set(clamp(x, 2, WORLD_SIZE - 3), y, clamp(z, 2, WORLD_SIZE - 3));
    if (this.mode === 'free' || this.mode === 'fps') {
      this.camera.position.copy(this.focus);
      this._desired.set(clamp(x, 2, WORLD_SIZE - 3), y, clamp(z, 2, WORLD_SIZE - 3));
    }
  }

  update(dt) {
    const cam = this.camera;
    const speed = 42 * dt;

    if (this.mode === 'orbit' || (this.mode === 'follow' && !this.target)) {
      // recentrage sur le focus
      if (this.mode === 'follow' && !this.target) this.focus.set(cam.position.x, 20, cam.position.z);
      const { r, theta, phi } = this.spherical;
      const px = this.focus.x + r * Math.sin(phi) * Math.sin(theta);
      const py = this.focus.y + r * Math.cos(phi);
      const pz = this.focus.z + r * Math.sin(phi) * Math.cos(theta);
      cam.position.set(px, py, pz);
      cam.lookAt(this.focus);
      // déplacement du focus au clavier (déplacement de l'observateur)
      let mx = 0, mz = 0;
      if (this.keys.has('w')) mz -= 1;
      if (this.keys.has('s')) mz += 1;
      if (this.keys.has('a')) mx -= 1;
      if (this.keys.has('d')) mx += 1;
      if (mx || mz) {
        const len = Math.hypot(mx, mz) || 1;
        const f = this.focus;
        f.x += (mx / len) * speed * 2;
        f.z += (mz / len) * speed * 2;
        f.x = clamp(f.x, 2, WORLD_SIZE - 3);
        f.z = clamp(f.z, 2, WORLD_SIZE - 3);
      }
    } else if (this.mode === 'follow' && this.target) {
      // troisième personne : on suit le personnage
      const p = this.target.person;
      const g = this.target.character.group;
      const tx = g.position.x;
      const tz = g.position.z;
      const desired = new THREE.Vector3(
        tx - Math.sin(g.rotation.y) * this.spherical.r,
        g.position.y + 5,
        tz - Math.cos(g.rotation.y) * this.spherical.r
      );
      cam.position.lerp(desired, Math.min(1, dt * 4));
      cam.lookAt(tx, g.position.y + 1.5, tz);
    } else if (this.mode === 'underground') {
      // le regard libre sous terre
      this._euler.setFromQuaternion(cam.quaternion);
      if (this.keys.has('w')) { this._desired.x -= Math.sin(this._euler.y) * speed; this._desired.z -= Math.cos(this._euler.y) * speed; }
      if (this.keys.has('s')) { this._desired.x += Math.sin(this._euler.y) * speed; this._desired.z += Math.cos(this._euler.y) * speed; }
      if (this.keys.has('a')) { this._desired.x += Math.sin(this._euler.y - Math.PI / 2) * speed; this._desired.z += Math.cos(this._euler.y - Math.PI / 2) * speed; }
      if (this.keys.has('d')) { this._desired.x -= Math.sin(this._euler.y - Math.PI / 2) * speed; this._desired.z -= Math.cos(this._euler.y - Math.PI / 2) * speed; }
      if (this.keys.has('q')) this._desired.y += speed;
      if (this.keys.has('e')) this._desired.y -= speed;
      this._desired.x = clamp(this._desired.x, 2, WORLD_SIZE - 3);
      this._desired.z = clamp(this._desired.z, 2, WORLD_SIZE - 3);
      this._desired.y = clamp(this._desired.y, 1, 44);
      cam.position.lerp(this._desired, Math.min(1, dt * 8));
      cam.lookAt(
        cam.position.x + Math.sin(this._euler.y) * Math.cos(this._euler.x),
        cam.position.y + Math.sin(this._euler.x),
        cam.position.z + Math.cos(this._euler.y) * Math.cos(this._euler.x)
      );
    } else {
      // vol libre / FPS : déplacement continu, pas de collision (observateur)
      const fwd = new THREE.Vector3();
      cam.getWorldDirection(fwd);
      fwd.y = 0;
      fwd.normalize();
      const right = new THREE.Vector3().crossVectors(fwd, cam.up).normalize();
      let mx = 0, my = 0, mz = 0;
      if (this.keys.has('w')) mz += 1;
      if (this.keys.has('s')) mz -= 1;
      if (this.keys.has('a')) mx -= 1;
      if (this.keys.has('d')) mx += 1;
      if (this.keys.has('q') || this.keys.has('r')) my += 1;
      if (this.keys.has('e')) my -= 1;
      const move = new THREE.Vector3()
        .addScaledVector(fwd, mz)
        .addScaledVector(right, mx)
        .addScaledVector(cam.up, my)
        .normalize()
        .multiplyScalar(speed);
      if (mx || mz || my) cam.position.add(move);
      cam.position.x = clamp(cam.position.x, 2, WORLD_SIZE - 3);
      cam.position.z = clamp(cam.position.z, 2, WORLD_SIZE - 3);
      cam.position.y = clamp(cam.position.y, 1, 80);
      if (this.mode === 'fps') cam.position.y = Math.max(cam.position.y, 1.6);
    }
  }

  // Point de regard actuel (pour la sélection par clic)
  get focusPoint() {
    return this.focus;
  }
}
