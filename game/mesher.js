/* ============================================================
   MATCHLY — Maillage des morceaux (mesh) avec occlusion ambiante
   ------------------------------------------------------------
   Chaque cube visible produit 2 triangles. Les faces entre deux
   blocs opaques sont supprimées. L'occlusion ambiante est calculée
   par les 3 voisins diagonaux de chaque sommet (méthode classique
   0-3) : les coins « dans l'ombre » sont assombris.

   Les faces sont réparties en 4 groupes de rendu :
     · opaque      (pierre, terre, bois…)
     · cutout      (feuillage, herbes, fleurs : les trous sont percés)
     · translucide (verre : mélangé par alpha)
     · eau         (translucide, animée, surface à 7/8 de bloc)

   Les plantes (herbe sauvage, fleurs) n'ont pas de faces de cube :
   elles sont dessinées en croix, comme dans Minecraft.
   ============================================================ */
(function (global) {
  "use strict";

  const CHUNK_X = 16, CHUNK_Z = 16, CHUNK_Y = 64;
  const WATER_SURFACE = 0.875;   // hauteur de l'eau (14/16)

  /* Sens de rotation des sommets pour que les normales soient
     bien orientées en comptant les triangles dans le sens direct. */
  const FACES = [
    { dir: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.0 },      // dessus
    { dir: [0, -1, 0], corners: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]], shade: 0.55 },   // dessous
    { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.8 },    // nord
    { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.8 },      // sud
    { dir: [-1, 0, 0], corners: [[0, 1, 1], [0, 1, 0], [0, 0, 0], [0, 0, 1]], shade: 0.7 },    // ouest
    { dir: [1, 0, 0], corners: [[1, 1, 0], [1, 1, 1], [1, 0, 1], [1, 0, 0]], shade: 0.7 },      // est
  ];

  /* Les 4 coins d'une face, dans l'ordre, et leurs voisins diagonaux
     (côté, côté, coin) pour l'occlusion ambiante. */
  const AO_NEIGHBOURS = [
    // face +Y (dessus)
    [[1, 0, 0], [0, 0, 1], [1, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [1, 0, 1]],
    [[0, 0, 1], [0, 0, 0], [1, 0, 1]],
    [[1, 0, 0], [0, 0, 0], [1, 0, 1]],
    // face -Y (dessous)
    [[0, 0, 0], [1, 0, 1], [0, 0, 1]],
    [[1, 0, 0], [0, 0, 0], [1, 0, 1]],
    [[1, 0, 0], [1, 0, 1], [0, 0, 0]],
    [[0, 0, 0], [1, 0, 1], [1, 0, 1]],
    // face -Z (nord)
    [[0, 0, 1], [0, 1, 0], [0, 1, 1]],
    [[0, 0, 0], [0, 1, 1], [0, 1, 0]],
    [[0, 0, 0], [0, 0, 1], [0, 1, 1]],
    [[0, 0, 1], [0, 1, 0], [0, 1, 0]],
    // face +Z (sud)
    [[0, 0, 0], [0, 1, 1], [0, 1, 0]],
    [[1, 0, 1], [0, 1, 0], [0, 1, 1]],
    [[1, 0, 1], [0, 0, 0], [0, 1, 0]],
    [[0, 0, 0], [0, 1, 1], [0, 1, 1]],
    // face -X (ouest) : sommets dans l'ordre inverse, comme les coins
    [[0, 0, 0], [0, 1, 1], [0, 1, 1]],
    [[0, 0, 1], [0, 0, 0], [0, 1, 0]],
    [[0, 0, 1], [0, 1, 0], [0, 1, 1]],
    [[0, 0, 0], [0, 1, 1], [0, 1, 0]],
    // face +X (est) : sommets dans l'ordre inverse
    [[1, 0, 1], [0, 0, 0], [0, 1, 0]],
    [[1, 0, 0], [0, 0, 1], [0, 1, 1]],
    [[1, 0, 0], [0, 1, 1], [0, 1, 0]],
    [[1, 0, 1], [0, 1, 0], [0, 1, 1]],
  ];

  /* Les deux plans croisés d'une plante, en coordonnées locales. */
  const CROSS_PLANES = [
    {
      normal: [-0.7071, 0, 0.7071],
      corners: [[0, 0, 0], [1, 0, 1], [1, 1, 1], [0, 1, 0]],
    },
    {
      normal: [0.7071, 0, 0.7071],
      corners: [[1, 0, 0], [0, 0, 1], [0, 1, 1], [1, 1, 0]],
    },
  ];

  function isOpaque(blockId) {
    const block = global.MCWorld.BLOCKS[blockId];
    return !!(block && block.opaque);
  }

  function occludes(blockId) {
    const block = global.MCWorld.BLOCKS[blockId];
    return !!(block && (block.opaque || block.alphaTest));
  }

  /** Groupe de rendu d'un bloc. */
  function renderGroup(block) {
    if (!block) return 0;
    if (block.liquid) return 3;
    if (block.translucent) return 2;
    if (block.alphaTest) return 1;
    return 0;
  }

  /**
   * Construit le maillage d'un morceau.
   * @param {object} chunk  morceau avec .blocks
   * @param {function} neighborBlock  (x,y,z) => id, en coordonnées monde
   * @returns {object} { positions, normals, uvs, shades, blockIds, faceIds, indices, groups }
   */
  function buildChunkMesh(chunk, neighborBlock) {
    // Buffers extensibles : on part d'une taille raisonnable et on
    // double si nécessaire (évite d'allouer des mégaoctets à chaque fois).
    let capacity = 4096;
    let positions = new Float32Array(capacity * 3);
    let normals = new Float32Array(capacity * 3);
    let uvs = new Float32Array(capacity * 2);
    let shades = new Float32Array(capacity);
    let blockIds = new Uint16Array(capacity);
    let faceIds = new Uint8Array(capacity);
    const grow = () => {
      capacity *= 2;
      const p2 = new Float32Array(capacity * 3); p2.set(positions); positions = p2;
      const n2 = new Float32Array(capacity * 3); n2.set(normals); normals = n2;
      const u2 = new Float32Array(capacity * 2); u2.set(uvs); uvs = u2;
      const s2 = new Float32Array(capacity); s2.set(shades); shades = s2;
      const b2 = new Uint16Array(capacity); b2.set(blockIds); blockIds = b2;
      const f2 = new Uint8Array(capacity); f2.set(faceIds); faceIds = f2;
    };
    // quatre plages d'indices : opaque, cutout, translucide, eau
    const groups = [[], [], [], []];
    const baseX = chunk.cx * CHUNK_X;
    const baseZ = chunk.cz * CHUNK_Z;

    let vertexCount = 0;

    // Volume élargi (morceau + une bordure) : l'occlusion ambiante a
    // besoin des voisins immédiats, on les copie une fois pour éviter
    // des milliers d'appels au monde.
    const PW = CHUNK_X + 2, PH = CHUNK_Y, PD = CHUNK_Z + 2;
    const padded = new Uint8Array(PW * PH * PD);
    const padIndex = (x, y, z) => (y * PD + z) * PW + x;
    for (let y = 0; y < CHUNK_Y; y++) {
      for (let z = 0; z < CHUNK_Z; z++) {
        for (let x = 0; x < CHUNK_X; x++) {
          padded[padIndex(x + 1, y, z + 1)] = chunk.blocks[(y * CHUNK_Z + z) * CHUNK_X + x];
        }
      }
    }
    // la bordure : uniquement les faces supérieures, inférieures et latérales
    for (let y = 0; y < CHUNK_Y; y++) {
      for (let z = 0; z < CHUNK_Z; z++) {
        padded[padIndex(0, y, z + 1)] = neighborBlock(baseX - 1, y, baseZ + z);
        padded[padIndex(CHUNK_X + 1, y, z + 1)] = neighborBlock(baseX + CHUNK_X, y, baseZ + z);
      }
    }
    for (let y = 0; y < CHUNK_Y; y++) {
      for (let x = 0; x < CHUNK_X; x++) {
        padded[padIndex(x + 1, y, 0)] = neighborBlock(baseX + x, y, baseZ - 1);
        padded[padIndex(x + 1, y, CHUNK_Z + 1)] = neighborBlock(baseX + x, y, baseZ + CHUNK_Z);
      }
    }
    // les coins de la bordure (utiles pour l'occlusion ambiante)
    for (let y = 0; y < CHUNK_Y; y++) {
      padded[padIndex(0, y, 0)] = neighborBlock(baseX - 1, y, baseZ - 1);
      padded[padIndex(CHUNK_X + 1, y, 0)] = neighborBlock(baseX + CHUNK_X, y, baseZ - 1);
      padded[padIndex(0, y, CHUNK_Z + 1)] = neighborBlock(baseX - 1, y, baseZ + CHUNK_Z);
      padded[padIndex(CHUNK_X + 1, y, CHUNK_Z + 1)] = neighborBlock(baseX + CHUNK_X, y, baseZ + CHUNK_Z);
    }

    // tables pré-calculées : évite de tester les propriétés à chaque fois
    const OPAQUE = new Uint8Array(256);
    const OCCLUDES = new Uint8Array(256);
    const GROUP = new Uint8Array(256);
    const CROSS = new Uint8Array(256);
    const LIQUID = new Uint8Array(256);
    const blocks = global.MCWorld.BLOCKS;
    for (let id = 0; id < blocks.length && id < 256; id++) {
      const block = blocks[id];
      if (!block) continue;
      OPAQUE[id] = block.opaque ? 1 : 0;
      OCCLUDES[id] = (block.opaque || block.alphaTest) ? 1 : 0;
      GROUP[id] = renderGroup(block);
      CROSS[id] = block.model === "cross" ? 1 : 0;
      LIQUID[id] = block.liquid ? 1 : 0;
    }

    // lecture directe dans le volume élargi (coordonnées locales -1..16)
    const at = (x, y, z) => {
      if (y < 0 || y >= CHUNK_Y) return 0;
      return padded[padIndex(x + 1, y, z + 1)];
    };

    // on ne maille que jusqu'à la hauteur utile du morceau : au-delà,
    // il n'y a que de l'air.
    const topLimit = Math.min(CHUNK_Y, Math.max(1, (chunk.maxY || CHUNK_Y)));

    for (let y = 0; y < topLimit; y++) {
      for (let z = 0; z < CHUNK_Z; z++) {
        for (let x = 0; x < CHUNK_X; x++) {
          const id = chunk.blocks[(y * CHUNK_Z + z) * CHUNK_X + x];
          if (id === 0) continue;
          const block = blocks[id];
          if (!block) continue;
          const group = GROUP[id];
          const wx = baseX + x, wy = y, wz = baseZ + z;

          /* ---------- plantes en croix ---------- */
          if (CROSS[id]) {
            for (const plane of CROSS_PLANES) {
              // les deux faces : la plante est visible des deux côtés
              for (let side = 0; side < 2; side++) {
                if (vertexCount + 4 > capacity) grow();
                const faceStart = vertexCount;
                const order = side === 0 ? [0, 1, 2, 3] : [3, 2, 1, 0];
                const sign = side === 0 ? 1 : -1;
                for (let c = 0; c < 4; c++) {
                  const corner = plane.corners[order[c]];
                  const v = vertexCount + c;
                  const p3 = v * 3;
                  positions[p3] = baseX + x + corner[0];
                  positions[p3 + 1] = wy + corner[1];
                  positions[p3 + 2] = baseZ + z + corner[2];
                  normals[p3] = plane.normal[0] * sign;
                  normals[p3 + 1] = 0;
                  normals[p3 + 2] = plane.normal[2] * sign;
                  blockIds[v] = id;
                  faceIds[v] = 0;
                  // les plantes ne reçoivent pas d'occlusion ambiante :
                  // elles resteraient sombres au pied d'un arbre
                  shades[v] = 0.92;
                  uvs[v * 2] = corner[0];
                  uvs[v * 2 + 1] = corner[1];
                }
                groups[group].push(
                  faceStart, faceStart + 1, faceStart + 2,
                  faceStart, faceStart + 2, faceStart + 3,
                );
                vertexCount += 4;
              }
            }
            continue;
          }

          const isLiquid = LIQUID[id] === 1;
          // hauteur de la surface : l'eau s'arrête à 7/8 de bloc,
          // sauf si le bloc suivant est encore de l'eau
          const surface = isLiquid
            ? (LIQUID[at(x, wy + 1, z)] ? 1 : WATER_SURFACE)
            : 1;

          for (let f = 0; f < FACES.length; f++) {
            const face = FACES[f];
            const neighbor = at(x + face.dir[0], wy + face.dir[1], z + face.dir[2]);
            if (OPAQUE[neighbor]) continue;
            // pas de face entre deux blocs identiques translucides ni entre
            // deux blocs d'eau voisins : ces faces ne se voient jamais, et
            // dans un océan elles font exploser le nombre de sommets
            if ((group === 2 || group === 3) && neighbor === id) continue;
            // une plante (herbe, fleur) ne remplit pas le cube : la face
            // du bloc dessous reste visible, sinon on voit à travers le sol

            if (vertexCount + 4 > capacity) grow();
            const faceStart = vertexCount;
            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              const v = vertexCount + c;
              const px = x + corner[0], pz = z + corner[2];
              const pyi = wy + corner[1];                 // position entière
              const py = (corner[1] === 1 && surface < 1) ? wy + surface : pyi;
              const p3 = v * 3;
              positions[p3] = baseX + px;
              positions[p3 + 1] = py;
              positions[p3 + 2] = baseZ + pz;
              normals[p3] = face.dir[0];
              normals[p3 + 1] = face.dir[1];
              normals[p3 + 2] = face.dir[2];
              blockIds[v] = id;
              faceIds[v] = f;

              // occlusion ambiante : on compte les voisins opaques autour du sommet
              const trio = AO_NEIGHBOURS[f * 4 + c];
              const side1 = OCCLUDES[at(px + trio[0][0], pyi + trio[0][1], pz + trio[0][2])];
              const side2 = OCCLUDES[at(px + trio[1][0], pyi + trio[1][1], pz + trio[1][2])];
              const cornerOccluded = OCCLUDES[at(px + trio[2][0], pyi + trio[2][1], pz + trio[2][2])];
              const ao = (side1 && side2) ? 0 : 3 - (side1 + side2 + cornerOccluded);
              shades[v] = (0.45 + (ao / 3) * 0.55) * face.shade;

              uvs[v * 2] = corner[0];
              uvs[v * 2 + 1] = corner[1];
            }
            groups[group].push(
              faceStart, faceStart + 1, faceStart + 2,
              faceStart, faceStart + 2, faceStart + 3,
            );
            vertexCount += 4;
          }
        }
      }
    }

    // on concatène les groupes en un seul buffer d'indices
    const allIndices = [];
    const groupRanges = [];
    for (const list of groups) {
      groupRanges.push({ offset: allIndices.length, count: list.length });
      for (const value of list) allIndices.push(value);
    }

    return {
      positions: positions.subarray(0, vertexCount * 3),
      normals: normals.subarray(0, vertexCount * 3),
      uvs: uvs.subarray(0, vertexCount * 2),
      shades: shades.subarray(0, vertexCount),
      blockIds: blockIds.subarray(0, vertexCount),
      faceIds: faceIds.subarray(0, vertexCount),
      indices: new Uint16Array(allIndices),
      groupRanges,
      vertexCount,
      triangleCount: allIndices.length / 3,
    };
  }

  global.MCMesher = {
    buildChunkMesh, FACES, CROSS_PLANES, WATER_SURFACE,
    isOpaque, occludes, renderGroup,
  };
})(typeof window !== "undefined" ? window : globalThis);
