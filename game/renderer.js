/* ============================================================
   MATCHLY — Rendu WebGL du monde voxel
   ------------------------------------------------------------
   Passe complète, pensée pour les téléphones Android :

     1. passe d'ombre  — profondeur depuis le soleil (carte d'ombres)
     2. passe de ciel  — dégradé, soleil, lune, étoiles, nuages
     3. passe de monde — blocs, eau animée, brouillard atmosphérique
     4. passe de fissure — animation de destruction du bloc visé
     5. passe de contour — cadre noir autour du bloc visé
     6. passe de particules — débris projetés

   Les niveaux de qualité règlent la carte d'ombres, le filtrage,
   la distance d'affichage et la résolution interne.
   ============================================================ */
(function (global) {
  "use strict";

  const CHUNK_X = 16, CHUNK_Z = 16, CHUNK_Y = 64;
  const ATLAS_COLS = 8;
  const ATLAS_ROWS = 8;         // 64 cellules : place pour toutes les textures
  const TILE = 32;              // résolution d'une texture dans l'atlas
  // Bordure répliquée autour de chaque cellule : sans elle, les niveaux
  // de détail font déborder la texture voisine dans la cellule.
  const ATLAS_PAD = 16;
  const ATLAS_STRIDE = TILE + ATLAS_PAD * 2;   // 64 : puissance de deux
  const CRACK_STAGES = 10;

  /* ---------------- niveaux de qualité ---------------- */

  const QUALITY_PRESETS = {
    low: {
      name: "Bas",
      shadows: false, shadowSize: 512, pcf: 1,
      renderDistance: 3, pixelRatio: 1, clouds: false, particles: 0.35,
    },
    medium: {
      name: "Moyen",
      shadows: true, shadowSize: 512, pcf: 1,
      renderDistance: 4, pixelRatio: 1.25, clouds: true, particles: 0.75,
    },
    high: {
      name: "Élevé",
      shadows: true, shadowSize: 1024, pcf: 4,
      renderDistance: 6, pixelRatio: 1.25, clouds: true, particles: 1,
    },
  };

  /* ---------------- shaders ---------------- */

  /* Fragments communs : le dégradé du ciel est utilisé par la passe de
     ciel ET par le brouillard du monde, pour que la terrain se fonde
     exactement dans l'horizon. */
  const SKY_CHUNK = `
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunGlow;

vec3 skyGradient(vec3 dir) {
  float up = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(uSkyHorizon, uSkyZenith, pow(up, 0.42));
  // bande lumineuse juste au-dessus de l'horizon
  float band = pow(1.0 - clamp(abs(dir.y) * 2.4, 0.0, 1.0), 3.0);
  col = mix(col, uSkyHorizon * 1.08, band * 0.45);
  // halo autour du soleil
  float sd = max(dot(dir, uSunDir), 0.0);
  col += uSunGlow * pow(sd, 6.0);
  return col;
}`;

  const WORLD_VERTEX_SHADER = `
precision highp float;
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv;      // coordonnée locale dans la face (0..1)
attribute vec2 aCell;    // cellule de la texture dans l'atlas (colonne, ligne)
attribute float aShade;
attribute float aMode;   // 0 opaque · 1 cutout · 2 translucide · 3 eau
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uLightMatrix;
uniform float uTileSize;
uniform float uAtlasStride;
uniform float uAtlasPad;
uniform vec2 uAtlasSize;
varying vec2 vUv;
varying vec2 vLocalUv;
varying vec2 vCell;
varying float vShade;
varying float vMode;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vShadow;
varying float vDepth;

void main() {
  vec4 world = vec4(aPosition, 1.0);
  vec4 viewPos = uView * world;
  gl_Position = uProjection * viewPos;

  vNormal = aNormal;
  vShade = aShade;
  vMode = aMode;
  vWorld = world.xyz;
  vDepth = length(viewPos.xyz);
  vLocalUv = aUv;
  vCell = aCell;

  vec2 texel = aCell * uAtlasStride + uAtlasPad + aUv * uTileSize;
  vUv = texel / uAtlasSize;

  vShadow = uLightMatrix * world;
}`;

  const WORLD_FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uAtlas;
uniform sampler2D uShadowMap;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform float uExposure;
uniform vec3 uCamera;
uniform vec2 uFogRange;
uniform float uTime;
uniform float uAlphaCutoff;
uniform float uShadowEnabled;
uniform float uShadowTexel;
uniform float uShadowStrength;
uniform float uTileSize;
uniform float uAtlasStride;
uniform float uAtlasPad;
uniform vec2 uAtlasSize;

varying vec2 vUv;
varying vec2 vLocalUv;
varying vec2 vCell;
varying float vShade;
varying float vMode;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vShadow;
varying float vDepth;

${SKY_CHUNK}

// Facteur d'ombre : 1 = éclairé, 0 = dans l'ombre du soleil.
float sunShadow(vec3 normal) {
  if (uShadowEnabled < 0.5) return 1.0;
  vec3 p = vShadow.xyz / vShadow.w;
  p = p * 0.5 + 0.5;
  if (p.x < 0.002 || p.x > 0.998 || p.y < 0.002 || p.y > 0.998 || p.z > 1.0) return 1.0;
  float ndl = max(dot(normal, uSunDir), 0.0);
  float bias = max(0.0045 * (1.0 - ndl), 0.0012);
  float lit = 0.0;
  LIT_COUNT
  return mix(1.0, lit / float(LIT_TOTAL), uShadowStrength);
}

void main() {
  vec4 texel;
  if (vMode > 2.5) {
    // eau : la texture défile doucement dans sa cellule
    vec2 flow = vec2(sin(uTime * 0.6 + vWorld.z * 0.35) * 0.05, uTime * 0.035);
    vec2 local = fract(vLocalUv + flow);
    vec2 texelPos = vCell * uAtlasStride + uAtlasPad + local * uTileSize;
    texel = texture2D(uAtlas, texelPos / uAtlasSize);
  } else {
    texel = texture2D(uAtlas, vUv);
  }

  if (vMode < 1.5 && texel.a < uAlphaCutoff) discard;

  vec3 normal = normalize(vNormal);
  float shadow = sunShadow(normal);
  float ndl = max(dot(normal, uSunDir), 0.0);

  // lumière : ambiante hémisphérique + soleil direct
  float hemi = 0.55 + 0.45 * normal.y;
  vec3 light = uAmbient * hemi + uSunColor * ndl * shadow;

  vec3 color = texel.rgb * vShade * light;

  // le ciel se reflète sur les faces tournées vers le haut
  color += uSkyHorizon * max(normal.y, 0.0) * 0.10;

  float alpha = 1.0;

  if (vMode > 2.5) {
    // eau : reflet du ciel, Fresnel et reflet spéculaire du soleil
    vec3 viewDir = normalize(vWorld - uCamera);
    float fresnel = pow(1.0 - clamp(dot(-viewDir, normal), 0.0, 1.0), 3.0);
    vec3 reflected = skyGradient(reflect(viewDir, normal));
    color = mix(color, reflected * 0.9, 0.28 + 0.45 * fresnel);
    vec3 halfVec = normalize(uSunDir - viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 48.0) * shadow;
    color += uSunColor * spec * 1.4;
    alpha = 0.80;
  } else if (vMode > 1.5) {
    alpha = texel.a * 0.75;
  }

  // brouillard atmosphérique : la couleur vient du ciel dans la
  // direction du regard, le relief se fond dans l'horizon.
  float fog = smoothstep(uFogRange.x, uFogRange.y, vDepth);
  vec3 fogColor = skyGradient(normalize(vWorld - uCamera));
  color = mix(color, fogColor, fog);

  // réglage de luminosité par le joueur
  color *= uExposure;

  gl_FragColor = vec4(color, alpha);
}`;

  const SKY_VERTEX_SHADER = `
precision highp float;
attribute vec2 aPosition;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uTanHalfFov;
uniform float uAspect;
varying vec3 vDir;

void main() {
  vDir = uForward + uRight * (aPosition.x * uTanHalfFov * uAspect) + uUp * (aPosition.y * uTanHalfFov);
  gl_Position = vec4(aPosition, 1.0, 1.0);
}`;

  const SKY_FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uCloudTex;
uniform sampler2D uStarTex;
uniform float uTime;
uniform float uNight;
uniform float uSunset;
uniform float uClouds;
varying vec3 vDir;

${SKY_CHUNK}

void main() {
  vec3 dir = normalize(vDir);
  vec3 color = skyGradient(dir);

  // étoiles
  if (uNight > 0.01 && dir.y > -0.05) {
    vec2 uv = vec2(atan(dir.z, dir.x) / 6.2831853 + 0.5, acos(clamp(dir.y, -1.0, 1.0)) / 3.14159265);
    float stars = texture2D(uStarTex, uv * vec2(2.0, 1.0)).a;
    color += vec3(stars) * uNight * clamp(dir.y * 4.0 + 0.25, 0.0, 1.0) * 0.9;
  }

  // soleil : disque net, carré à la Minecraft
  float sunAngle = acos(clamp(dot(dir, uSunDir), -1.0, 1.0));
  if (sunAngle < 0.11) {
    float disc = smoothstep(0.062, 0.048, sunAngle);
    vec3 sunColor = mix(vec3(1.0, 0.80, 0.48), vec3(1.0, 0.99, 0.92), clamp(uSunDir.y * 1.8, 0.0, 1.0));
    color = mix(color, sunColor * 1.35, disc);
  }

  // lune : bloc clair avec une phase
  float moonAngle = acos(clamp(dot(dir, -uSunDir), -1.0, 1.0));
  if (moonAngle < 0.16 && uNight > 0.05) {
    vec3 up = abs(uSunDir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 mx = normalize(cross(up, -uSunDir));
    vec3 my = cross(-uSunDir, mx);
    vec2 p = vec2(dot(dir, mx), dot(dir, my)) / 0.075;
    if (max(abs(p.x), abs(p.y)) < 1.0) {
      // phase : un disque qui découpe le bloc selon l'heure
      float phase = fract(uTime * 0.05);
      vec2 c = p - vec2(phase * 2.0 - 1.0, 0.0);
      float cut = step(length(c), 1.0);
      float body = step(max(abs(p.x), abs(p.y)), 0.92);
      color = mix(color, vec3(0.95, 0.96, 0.90), body * cut * uNight);
    }
  }

  // nuages : deux couches qui dérivent à des vitesses différentes
  if (uClouds > 0.5 && dir.y > 0.015) {
    vec2 base = dir.xz / max(dir.y, 0.05);
    float c1 = texture2D(uCloudTex, base * 0.013 + vec2(uTime * 0.0035, uTime * 0.0016)).a;
    float c2 = texture2D(uCloudTex, base * 0.008 + vec2(-uTime * 0.0021, uTime * 0.0009)).a;
    float clouds = clamp(c1 * 0.85 + c2 * 0.6 - 0.22, 0.0, 1.0);
    vec3 cloudColor = mix(vec3(0.55, 0.60, 0.70), vec3(1.0, 0.99, 0.97), clamp(uSunDir.y * 1.8 + 0.25, 0.0, 1.0));
    cloudColor = mix(cloudColor, vec3(1.0, 0.78, 0.55), uSunset * 0.7);
    color = mix(color, cloudColor, clouds * 0.88 * smoothstep(0.015, 0.22, dir.y));
  }

  gl_FragColor = vec4(color, 1.0);
}`;

  const DEPTH_VERTEX_SHADER = `
precision highp float;
attribute vec3 aPosition;
uniform mat4 uLightMatrix;
void main() {
  gl_Position = uLightMatrix * vec4(aPosition, 1.0);
}`;

  const DEPTH_FRAGMENT_SHADER = `
precision mediump float;
void main() { }`;

  const CRACK_VERTEX_SHADER = `
precision highp float;
attribute vec3 aPosition;
attribute vec2 aUv;
uniform mat4 uProjection;
uniform mat4 uView;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uProjection * uView * vec4(aPosition, 1.0);
}`;

  const CRACK_FRAGMENT_SHADER = `
precision mediump float;
uniform sampler2D uCrackTex;
uniform float uStrength;
uniform float uCrackOffset;
uniform float uCrackScale;
varying vec2 vUv;
void main() {
  vec2 uv = vec2(vUv.x * uCrackScale + uCrackOffset, vUv.y);
  vec4 texel = texture2D(uCrackTex, uv);
  float a = texel.a * uStrength;
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.02, 0.02, 0.03, a);
}`;

  const SPRITE_VERTEX_SHADER = `
precision highp float;
attribute vec3 aPosition;
attribute vec3 aColor;
attribute vec2 aUv;
uniform mat4 uProjection;
uniform mat4 uView;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  vColor = aColor;
  vUv = aUv;
  gl_Position = uProjection * uView * vec4(aPosition, 1.0);
}`;

  const SPRITE_FRAGMENT_SHADER = `
precision mediump float;
varying vec3 vColor;
varying vec2 vUv;
void main() {
  // aUv = (0.5, 0.5) donne un carré plein : c'est le mode « contour »
  float d = length(vUv - vec2(0.5));
  float alpha = smoothstep(0.5, 0.30, d);
  gl_FragColor = vec4(vColor, alpha);
}`;

  /* ---------------- utilitaires WebGL ---------------- */

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || "journal du pilote vide";
      const stage = type === gl.VERTEX_SHADER ? "vertex" : "fragment";
      gl.deleteShader(shader);
      const error = new Error(`Compilation du shader ${stage} impossible : ${log}`);
      error.code = "SHADER_COMPILATION_FAILED";
      error.shaderType = stage;
      error.shaderLog = log;
      error.webgl = gl;
      throw error;
    }
    return shader;
  }

  function createProgram(gl, vertexSource, fragmentSource) {
    const program = gl.createProgram();
    gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) || "journal du pilote vide";
      gl.deleteProgram(program);
      const error = new Error("Édition de liens du programme impossible : " + log);
      error.code = "PROGRAM_LINK_FAILED";
      error.programLog = log;
      error.webgl = gl;
      throw error;
    }
    return program;
  }

  /** Matrice de vue « soleil » : rotation seule, l'axe Z pointe vers le soleil. */
  function sunViewMatrix(out, sunDir) {
    const zx = sunDir[0], zy = sunDir[1], zz = sunDir[2];
    let ux = 0, uy = 1, uz = 0;
    if (Math.abs(zy) > 0.98) { ux = 1; uy = 0; uz = 0; }
    let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
    const len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = xy; out[2] = xz; out[3] = 0;
    out[4] = yx; out[5] = yy; out[6] = yz; out[7] = 0;
    out[8] = zx; out[9] = zy; out[10] = zz; out[11] = 0;
    out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
    return out;
  }

  /* ---------------- atlas ---------------- */

  /**
   * Construit l'atlas de textures à partir des data-URI SVG de blocks.js.
   * Chaque texture reçoit une cellule ; les UV sont recalculées côté mesheur.
   */
  function buildAtlas(canvas, textures) {
    const ctx = canvas.getContext("2d");
    const names = Object.keys(textures);
    let rows = Math.max(ATLAS_ROWS, Math.ceil(names.length / ATLAS_COLS));
    // l'atlas doit rester en puissance de deux pour autoriser les
    // niveaux de détail (WebGL 1 les refuse sur une texture NPOT)
    let power = 1;
    while (power < rows) power *= 2;
    rows = power;
    canvas.width = ATLAS_COLS * ATLAS_STRIDE;
    canvas.height = rows * ATLAS_STRIDE;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const cells = {};
    const grid = { cols: ATLAS_COLS, rows };

    return new Promise((resolve) => {
      let pending = names.length;
      if (!pending) { resolve(cells); return; }
      const done = () => { if (--pending === 0) resolve(cells); };

      const fallback = (name) => {
        const index = names.indexOf(name);
        const col = index % ATLAS_COLS, row = Math.floor(index / ATLAS_COLS);
        ctx.fillStyle = "#888888";
        ctx.fillRect(col * ATLAS_STRIDE + ATLAS_PAD, row * ATLAS_STRIDE + ATLAS_PAD, TILE, TILE);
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
          const ox = col * ATLAS_STRIDE, oy = row * ATLAS_STRIDE;
          ctx.imageSmoothingEnabled = false;
          // contenu
          ctx.drawImage(image, ox + ATLAS_PAD, oy + ATLAS_PAD, TILE, TILE);
          // bordure répliquée : les niveaux de détail ne doivent pas
          // faire entrer la texture voisine dans la cellule
          ctx.drawImage(image, 0, 0, TILE, 1, ox, oy, TILE, ATLAS_PAD);
          ctx.drawImage(image, 0, TILE - 1, TILE, 1, ox, oy + ATLAS_PAD + TILE, TILE, ATLAS_PAD);
          ctx.drawImage(image, 0, 0, 1, TILE, ox, oy + ATLAS_PAD, ATLAS_PAD, TILE);
          ctx.drawImage(image, TILE - 1, 0, 1, TILE, ox + ATLAS_PAD + TILE, oy + ATLAS_PAD, ATLAS_PAD, TILE);
          ctx.drawImage(image, 0, 0, 1, 1, ox, oy, ATLAS_PAD, ATLAS_PAD);
          ctx.drawImage(image, TILE - 1, 0, 1, 1, ox + ATLAS_PAD + TILE, oy, ATLAS_PAD, ATLAS_PAD);
          ctx.drawImage(image, 0, TILE - 1, 1, 1, ox, oy + ATLAS_PAD + TILE, ATLAS_PAD, ATLAS_PAD);
          ctx.drawImage(image, TILE - 1, TILE - 1, 1, 1, ox + ATLAS_PAD + TILE, oy + ATLAS_PAD + TILE, ATLAS_PAD, ATLAS_PAD);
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

  /** Texture dédiée aux fissures (10 étapes) : évite tout mélange dans l'atlas. */
  function buildCrackTexture(textures) {
    const canvas = document.createElement("canvas");
    canvas.width = CRACK_STAGES * TILE;
    canvas.height = TILE;
    const ctx = canvas.getContext("2d");
    const load = (name, index) => new Promise((resolve) => {
      if (typeof Image === "undefined" || !textures[name]) { resolve(); return; }
      const image = new Image();
      image.onload = () => {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, index * TILE, 0, TILE, TILE);
        resolve();
      };
      image.onerror = () => resolve();
      image.src = textures[name];
    });
    const jobs = [];
    for (let i = 0; i < CRACK_STAGES; i++) jobs.push(load("destroy_" + i, i));
    return Promise.all(jobs).then(() => canvas);
  }

  /** Une taille est-elle une puissance de deux ? */
  function isPowerOfTwo(value) {
    return value > 0 && (value & (value - 1)) === 0;
  }

  /** Couleur moyenne d'une cellule de l'atlas (utilisée par les particules). */
  function averageColors(canvas, cells) {
    const colors = {};
    let data = null;
    try {
      const ctx = canvas.getContext("2d");
      data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    } catch (error) {
      return colors;
    }
    for (const name in cells) {
      const cell = cells[name];
      const x0 = cell.col * ATLAS_STRIDE + ATLAS_PAD;
      const y0 = cell.row * ATLAS_STRIDE + ATLAS_PAD;
      let r = 0, g = 0, b = 0, count = 0;
      for (let y = 0; y < TILE; y += 2) {
        for (let x = 0; x < TILE; x += 2) {
          const i = ((y0 + y) * canvas.width + (x0 + x)) * 4;
          if (data[i + 3] < 32) continue;
          r += data[i]; g += data[i + 1]; b += data[i + 2];
          count++;
        }
      }
      if (count === 0) { colors[name] = [0.6, 0.6, 0.6]; continue; }
      colors[name] = [r / count / 255, g / count / 255, b / count / 255];
    }
    return colors;
  }

  /** Texture d'un bloc pour une face donnée (dessus / dessous / côté). */
  function textureForFace(blockId, faceId) {
    const block = global.MCWorld.BLOCKS[blockId];
    if (!block) return "stone";
    if (faceId === 0 && block.top) return block.top;      // face du dessus
    if (faceId === 1 && block.bottom) return block.bottom;  // face du dessous
    return block.texture || "stone";
  }

  /* ---------------- renderer ---------------- */

  function Renderer(canvas, options) {
    const opts = options || {};
    this.canvas = canvas;
    this.atlasCells = {};
    this.textureColors = {};
    this.chunkMeshes = new Map();
    this.quality = opts.quality || "high";
    const preset = QUALITY_PRESETS[this.quality] || QUALITY_PRESETS.high;
    this.preset = preset;

    this.fov = (opts.fov || 72) * Math.PI / 180;
    this.near = 0.08;
    this.renderDistance = opts.renderDistance || preset.renderDistance;
    this.resolutionScale = 1;
    this.far = this.renderDistance * CHUNK_X * 1.75;
    this.fogNear = this.far * 0.42;
    this.fogFar = this.far * 0.92;
    this.dayTime = 0.3;
    this.time = 0;
    this.exposure = 1;      // luminosité réglée par le joueur
    this.stats = { chunks: 0, triangles: 0, drawCalls: 0, particles: 0 };
    this.shadowsAvailable = false;
    this.sky = null;

    // Les shaders sont en GLSL ES 1.00 : on demande donc WebGL 1,
    // avec l'ancien nom comme dernier recours. Demander WebGL 2 ici
    // ferait échouer la compilation des shaders sans #version 300 es.
    const attributes = { antialias: false, alpha: false, depth: true };
    const gl = canvas.getContext("webgl", attributes)
      || canvas.getContext("experimental-webgl", attributes);
    if (!gl) {
      const error = new Error(
        "Aucun contexte WebGL n'a pu être créé sur ce navigateur. "
        + "L'accélération matérielle est peut-être désactivée."
      );
      error.code = "WEBGL_UNAVAILABLE";
      throw error;
    }
    this.gl = gl;

    this.depthTexture = gl.getExtension("WEBGL_depth_texture");
    this.floatLinear = gl.getExtension("OES_texture_float_linear");

    this.projection = global.MCMath.mat4();
    this.view = global.MCMath.mat4();
    this.lightMatrix = global.MCMath.mat4();
    this.sunView = global.MCMath.mat4();
    this.frustum = [];

    this.buildPrograms();
    this.setupAtlasTexture();
    this.setupSpriteBuffer();
    this.setupSky();
    this.setupShadowMap();
    this.resize();
  }

  /* Source du fragment monde. `taps` = 1 ou 4 prises d'ombre ; `null`
     produit une variante SANS ombres (sunShadow vaut toujours 1), utilisée
     si le pilote refuse la variante avec ombres. */
  function worldFragmentSource(taps) {
    let fragment = WORLD_FRAGMENT_SHADER;
    if (taps === null) {
      fragment = fragment.replace("LIT_COUNT", `
  lit = 1.0;`);
      return fragment.replace("LIT_TOTAL", "1");
    }
    if (taps === 4) {
      fragment = fragment.replace("LIT_COUNT", `
  float shadowTexel = uShadowTexel;
  lit += 1.0 - step(p.z - bias, texture2D(uShadowMap, p.xy + vec2(-shadowTexel, -shadowTexel)).r);
  lit += 1.0 - step(p.z - bias, texture2D(uShadowMap, p.xy + vec2( shadowTexel, -shadowTexel)).r);
  lit += 1.0 - step(p.z - bias, texture2D(uShadowMap, p.xy + vec2(-shadowTexel,  shadowTexel)).r);
  lit += 1.0 - step(p.z - bias, texture2D(uShadowMap, p.xy + vec2( shadowTexel,  shadowTexel)).r);`);
    } else {
      fragment = fragment.replace("LIT_COUNT", `
  lit += 1.0 - step(p.z - bias, texture2D(uShadowMap, p.xy).r);`);
    }
    // le nombre de prises d'échantillon doit correspondre au code inséré
    return fragment.replace("LIT_TOTAL", String(taps));
  }

  Renderer.prototype.buildPrograms = function () {
    const gl = this.gl;
    const taps = this.preset.pcf >= 4 ? 4 : 1;
    this.shadowCodeFailed = false;
    try {
      this.program = createProgram(gl, WORLD_VERTEX_SHADER, worldFragmentSource(taps));
    } catch (error) {
      // Le pilote refuse le code d'ombre : on démarre quand même le monde,
      // sans ombres, plutôt que d'afficher un écran d'erreur.
      if (!error || error.code !== "SHADER_COMPILATION_FAILED" || error.shaderType !== "fragment") throw error;
      console.warn("[MATCHLY] Ombres désactivées, shader refusé :", error.shaderLog);
      this.shadowCodeFailed = true;
      this.program = createProgram(gl, WORLD_VERTEX_SHADER, worldFragmentSource(null));
    }
    this.locations = {
      position: gl.getAttribLocation(this.program, "aPosition"),
      normal: gl.getAttribLocation(this.program, "aNormal"),
      cell: gl.getAttribLocation(this.program, "aCell"),
      mode: gl.getAttribLocation(this.program, "aMode"),
      uv: gl.getAttribLocation(this.program, "aUv"),
      shade: gl.getAttribLocation(this.program, "aShade"),
      projection: gl.getUniformLocation(this.program, "uProjection"),
      view: gl.getUniformLocation(this.program, "uView"),
      lightMatrix: gl.getUniformLocation(this.program, "uLightMatrix"),
      atlas: gl.getUniformLocation(this.program, "uAtlas"),
      tileSize: gl.getUniformLocation(this.program, "uTileSize"),
      atlasStride: gl.getUniformLocation(this.program, "uAtlasStride"),
      atlasPad: gl.getUniformLocation(this.program, "uAtlasPad"),
      atlasSize: gl.getUniformLocation(this.program, "uAtlasSize"),
      alphaCutoff: gl.getUniformLocation(this.program, "uAlphaCutoff"),
      sunDir: gl.getUniformLocation(this.program, "uSunDir"),
      sunColor: gl.getUniformLocation(this.program, "uSunColor"),
      ambient: gl.getUniformLocation(this.program, "uAmbient"),
      exposure: gl.getUniformLocation(this.program, "uExposure"),
      camera: gl.getUniformLocation(this.program, "uCamera"),
      fogRange: gl.getUniformLocation(this.program, "uFogRange"),
      time: gl.getUniformLocation(this.program, "uTime"),
      shadowEnabled: gl.getUniformLocation(this.program, "uShadowEnabled"),
      shadowTexel: gl.getUniformLocation(this.program, "uShadowTexel"),
      shadowStrength: gl.getUniformLocation(this.program, "uShadowStrength"),
      shadowMap: gl.getUniformLocation(this.program, "uShadowMap"),
      skyZenith: gl.getUniformLocation(this.program, "uSkyZenith"),
      skyHorizon: gl.getUniformLocation(this.program, "uSkyHorizon"),
      sunGlow: gl.getUniformLocation(this.program, "uSunGlow"),
    };

    this.skyProgram = createProgram(gl, SKY_VERTEX_SHADER, SKY_FRAGMENT_SHADER);
    this.skyLocations = {
      position: gl.getAttribLocation(this.skyProgram, "aPosition"),
      forward: gl.getUniformLocation(this.skyProgram, "uForward"),
      right: gl.getUniformLocation(this.skyProgram, "uRight"),
      up: gl.getUniformLocation(this.skyProgram, "uUp"),
      tanHalfFov: gl.getUniformLocation(this.skyProgram, "uTanHalfFov"),
      aspect: gl.getUniformLocation(this.skyProgram, "uAspect"),
      cloudTex: gl.getUniformLocation(this.skyProgram, "uCloudTex"),
      starTex: gl.getUniformLocation(this.skyProgram, "uStarTex"),
      time: gl.getUniformLocation(this.skyProgram, "uTime"),
      night: gl.getUniformLocation(this.skyProgram, "uNight"),
      sunset: gl.getUniformLocation(this.skyProgram, "uSunset"),
      clouds: gl.getUniformLocation(this.skyProgram, "uClouds"),
      skyZenith: gl.getUniformLocation(this.skyProgram, "uSkyZenith"),
      skyHorizon: gl.getUniformLocation(this.skyProgram, "uSkyHorizon"),
      sunDir: gl.getUniformLocation(this.skyProgram, "uSunDir"),
      sunGlow: gl.getUniformLocation(this.skyProgram, "uSunGlow"),
    };

    this.depthProgram = createProgram(gl, DEPTH_VERTEX_SHADER, DEPTH_FRAGMENT_SHADER);
    this.depthLocations = {
      position: gl.getAttribLocation(this.depthProgram, "aPosition"),
      lightMatrix: gl.getUniformLocation(this.depthProgram, "uLightMatrix"),
    };

    this.crackProgram = createProgram(gl, CRACK_VERTEX_SHADER, CRACK_FRAGMENT_SHADER);
    this.crackLocations = {
      position: gl.getAttribLocation(this.crackProgram, "aPosition"),
      uv: gl.getAttribLocation(this.crackProgram, "aUv"),
      projection: gl.getUniformLocation(this.crackProgram, "uProjection"),
      view: gl.getUniformLocation(this.crackProgram, "uView"),
      crackTex: gl.getUniformLocation(this.crackProgram, "uCrackTex"),
      strength: gl.getUniformLocation(this.crackProgram, "uStrength"),
      crackOffset: gl.getUniformLocation(this.crackProgram, "uCrackOffset"),
      crackScale: gl.getUniformLocation(this.crackProgram, "uCrackScale"),
    };

    this.spriteProgram = createProgram(gl, SPRITE_VERTEX_SHADER, SPRITE_FRAGMENT_SHADER);
    this.spriteLocations = {
      position: gl.getAttribLocation(this.spriteProgram, "aPosition"),
      color: gl.getAttribLocation(this.spriteProgram, "aColor"),
      uv: gl.getAttribLocation(this.spriteProgram, "aUv"),
      projection: gl.getUniformLocation(this.spriteProgram, "uProjection"),
      view: gl.getUniformLocation(this.spriteProgram, "uView"),
    };
  };

  Renderer.prototype.setupAtlasTexture = function () {
    const gl = this.gl;
    this.atlasTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([120, 120, 120, 255]));
  };

  Renderer.prototype.setupSpriteBuffer = function () {
    const gl = this.gl;
    this.spriteBuffer = gl.createBuffer();
    this.spriteCapacity = 4096;
    this.spriteData = new Float32Array(this.spriteCapacity * 8);
    this.spriteCount = 0;
  };

  Renderer.prototype.setupSky = function () {
    const gl = this.gl;
    // quad plein écran pour le ciel
    this.skyQuad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1,
    ]), gl.STATIC_DRAW);

    // texture des nuages
    this.cloudTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 0]));

    // texture des étoiles
    this.starTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.starTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 0]));

    // texture des fissures
    this.crackTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.crackTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 0]));
  };

  Renderer.prototype.setupShadowMap = function () {
    const gl = this.gl;
    this.shadowSize = this.preset.shadowSize;
    this.shadowHalf = 44;         // demi-étendue de la zone d'ombre (en blocs)
    this.shadowDistance = 170;

    this.shadowTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.depthTexture) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, this.shadowSize, this.shadowSize, 0,
        gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
    } else {
      // sans texture de profondeur on utilisera une carte RGBA
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.shadowSize, this.shadowSize, 0,
        gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    this.shadowFramebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTexture, 0);
    if (!this.depthTexture) {
      // WebGL 1 exige une attachment couleur : on en ajoute une factice
      this.shadowColor = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.shadowColor);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.shadowSize, this.shadowSize, 0,
        gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shadowColor, 0);
    }
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    this.shadowsAvailable = status === gl.FRAMEBUFFER_COMPLETE && !!this.depthTexture;
    if (this.shadowCodeFailed) this.shadowsAvailable = false;
    if (!this.shadowsAvailable) {
      this.preset = Object.assign({}, this.preset, { shadows: false });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  Renderer.prototype.setAtlas = function (canvas, cells) {
    const gl = this.gl;
    this.atlasCells = cells;
    this.atlasSize = [canvas.width, canvas.height];
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    // Agrandissement net (style pixel-art), réduction lissée par les
    // niveaux de détail : sans eux, le lointain scintille violemment.
    const powerOfTwo = isPowerOfTwo(canvas.width) && isPowerOfTwo(canvas.height);
    if (powerOfTwo && gl.generateMipmap) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textureColors = averageColors(canvas, cells);
  };

  Renderer.prototype.setCrackTexture = function (canvas) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.crackTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  };

  Renderer.prototype.setCloudTexture = function (canvas) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  };

  Renderer.prototype.setStarTexture = function (canvas) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.starTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };

  Renderer.prototype.resize = function () {
    const canvas = this.canvas;
    const ratio = Math.min(global.devicePixelRatio || 1, this.preset.pixelRatio) * this.resolutionScale;
    const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    this.gl.viewport(0, 0, canvas.width, canvas.height);
  };

  /** Change le niveau de qualité (recompile les shaders si besoin). */
  Renderer.prototype.setQuality = function (name) {
    const preset = QUALITY_PRESETS[name];
    if (!preset) return;
    const pcfChanged = preset.pcf !== this.preset.pcf;
    this.quality = name;
    this.preset = preset;
    if (!this.shadowsAvailable) this.preset = Object.assign({}, preset, { shadows: false });
    if (pcfChanged) {
      const gl = this.gl;
      gl.deleteProgram(this.program);
      this.buildPrograms();
    }
    if (preset.renderDistance) this.setRenderDistance(preset.renderDistance);
  };

  Renderer.prototype.setRenderDistance = function (distance) {
    this.renderDistance = Math.max(2, Math.min(12, distance | 0));
    this.far = this.renderDistance * CHUNK_X * 1.75;
    this.fogNear = this.far * 0.42;
    this.fogFar = this.far * 0.92;
  };

  Renderer.prototype.setResolutionScale = function (scale) {
    this.resolutionScale = Math.max(0.4, Math.min(1, scale));
  };

  Renderer.prototype.uvFor = function (textureName) {
    return this.atlasCells[textureName] || { col: 0, row: 0 };
  };

  /** Couleur moyenne de la texture d'un bloc (pour les particules). */
  Renderer.prototype.colorForBlock = function (blockId, faceId) {
    const name = textureForFace(blockId, faceId == null ? 0 : faceId);
    return this.textureColors[name] || [0.6, 0.6, 0.6];
  };

  /**
   * Construit et met en cache le maillage GPU d'un morceau.
   */
  Renderer.prototype.uploadChunk = function (chunk, mesh) {
    const gl = this.gl;
    const key = chunk.cx + ":" + chunk.cz;
    const existing = this.chunkMeshes.get(key);
    if (existing) this.disposeMesh(existing);

    if (!mesh || !mesh.vertexCount) {
      this.chunkMeshes.set(key, null);
      return null;
    }

    // UV locales (0..1 dans la face) + cellule de texture dans l'atlas
    const cell = new Float32Array(mesh.vertexCount * 2);
    const mode = new Float32Array(mesh.vertexCount);
    const blocks = global.MCWorld.BLOCKS;
    for (let i = 0; i < mesh.vertexCount; i++) {
      const blockId = mesh.blockIds ? mesh.blockIds[i] : 0;
      const faceId = mesh.faceIds ? mesh.faceIds[i] : 0;
      const atlasCell = this.uvFor(textureForFace(blockId, faceId));
      cell[i * 2] = atlasCell.col;
      cell[i * 2 + 1] = atlasCell.row;
      const block = blocks[blockId];
      mode[i] = global.MCMesher ? global.MCMesher.renderGroup(block) : 0;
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
    gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.STATIC_DRAW);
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
      cx: chunk.cx, cz: chunk.cz,
    };
    this.chunkMeshes.set(key, record);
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
    const viewProjection = global.MCMath.mat4();
    global.MCMath.multiply(viewProjection, this.projection, this.view);
    global.MCMath.extractFrustum(this.frustum, viewProjection);

    // Base orthonormée de la caméra (utilisée par le ciel et les
    // particules). Elle doit être rigoureusement la même que celle
    // de la matrice de vue, sinon le ciel est miroité par rapport au
    // relief : le soleil se lèverait du mauvais côté.
    const forward = [dirX, dirY, dirZ];
    // xAxis = normalize(cross(up, -forward)), comme dans lookAt
    const right = [-dirZ, 0, dirX];
    const rl = Math.hypot(right[0], right[1], right[2]) || 1;
    right[0] /= rl; right[1] /= rl; right[2] /= rl;
    // yAxis = cross(right, forward)
    const up = [
      right[1] * forward[2] - right[2] * forward[1],
      right[2] * forward[0] - right[0] * forward[2],
      right[0] * forward[1] - right[1] * forward[0],
    ];
    this.camera = { eye, forward, right, up };
  };

  /**
   * Calcule la matrice de la carte d'ombres.
   * La zone est alignée sur la grille de texels : les ombres ne
   * scintillent pas quand le joueur avance.
   */
  Renderer.prototype.updateLightMatrix = function (eye, sunDir) {
    const half = this.shadowHalf;
    const texel = (half * 2) / this.shadowSize;
    sunViewMatrix(this.sunView, sunDir);
    const m = this.sunView;
    // position du joueur dans l'espace lumière
    const px = m[0] * eye[0] + m[4] * eye[1] + m[8] * eye[2];
    const py = m[1] * eye[0] + m[5] * eye[1] + m[9] * eye[2];
    const pz = m[2] * eye[0] + m[6] * eye[1] + m[10] * eye[2];
    // alignement sur la grille de texels
    const sx = Math.round(px / texel) * texel;
    const sy = Math.round(py / texel) * texel;

    const projection = global.MCMath.mat4();
    global.MCMath.ortho(
      projection,
      sx - half, sx + half,
      sy - half, sy + half,
      -(pz + this.shadowDistance), this.shadowDistance - pz,
    );
    global.MCMath.multiply(this.lightMatrix, projection, this.sunView);
  };

  /** Vertices d'un cube (pour la fissure et le contour). */
  function cubeVertices(x, y, z, size) {
    const s = size;
    const x0 = x - s, x1 = x + 1 + s;
    const y0 = y - s, y1 = y + 1 + s;
    const z0 = z - s, z1 = z + 1 + s;
    // 6 faces, 4 sommets chacune (position + uv)
    const faces = [
      { n: [0, 1, 0], v: [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]] },
      { n: [0, -1, 0], v: [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]] },
      { n: [0, 0, -1], v: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] },
      { n: [0, 0, 1], v: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
      { n: [-1, 0, 0], v: [[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]] },
      { n: [1, 0, 0], v: [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]] },
    ];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const out = [];
    for (const face of faces) {
      for (let c = 0; c < 4; c++) {
        out.push(face.v[c][0], face.v[c][1], face.v[c][2], uvs[c][0], uvs[c][1]);
      }
    }
    return out;
  }

  /**
   * Rendu principal.
   * @param {object} world monde (non utilisé directement, kept pour l'API)
   * @param {object} player joueur
   * @param {object} options { target, miningProgress, particles }
   */
  Renderer.prototype.render = function (world, player, options) {
    const gl = this.gl;
    const opts = options || {};
    const sky = this.sky;
    this.resize();

    this.time += opts.dt || 1 / 60;
    const sunDir = sky ? sky.sunDir : [0.45, 0.85, 0.25];
    const sunColor = sky ? sky.sunColor : [1, 1, 1];
    const ambient = sky ? sky.ambient : [0.4, 0.4, 0.5];
    const zenith = sky ? sky.zenith : [0.25, 0.5, 0.9];
    const horizon = sky ? sky.horizon : [0.65, 0.8, 0.95];
    const glow = sky ? sky.glow : [0.2, 0.15, 0.1];

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.disable(gl.BLEND);

    // ---------------- passe d'ombre ----------------
    if (this.preset.shadows && this.shadowsAvailable) {
      this.renderShadowPass();
    }

    // ---------------- passe de ciel ----------------
    gl.clearColor(horizon[0], horizon[1], horizon[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.renderSkyPass(sunDir, zenith, horizon, glow, sky);

    // ---------------- passe de monde ----------------
    const drawCalls = this.renderWorldPass(sunDir, sunColor, ambient, zenith, horizon, glow);

    // ---------------- fissure et contour ----------------
    this.renderTargetPass(opts);

    // ---------------- particules ----------------
    const particleCount = this.renderParticles(opts.particles);

    this.stats.chunks = drawCalls.chunks;
    this.stats.triangles = drawCalls.triangles;
    this.stats.drawCalls = drawCalls.calls;
    this.stats.particles = particleCount;
  };

  Renderer.prototype.renderShadowPass = function () {
    const gl = this.gl;
    this.updateLightMatrix(this.camera.eye, this.sky ? this.sky.sunDir : [0, 1, 0]);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFramebuffer);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    // on dessine les faces arrière : cela évite les ombres « volantes »
    gl.cullFace(gl.FRONT);
    gl.useProgram(this.depthProgram);
    gl.uniformMatrix4fv(this.depthLocations.lightMatrix, false, this.lightMatrix);

    const radius = this.shadowHalf + CHUNK_X;
    for (const record of this.chunkMeshes.values()) {
      if (!record || !record.count) continue;
      const cx = record.cx * CHUNK_X, cz = record.cz * CHUNK_Z;
      const dx = cx + CHUNK_X / 2 - this.camera.eye[0];
      const dz = cz + CHUNK_Z / 2 - this.camera.eye[2];
      if (Math.hypot(dx, dz) > radius) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.position);
      gl.enableVertexAttribArray(this.depthLocations.position);
      gl.vertexAttribPointer(this.depthLocations.position, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, record.buffers.index);
      gl.drawElements(gl.TRIANGLES, record.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.cullFace(gl.BACK);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  };

  Renderer.prototype.renderSkyPass = function (sunDir, zenith, horizon, glow, sky) {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.skyProgram);
    const cam = this.camera;
    gl.uniform3f(this.skyLocations.forward, cam.forward[0], cam.forward[1], cam.forward[2]);
    gl.uniform3f(this.skyLocations.right, cam.right[0], cam.right[1], cam.right[2]);
    gl.uniform3f(this.skyLocations.up, cam.up[0], cam.up[1], cam.up[2]);
    gl.uniform1f(this.skyLocations.tanHalfFov, Math.tan(this.fov / 2));
    gl.uniform1f(this.skyLocations.aspect, this.canvas.width / Math.max(1, this.canvas.height));
    gl.uniform1f(this.skyLocations.time, this.time);
    gl.uniform1f(this.skyLocations.night, sky ? sky.nightFactor : 0);
    gl.uniform1f(this.skyLocations.sunset, sky ? sky.sunsetFactor : 0);
    gl.uniform1f(this.skyLocations.clouds, this.preset.clouds ? 1 : 0);
    gl.uniform3f(this.skyLocations.skyZenith, zenith[0], zenith[1], zenith[2]);
    gl.uniform3f(this.skyLocations.skyHorizon, horizon[0], horizon[1], horizon[2]);
    gl.uniform3f(this.skyLocations.sunDir, sunDir[0], sunDir[1], sunDir[2]);
    gl.uniform3f(this.skyLocations.sunGlow, glow[0], glow[1], glow[2]);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTexture);
    gl.uniform1i(this.skyLocations.cloudTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.starTexture);
    gl.uniform1i(this.skyLocations.starTex, 1);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuad);
    gl.enableVertexAttribArray(this.skyLocations.position);
    gl.vertexAttribPointer(this.skyLocations.position, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.enable(gl.CULL_FACE);

    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  };

  Renderer.prototype.renderWorldPass = function (sunDir, sunColor, ambient, zenith, horizon, glow) {
    const gl = this.gl;
    const loc = this.locations;
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(loc.projection, false, this.projection);
    gl.uniformMatrix4fv(loc.view, false, this.view);
    gl.uniformMatrix4fv(loc.lightMatrix, false, this.lightMatrix);
    const atlas = this.atlasSize || [ATLAS_COLS * TILE, ATLAS_ROWS * TILE];
    gl.uniform2f(loc.atlasSize, atlas[0], atlas[1]);
    gl.uniform1f(loc.tileSize, TILE);
    gl.uniform1f(loc.atlasStride, ATLAS_STRIDE);
    gl.uniform1f(loc.atlasPad, ATLAS_PAD);
    gl.uniform2f(loc.fogRange, this.fogNear, this.fogFar);
    gl.uniform3f(loc.sunDir, sunDir[0], sunDir[1], sunDir[2]);
    gl.uniform3f(loc.sunColor, sunColor[0], sunColor[1], sunColor[2]);
    gl.uniform3f(loc.ambient, ambient[0], ambient[1], ambient[2]);
    gl.uniform3f(loc.camera, this.camera.eye[0], this.camera.eye[1], this.camera.eye[2]);
    gl.uniform3f(loc.skyZenith, zenith[0], zenith[1], zenith[2]);
    gl.uniform3f(loc.skyHorizon, horizon[0], horizon[1], horizon[2]);
    gl.uniform3f(loc.sunGlow, glow[0], glow[1], glow[2]);
    gl.uniform1f(loc.time, this.time);
    gl.uniform1f(loc.alphaCutoff, 0.5);
    gl.uniform1f(loc.shadowEnabled, (this.preset.shadows && this.shadowsAvailable) ? 1 : 0);
    gl.uniform1f(loc.shadowTexel, 1 / this.shadowSize);
    gl.uniform1f(loc.shadowStrength, 0.85);
    gl.uniform1f(loc.exposure, this.exposure);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.uniform1i(loc.atlas, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTexture);
    gl.uniform1i(loc.shadowMap, 1);

    let calls = 0, triangles = 0, chunks = 0;

    for (const record of this.chunkMeshes.values()) {
      if (!record || !record.count) continue;
      const minX = record.cx * CHUNK_X, minZ = record.cz * CHUNK_Z;
      if (!global.MCMath.aabbInFrustum(this.frustum, minX, 0, minZ, minX + CHUNK_X, CHUNK_Y, minZ + CHUNK_Z)) continue;
      chunks++;

      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.position);
      gl.enableVertexAttribArray(loc.position);
      gl.vertexAttribPointer(loc.position, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.normal);
      gl.enableVertexAttribArray(loc.normal);
      gl.vertexAttribPointer(loc.normal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.uv);
      gl.enableVertexAttribArray(loc.uv);
      gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.cell);
      gl.enableVertexAttribArray(loc.cell);
      gl.vertexAttribPointer(loc.cell, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.mode);
      gl.enableVertexAttribArray(loc.mode);
      gl.vertexAttribPointer(loc.mode, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, record.buffers.shade);
      gl.enableVertexAttribArray(loc.shade);
      gl.vertexAttribPointer(loc.shade, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, record.buffers.index);

      // 4 groupes : opaque · cutout · translucide · eau
      const ranges = record.groupRanges;
      for (let group = 0; group < 4; group++) {
        const range = ranges[group];
        if (!range || !range.count) continue;
        if (group >= 2) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
        }
        gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_SHORT, range.offset * 2);
        if (group >= 2) {
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
        calls++;
        triangles += range.count / 3;
      }
    }

    return { calls, triangles, chunks };
  };

  /** Fissure de destruction + contour du bloc visé. */
  Renderer.prototype.renderTargetPass = function (opts) {
    const gl = this.gl;
    const target = opts.target;
    if (!target) return;

    // --- fissure ---
    const progress = Math.max(0, Math.min(1, opts.miningProgress || 0));
    if (progress > 0.01) {
      const stage = Math.min(CRACK_STAGES - 1, Math.floor(progress * CRACK_STAGES));
      const vertices = cubeVertices(target.x, target.y, target.z, 0.002);
      if (!this.crackBuffer) this.crackBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.crackBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
      gl.useProgram(this.crackProgram);
      gl.uniformMatrix4fv(this.crackLocations.projection, false, this.projection);
      gl.uniformMatrix4fv(this.crackLocations.view, false, this.view);
      gl.uniform1f(this.crackLocations.strength, Math.min(1, progress * 1.6));
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.crackTexture);
      gl.uniform1i(this.crackLocations.crackTex, 0);

      const u = (stage + 0.5) / CRACK_STAGES;
      const v = 0.5 / 1;
      const uvScale = 1 / CRACK_STAGES;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.crackBuffer);
      gl.enableVertexAttribArray(this.crackLocations.position);
      gl.vertexAttribPointer(this.crackLocations.position, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(this.crackLocations.uv);
      gl.vertexAttribPointer(this.crackLocations.uv, 2, gl.FLOAT, false, 20, 12);
      // décalage des UV vers la bonne étape de fissure
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      // les UV du cube couvrent [0,1] : on recadre sur l'étape
      this.drawCrackStage(stage, uvScale);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // --- contour noir autour du bloc visé ---
    const edges = outlineVertices(target.x, target.y, target.z, 0.022);
    this.uploadSprites(new Float32Array(edges), edges.length / 8);
    this.drawSprite(null, edges.length / 8, null, true);
  };

  /** Dessine l'étape de fissure en ajustant les UV dans le shader. */
  Renderer.prototype.drawCrackStage = function (stage, uvScale) {
    const gl = this.gl;
    gl.uniform1f(this.crackLocations.crackOffset, stage * uvScale);
    gl.uniform1f(this.crackLocations.crackScale, uvScale);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
  };

  /** Particules : quads orientés vers la caméra. */
  Renderer.prototype.renderParticles = function (particles) {
    const gl = this.gl;
    if (!particles || !particles.count) return 0;
    const cam = this.camera;
    particles.build(cam.right, cam.up);
    if (!particles.vertexCount) return 0;

    this.uploadSprites(particles.vertices, particles.vertexCount);
    this.drawSprite(null, particles.vertexCount, null, true);
    return particles.count;
  };

  Renderer.prototype.uploadSprites = function (data, vertexCount) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
    if (vertexCount * 8 > this.spriteCapacity * 8) {
      this.spriteCapacity = Math.max(this.spriteCapacity * 2, vertexCount);
      this.spriteData = new Float32Array(this.spriteCapacity * 8);
    }
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, vertexCount * 8), gl.DYNAMIC_DRAW);
  };

  Renderer.prototype.drawSprite = function (data, vertexCount, overrideColor, transparent) {
    const gl = this.gl;
    const loc = this.spriteLocations;
    gl.useProgram(this.spriteProgram);
    gl.uniformMatrix4fv(loc.projection, false, this.projection);
    gl.uniformMatrix4fv(loc.view, false, this.view);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
    gl.enableVertexAttribArray(loc.position);
    gl.vertexAttribPointer(loc.position, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(loc.color);
    gl.vertexAttribPointer(loc.color, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(loc.uv);
    gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 32, 24);

    if (transparent !== false) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    }
    // les sprites (particules, contour) sont des quads : ils ne
    // doivent pas disparaître selon leur sens de rotation
    gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
    gl.enable(gl.CULL_FACE);
    if (transparent !== false) {
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  };

  /** Les 12 arêtes d'un cube, en quads fins (format du buffer de sprites). */
  function outlineVertices(x, y, z, thickness) {
    const t = thickness / 2;
    const x0 = x - t, x1 = x + 1 + t;
    const y0 = y - t, y1 = y + 1 + t;
    const z0 = z - t, z1 = z + 1 + t;
    const ax0 = x, ax1 = x + 1, ay0 = y, ay1 = y + 1, az0 = z, az1 = z + 1;

    const out = [];
    const quad = (a, b, c, d) => {
      const u = 0.5;
      for (const p of [a, b, c, a, c, d]) {
        out.push(p[0], p[1], p[2], 0.02, 0.02, 0.03, u, u);
      }
    };
    // arêtes verticales
    for (const [cx, cz] of [[ax0, az0], [ax1, az0], [ax0, az1], [ax1, az1]]) {
      quad([cx - t, y0, cz - t], [cx + t, y0, cz - t], [cx + t, y1, cz - t], [cx - t, y1, cz - t]);
    }
    // arêtes le long de X
    for (const [cy, cz] of [[ay0, az0], [ay1, az0], [ay0, az1], [ay1, az1]]) {
      quad([x0, cy - t, cz - t], [x1, cy - t, cz - t], [x1, cy + t, cz - t], [x0, cy + t, cz - t]);
    }
    // arêtes le long de Z
    for (const [cx, cy] of [[ax0, ay0], [ax1, ay0], [ax0, ay1], [ax1, ay1]]) {
      quad([cx - t, cy - t, z0], [cx - t, cy - t, z1], [cx - t, cy + t, z1], [cx - t, cy + t, z0]);
    }
    return out;
  }

  global.MCRenderer = {
    Renderer, buildAtlas, buildCrackTexture, averageColors,
    WORLD_VERTEX_SHADER, WORLD_FRAGMENT_SHADER, SKY_VERTEX_SHADER, SKY_FRAGMENT_SHADER,
    QUALITY_PRESETS, textureForFace, cubeVertices, outlineVertices,
    ATLAS_COLS, ATLAS_ROWS, TILE, ATLAS_PAD, ATLAS_STRIDE, CRACK_STAGES,
  };
})(typeof window !== "undefined" ? window : globalThis);
