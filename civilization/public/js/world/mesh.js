// ============================================================
//  Mesh du monde — rendu voxel par chunks avec InstancedMesh
//  Culling des faces (seuls les blocks exposés sont rendus),
//  mise à jour des chunks modifiés, affichage progressif
//  selon la position de la caméra.
// ============================================================
import * as THREE from '../../vendor/three.module.js';
import { B, OPAQUE, BLOCK_INFO } from './blocks.js';
import { CHUNK, WORLD_SIZE, WORLD_HEIGHT, WATER_LEVEL } from './world.js';
import { hash2 } from '../core/util.js';

// Types « transparents » : un bloc voisin de l'un d'eux expose ses faces.
const TRANSPARENT = new Uint8Array(20).fill(0);
TRANSPARENT[B.AIR] = 1;
TRANSPARENT[B.WATER] = 1;
TRANSPARENT[B.GLASS] = 1;
TRANSPARENT[B.TORCH] = 1;

const VEC = new THREE.Vector3();
const QUAT = new THREE.Quaternion();
const SCALE = new THREE.Vector3(1, 1, 1);

export class WorldMesh {
  constructor(world, scene) {
    this.world = world;
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    // MeshBasicMaterial : shader le plus simple, fonctionne sur tous les WebGL
    // (y compris Android WebView où les shaders Lambert/Standard échouent parfois).
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.chunkMeshes = new Map(); // key -> InstancedMesh
    this.visibleKeys = new Set();
    this.viewRadius = 9; // chunks de rayon autour de la caméra
    this.workBudget = 6000; // instances à traiter par frame
    this._pending = []; // chunks à (re)mesher
    this._toRemove = [];

    // plan d'eau global
    this.waterGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
    this.waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshBasicMaterial({
      color: 0x2f6ea8,
      transparent: true,
      opacity: 0.82,
    });
    this.water = new THREE.Mesh(this.waterGeo, this.waterMat);
    this.water.position.set(WORLD_SIZE / 2, WATER_LEVEL, WORLD_SIZE / 2);
    this.water.userData.isWater = true;
    this.group.add(this.water);

    world.onChange = () => this._scheduleChunk(world._lastChangeChunk);
  }

  _scheduleChunk(key) {
    if (key == null) return;
    const arr = this._pending;
    if (!arr.includes(key)) arr.push(key);
  }

  update(cameraPos) {
    // 1. Chunks visibles selon la caméra
    const cx = Math.floor(cameraPos.x / CHUNK);
    const cz = Math.floor(cameraPos.z / CHUNK);
    const wanted = new Set();
    for (let dz = -this.viewRadius; dz <= this.viewRadius; dz++) {
      for (let dx = -this.viewRadius; dx <= this.viewRadius; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > this.viewRadius * 1.4) continue;
        const kx = cx + dx;
        const kz = cz + dz;
        if (kx < 0 || kz < 0 || kx >= WORLD_SIZE / CHUNK || kz >= WORLD_SIZE / CHUNK) continue;
        wanted.add(`${kx},${kz}`);
      }
    }
    for (const key of this.visibleKeys) {
      if (!wanted.has(key)) this._removeChunk(key);
    }
    for (const key of wanted) {
      if (!this.visibleKeys.has(key)) {
        this.visibleKeys.add(key);
        this._pending.push(key);
      }
    }

    // 2. Remesh des chunks en attente (budget par frame)
    while (this._pending.length && this.workBudget > 0) {
      const key = this._pending.shift();
      this._remeshChunk(key);
    }
  }

  _removeChunk(key) {
    this.visibleKeys.delete(key);
    const m = this.chunkMeshes.get(key);
    if (m) {
      this.group.remove(m);
      m.dispose();
      this.chunkMeshes.delete(key);
    }
  }

  _remeshChunk(key) {
    const world = this.world;
    const [cx, cz] = key.split(',').map(Number);
    const chunk = world.chunks.get(key);
    if (!chunk) return;

    const existing = this.chunkMeshes.get(key);
    if (existing) {
      this.group.remove(existing);
      existing.dispose();
      this.chunkMeshes.delete(key);
    }

    // Collecte des blocks exposés
    const positions = [];
    const colors = [];
    const baseX = cx * CHUNK;
    const baseZ = cz * CHUNK;

    const isTrans = (x, y, z) => {
      // hors monde → traité comme vide (expose les faces côté bord)
      if (x < 0 || z < 0 || x >= WORLD_SIZE || z >= WORLD_SIZE || y < 0 || y >= WORLD_HEIGHT) {
        return true;
      }
      return TRANSPARENT[world.getBlock(x, y, z)] === 1;
    };

    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const x = baseX + lx;
        const z = baseZ + lz;
        for (let y = 0; y < WORLD_HEIGHT; y++) {
          const t = chunk.data[(y * CHUNK + lz) * CHUNK + lx];
          if (t === B.AIR || t === B.WATER) continue;
          const info = BLOCK_INFO[t];
          const expose =
            (y === WORLD_HEIGHT - 1 || isTrans(x, y + 1, z)) &&
            (y === 0 || isTrans(x, y - 1, z)) &&
            isTrans(x + 1, y, z) &&
            isTrans(x - 1, y, z) &&
            isTrans(x, y, z + 1) &&
            isTrans(x, y, z - 1);
          if (!expose) continue;
          positions.push(x + 0.5, y + 0.5, z + 0.5);
          // variation déterministe légère par block
          const v = (hash2(x * 73, z * 149 + y * 17, 3) - 0.5) * 0.08;
          // Three.js attend des couleurs en 0..1 (normalisées)
          colors.push(
            (info.color[0] * (1 + v)) / 255,
            (info.color[1] * (1 + v)) / 255,
            (info.color[2] * (1 + v)) / 255
          );
        }
      }
    }

    if (positions.length === 0) {
      chunk.dirty = false;
      return;
    }

    const n = positions.length / 3;
    const mesh = new THREE.InstancedMesh(this.boxGeo, this.mat, n);
    const colorAttr = new THREE.InstancedBufferAttribute(new Float32Array(colors), 3);
    mesh.instanceColor = colorAttr;

    const mat4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      mat4.makeTranslation(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      mesh.setMatrixAt(i, mat4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData.chunkKey = key;
    this.group.add(mesh);
    this.chunkMeshes.set(key, mesh);
    chunk.dirty = false;
    this.workBudget -= n;
  }

  // Rafraîchir un chunk après modification (réinitialise le flag dirty)
  markDirty(cx, cz) {
    this._pending.push(`${cx},${cz}`);
  }

  dispose() {
    for (const m of this.chunkMeshes.values()) {
      this.group.remove(m);
      m.dispose();
    }
    this.chunkMeshes.clear();
  }
}
