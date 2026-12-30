// ============================================================
//  Character — personnage 3D stylisé + besoins + inventaire.
//  Modèle procédural (boxes), animations posées (marche, course,
//  travail, combat, repos), étiquette nominale flottante.
// ============================================================
import * as THREE from '../../vendor/three.module.js';

const M = 0x23272f; // couleur peau / base

export class Character {
  constructor(person, clan, world) {
    this.person = person;
    this.clan = clan;
    this.world = world;
    this.group = new THREE.Group();
    this._buildModel();
    this.label = null;
    this.animPhase = Math.random() * Math.PI * 2;
    this._pose = { la: 0, ra: 0, ll: 0, rl: 0, lean: 0, bob: 0 };
  }

  _buildModel() {
    const p = this.person;
    const c = this.clan;
    const v = p.variant;
    const skin = new THREE.Color(M);
    const cloth = new THREE.Color(c.color);
    if (v.hueShift) cloth.offsetHSL(0, 0, v.hueShift);

    this.torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.72, 0.38),
      new THREE.MeshLambertMaterial({ color: cloth })
    );
    this.torso.position.y = 0.95;
    this.group.add(this.torso);

    // cape / capuchon selon la variante
    if (v.accessory === 'cape') {
      const cape = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.9, 0.06),
        new THREE.MeshLambertMaterial({ color: new THREE.Color(c.accent) })
      );
      cape.position.set(0, 0.85, -0.24);
      this.group.add(cape);
    }

    this.head = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.42, 0.4),
      new THREE.MeshLambertMaterial({ color: skin })
    );
    this.head.position.y = 1.62;
    this.group.add(this.head);

    if (v.accessory === 'hood') {
      const hood = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.22, 0.48),
        new THREE.MeshLambertMaterial({ color: cloth })
      );
      hood.position.y = 1.78;
      this.group.add(hood);
    }

    // bras avec pivot à l'épaule
    const armGeo = new THREE.BoxGeometry(0.18, 0.6, 0.18);
    const armMat = new THREE.MeshLambertMaterial({ color: cloth.clone().multiplyScalar(0.85) });
    this.laPivot = new THREE.Group();
    this.laPivot.position.set(-0.38, 1.28, 0);
    this.la = new THREE.Mesh(armGeo, armMat);
    this.la.position.y = -0.3;
    this.laPivot.add(this.la);
    this.group.add(this.laPivot);

    this.raPivot = new THREE.Group();
    this.raPivot.position.set(0.38, 1.28, 0);
    this.ra = new THREE.Mesh(armGeo, armMat);
    this.ra.position.y = -0.3;
    this.raPivot.add(this.ra);
    this.group.add(this.raPivot);

    // jambes avec pivot à la hanche
    const legGeo = new THREE.BoxGeometry(0.22, 0.68, 0.22);
    const legMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(0x3a3f4a) });
    this.llPivot = new THREE.Group();
    this.llPivot.position.set(-0.16, 0.6, 0);
    this.ll = new THREE.Mesh(legGeo, legMat);
    this.ll.position.y = -0.34;
    this.llPivot.add(this.ll);
    this.group.add(this.llPivot);

    this.rlPivot = new THREE.Group();
    this.rlPivot.position.set(0.16, 0.6, 0);
    this.rl = new THREE.Mesh(legGeo, legMat);
    this.rl.position.y = -0.34;
    this.rlPivot.add(this.rl);
    this.group.add(this.rlPivot);

    this.group.scale.setScalar(v.height);
  }

  setLabel(sprite) {
    this.label = sprite;
    this.group.add(sprite);
  }

  // Animation posée : on calcule les cibles puis on lerp.
  updateAnim(dt, activity, speed) {
    const t = this._pose;
    this.animPhase += dt * (2 + speed * 1.6);
    const ph = this.animPhase;

    let la = 0, ra = 0, ll = 0, rl = 0, lean = 0, bob = 0;
    const amp = Math.min(0.6, 0.2 + speed * 0.18);

    if (activity === 'walk' || activity === 'run') {
      const a = activity === 'run' ? 1.35 : 1;
      ll = Math.sin(ph) * amp * a;
      rl = Math.sin(ph + Math.PI) * amp * a;
      la = Math.sin(ph + Math.PI) * amp * 0.8 * a;
      ra = Math.sin(ph) * amp * 0.8 * a;
      bob = Math.abs(Math.sin(ph * (activity === 'run' ? 2 : 1))) * 0.04 * a;
      lean = activity === 'run' ? 0.12 : 0.04;
    } else if (activity === 'harvest' || activity === 'build' || activity === 'farm') {
      const k = Math.sin(ph * 3) * 0.4;
      la = 1.1 + k;
      ra = 1.1 - k;
      lean = 0.18;
    } else if (activity === 'fight') {
      const k = Math.sin(ph * 6);
      la = 1.4 + k * 0.8;
      ra = 1.4 - k * 0.8;
      lean = 0.22;
    } else if (activity === 'carry') {
      la = 1.2;
      ra = 1.2;
    } else if (activity === 'rest' || activity === 'sleep') {
      la = 0.5;
      ra = 0.5;
      ll = 0.2;
      rl = 0.2;
      lean = -0.15;
    } else {
      // idle : respiration légère
      bob = Math.sin(ph * 0.8) * 0.01;
      la = Math.sin(ph * 0.7) * 0.05;
      ra = Math.sin(ph * 0.7 + 0.5) * 0.05;
    }

    const k = Math.min(1, dt * 10);
    t.la += (la - t.la) * k;
    t.ra += (ra - t.ra) * k;
    t.ll += (ll - t.ll) * k;
    t.rl += (rl - t.rl) * k;
    t.lean += (lean - t.lean) * k;
    t.bob += (bob - t.bob) * k;

    this.laPivot.rotation.x = t.la;
    this.raPivot.rotation.x = t.ra;
    this.llPivot.rotation.x = t.ll;
    this.rlPivot.rotation.x = t.rl;
    this.torso.rotation.x = t.lean;
    this.group.position.y = this._baseY + t.bob;
  }

  get _baseY() {
    return this._placedY ?? 0;
  }

  setPlacedY(y) {
    this._placedY = y;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        if (o.material) o.material.dispose();
      }
    });
  }
}
