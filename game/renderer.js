/* ============================================================
   MATCHLY — Rendu WebGL du monde voxel
   ------------------------------------------------------------
   Un seul shader : textures 2D depuis un atlas, occlusion ambiante
   par sommet, brouillard et cycle jour/nuit.
   ============================================================ */
(function (global) {
  "use strict";

  const CHUNK_X = 16, CHUNK_Z = 16, CHUNK_Y = 64;
  const ATLAS_COLS = 8;
  const ATLAS_ROWS = 6;         // 48 cellules : assez pour toutes les textures
  const TILE = 32;              // résolution d'une texture dans l'atlas

  const VERTEX_SHADER = `
precision highp float;
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv;      // coordonnée locale dans la face (0..1)
attribute vec2 aCell;    // cellule de la texture dans l'atlas (colonne, ligne)
attribute float aShade;
attribute float aMode;   // 0 opaque · 1 cutout · 2 translucide
uniform mat4 uProjection;
uniform mat4 uView;
uniform float uTileSize;
uniform vec2 uAtlasSize; // taille de l'atlas en texels
varying vec2 vUv;
varying float vShade;
varying float vLight;
varying float vFog;
varying float vMode;
varying vec3 vNormal;

void main() {
  vec4 world = vec4(aPosition, 1.0);
  vec4 viewPos = uView * world;
  gl_Position = uProjection * viewPos;

  vNormal = aNormal;
  vShade = aShade;
  vMode = aMode;

  // On échantillonne au centre des texels de la cellule : aucune
  // contamination avec les cellules voisines de l'atlas.
  vec2 texel = aCell * uTileSize + 0.5 + aUv * (uTileSize - 1.0);
  vUv = texel / uAtlasSize;

  // brouillard : la distance est calculée dans l'espace vue
  float dist = length(viewPos.xyz);
  vFog = smoothstep(uFogNear, uFogFar, dist);

  // lumière directionnelle simple (le soleil)
  float sun = max(dot(normalize(aNormal), normalize(vec3(0.45, 0.85, 0.25))), 0.0);
  vLight = 0.55 + 0.45 * sun;
}`;

  const FRAGMENT_SHADER = `
precision highp float;
uniform sampler2D uAtlas;
uniform vec3 uFogColor;
uniform vec3 uSkyColor;
uniform float uAlphaCutoff;
varying vec2 vUv;
varying float vShade;
varying float vLight;
varying float vFog;
varying float vMode;
varying vec3 vNormal;

void main() {
  vec4 texel = texture2D(uAtlas, vUv);
  // cutout : les pixels transparents sont percés (feuillage)
  if (vMode < 1.5 && texel.a < uAlphaCutoff) discard;

  vec3 color = texel.rgb * vShade * vLight;
  // le ciel se reflète légèrement sur les faces tournées vers le haut
  color = mix(color, uSkyColor * 0.35, max(vNormal.y, 0.0) * 0.18);
  color = mix(color, uFogColor, vFog);

  float alpha = 1.0;
  if (vMode > 1.5) alpha = texel.a * 0.72;   // eau et verre
  gl_FragColor = vec4(color, alpha);
}`;

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error("Compilation du shader impossible : " + log);
    }
    return shader;
  }

  function createProgram(gl) {
    const program = gl.createProgram();
    gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error("Édition de liens impossible : " + log);
    }
    return program;
  }

  /**
   * Construit l'atlas de textures à partir des data-URI SVG de blocks.js.
   * Chaque bloc reçoit une cellule ; les UV sont recalculées côté mesheur.
   */
  function buildAtlas(canvas, textures) {
    const ctx = canvas.getContext("2d");
    const names = Object.keys(textures);
    const rows = Math.max(ATLAS_ROWS, Math.ceil(names.length / ATLAS_COLS));
    canvas.width = ATLAS_COLS * TILE;
    canvas.height = rows * TILE;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const cells = {};
    const grid = { cols: ATLAS_COLS, rows };

    return new Promise((resolve) => {
      let pending = names.length;
      if (!pending) { resolve(cells); return; }
      const done = () => { if (--pending === 0) resolve(cells); };

      const fallback = (name) => {
        // aplat gris si la texture n'a pas pu être chargée
        const index = names.indexOf(name);
        const col = index % ATLAS_COLS, row = Math.floor(index / ATLAS_COLS);
        ctx.fillStyle = "#888888";
        ctx.fillRect(col * TILE, row * TILE, TILE, TILE);
        cells[name] = { col, row };
      };

      // sans Images (Node, environnement restreint) on reste utilisable
      if (typeof Image === "undefined") {
        names.forEach(fallback);
        resolve(cells);
        return;
      }

      names.forEach((name, index) => {
        const image = new Image();
        image.onload = () => {
          const col = index % ATLAS_COLS, row = Math.floor(index / ATLAS_COLS);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(image, col * TILE, row * TILE, TILE, TILE);
          cells[name] = { col, row };
          done();
        };
        image.onerror = () => {
          fallback(name);
          if (--pending === 0) resolve(cells);
        };
        image.src = textures[name];
      });
    });
  }

  function Renderer(canvas, options) {
    const opts = options || {};
    this.canvas = canvas;
    this.atlasCells = {};
    this.chunkMeshes = new Map();
    this.fov = (opts.fov || 70) * Math.PI / 180;
    this.near = 0.08;
    this.far = (opts.renderDistance || 6) * CHUNK_X * 1.6;
    this.fogNear = this.far * 0.45;
    this.fogFar = this.far * 0.95;
    this.dayTime = 0.3;
    this.stats = { chunks: 0, triangles: 0, drawCalls: 0 };

    const gl = canvas.getContext("webgl", { antialias: false, alpha: false })
      || canvas.getContext("experimental-webgl", { antialias: false, alpha: false });
    if (!gl) throw new Error("WebGL n'est pas disponible sur cet appareil.");
    this.gl = gl;

    this.program = createProgram(gl);
    this.locations = {
      position: gl.getAttribLocation(this.program, "aPosition"),
      normal: gl.getAttribLocation(this.program, "aNormal"),
      cell: gl.getAttribLocation(this.program, "aCell"),
      mode: gl.getAttribLocation(this.program, "aMode"),
      uv: gl.getAttribLocation(this.program, "aUv"),
      shade: gl.getAttribLocation(this.program, "aShade"),
      projection: gl.getUniformLocation(this.program, "uProjection"),
      view: gl.getUniformLocation(this.program, "uView"),
      atlas: gl.getUniformLocation(this.program, "uAtlas"),
      tileSize: gl.getUniformLocation(this.program, "uTileSize"),
      atlasSize: gl.getUniformLocation(this.program, "uAtlasSize"),
      fogColor: gl.getUniformLocation(this.program, "uFogColor"),
      skyColor: gl.getUniformLocation(this.program, "uSkyColor"),
      fogNear: gl.getUniformLocation(this.program, "uFogNear"),
      fogFar: gl.getUniformLocation(this.program, "uFogFar"),
      alphaCutoff: gl.getUniformLocation(this.program, "uAlphaCutoff"),
    };

    this.projection = global.MCMath.mat4();
    this.view = global.MCMath.mat4();
    this.frustum = [];

    this.setupAtlasTexture();
    this.resize();
  }

  Renderer.prototype.setupAtlasTexture = function () {
    const gl = this.gl;
    this.atlasTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // 1x1 pixel neutre jusqu'à ce que l'atlas soit prêt
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([120, 120, 120, 255]));
  };

  Renderer.prototype.setAtlas = function (canvas, cells) {
    const gl = this.gl;
    this.atlasCells = cells;
    this.atlasSize = [canvas.width, canvas.height];
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  };

  Renderer.prototype.resize = function () {
    const canvas = this.canvas;
    const ratio = Math.min(global.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    this.gl.viewport(0, 0, canvas.width, canvas.height);
  };

  /** Texture d'un bloc pour une face donnée (dessus / dessous / côté). */
  function textureForFace(blockId, faceId) {
    const block = global.MCWorld.BLOCKS[blockId];
    if (!block) return "stone";
    if (faceId === 0 && block.top) return block.top;      // face du dessus
    if (faceId === 1 && block.bottom) return block.bottom;  // face du dessous
    return block.texture || "stone";
  }

  Renderer.prototype.uvFor = function (textureName) {
    const cell = this.atlasCells[textureName] || { col: 0, row: 0 };
    // on renvoie l'offset en cellules ; le shader divise par la grille
    return cell;
  };

  /**
   * Construit et met en cache le maillage GPU d'un morceau.
   * Les UV sont converties en coordonnées de cellule d'atlas.
   */
  Renderer.prototype.uploadChunk = function (chunk, mesh, world) {
    const gl = this.gl;
    const existing = this.chunkMeshes.get(chunk.cx + ":" + chunk.cz);
    if (existing) this.disposeMesh(existing);

    if (!mesh || !mesh.vertexCount) {
      this.chunkMeshes.set(chunk.cx + ":" + chunk.cz, null);
      return null;
    }

    // UV locales (0..1 dans la face) + cellule de texture dans l'atlas
    const uv = mesh.uvs;
    const cell = new Float32Array(mesh.vertexCount * 2);
    const mode = new Float32Array(mesh.vertexCount);
    for (let i = 0; i < mesh.vertexCount; i++) {
      const blockId = mesh.blockIds ? mesh.blockIds[i] : 0;
      const faceId = mesh.faceIds ? mesh.faceIds[i] : 0;
      const atlasCell = this.uvFor(textureForFace(blockId, faceId));
      cell[i * 2] = atlasCell.col;
      cell[i * 2 + 1] = atlasCell.row;
      mode[i] = global.MCMesher
        ? global.MCMesher.renderGroup(global.MCWorld.BLOCKS[blockId])
        : 0;
    }

    const buffers = {
      position: gl.createBuffer(),
      normal: gl.createBuffer(),
      uv: gl.createBuffer(),
      cell: gl.createBuffer(),
      mode: gl.createBuffer(),
      shade: gl.createBuffer(),
      index: gl.createBuffer(),
      count: mesh.indices.length,
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.cell);
    gl.bufferData(gl.ARRAY_BUFFER, cell, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.mode);
    gl.bufferData(gl.ARRAY_BUFFER, mode, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.shade);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.shades, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    const record = {
      buffers,
      count: mesh.indices.length,
      groupRanges: mesh.groupRanges || [{ offset: 0, count: mesh.indices.length }],
    };
    this.chunkMeshes.set(chunk.cx + ":" + chunk.cz, record);
    return record;
  };

  Renderer.prototype.disposeMesh = function (record) {
    if (!record) return;
    const gl = this.gl;
    ["position", "normal", "uv", "cell", "mode", "shade", "index"].forEach((key) => {
      if (record.buffers[key]) gl.deleteBuffer(record.buffers[key]);
    });
  };

  Renderer.prototype.removeChunk = function (cx, cz) {
    const key = cx + ":" + cz;
    const record = this.chunkMeshes.get(key);
    if (record) this.disposeMesh(record);
    this.chunkMeshes.delete(key);
  };

  Renderer.prototype.setCamera = function (eye, yaw, pitch) {
    const dirX = Math.sin(yaw) * Math.cos(pitch);
    const dirY = Math.sin(pitch);
    const dirZ = Math.cos(yaw) * Math.cos(pitch);
    const target = [eye[0] + dirX, eye[1] + dirY, eye[2] + dirZ];
    global.MCMath.lookAt(this.view, eye, target, [0, 1, 0]);
    global.MCMath.perspective(
      this.projection, this.fov,
      this.canvas.width / Math.max(1, this.canvas.height),
      this.near, this.far,
    );
    global.MCMath.extractFrustum(this.frustum, this.projection);
    // matrice view-projection pour le frustum (projection * view)
    const viewProjection = global.MCMath.mat4();
    global.MCMath.multiply(viewProjection, this.projection, this.view);
    global.MCMath.extractFrustum(this.frustum, viewProjection);
  };

  Renderer.prototype.skyColor = function () {
    // cycle simple : nuit bleu sombre, jour bleu clair
    const t = Math.max(0, Math.min(1, Math.sin(this.dayTime * Math.PI * 2) * 0.5 + 0.5));
    return [
      0.08 + 0.52 * t,
      0.12 + 0.62 * t,
      0.22 + 0.68 * t,
    ];
  };

  Renderer.prototype.render = function (world, player) {
    const gl = this.gl;
    this.resize();
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);

    const sky = this.skyColor();
    gl.clearColor(sky[0], sky[1], sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.locations.projection, false, this.projection);
    gl.uniformMatrix4fv(this.locations.view, false, this.view);
    const atlas = this.atlasSize || [ATLAS_COLS * TILE, ATLAS_ROWS * TILE];
    gl.uniform2f(this.locations.atlasSize, atlas[0], atlas[1]);
    gl.uniform1f(this.locations.tileSize, TILE);
    gl.uniform1f(this.locations.fogNear, this.fogNear);
    gl.uniform1f(this.locations.fogFar, this.fogFar);
    gl.uniform3f(this.locations.fogColor, sky[0], sky[1], sky[2]);
    gl.uniform3f(this.locations.skyColor, sky[0], sky[1], sky[2]);
    gl.uniform1f(this.locations.alphaCutoff, 0.5);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.uniform1i(this.locations.atlas, 0);

    let drawCalls = 0;
    let triangles = 0;

    for (const [key, record] of this.chunkMeshes) {
      if (!record || !record.count) continue;
      const cx = Number(key.split(":")[0]), cz = Number(key.split(":")[1]);
      const minX = cx * CHUNK_X, minZ = cz * CHUNK_Z;
      if (!global.MCMath.aabbInFrustum(this.frustum, minX, 0, minZ, minX + CHUNK_X, CHUNK_Y, minZ + CHUNK_Z)) continue;

      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.position);
      gl.enableVertexAttribArray(this.locations.position);
      gl.vertexAttribPointer(this.locations.position, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.normal);
      gl.enableVertexAttribArray(this.locations.normal);
      gl.vertexAttribPointer(this.locations.normal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.uv);
      gl.enableVertexAttribArray(this.locations.uv);
      gl.vertexAttribPointer(this.locations.uv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.cell);
      gl.enableVertexAttribArray(this.locations.cell);
      gl.vertexAttribPointer(this.locations.cell, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.mode);
      gl.enableVertexAttribArray(this.locations.mode);
      gl.vertexAttribPointer(this.locations.mode, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.shade);
      gl.enableVertexAttribArray(this.locations.shade);
      gl.vertexAttribPointer(this.locations.shade, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, record.buffers.index);

      // passe 1 : opaque · passe 2 : cutout · passe 3 : translucide
      const ranges = record.groupRanges;
      for (let group = 0; group < 3; group++) {
        const range = ranges[group];
        if (!range || !range.count) continue;
        if (group === 2) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
        }
        gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_SHORT,
          range.offset * 2);
        if (group === 2) {
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
        drawCalls++;
        triangles += range.count / 3;
      }
    }

    this.stats.chunks = drawCalls;
    this.stats.triangles = triangles;
    this.stats.drawCalls = drawCalls;
  };

  global.MCRenderer = {
    Renderer, buildAtlas, VERTEX_SHADER, FRAGMENT_SHADER, textureForFace,
    ATLAS_COLS, ATLAS_ROWS, TILE,
  };
})(typeof window !== "undefined" ? window : globalThis);
