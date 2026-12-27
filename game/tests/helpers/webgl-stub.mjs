import { createRequire } from 'node:module';

/* ============================================================
   Simulateur WebGL (contexte minimal mais fidèle)
   ------------------------------------------------------------
   Permet de faire tourner le vrai renderer WebGL dans Node :
   on enregistre les appels, on simule les états et les shaders.
   Ce n'est pas un rendu pixel, mais c'est suffisant pour détecter
   les erreurs d'API, les uniforms manquants et les exceptions.

   L'API :

   const { createContext } = await import("./helpers/webgl-stub.mjs");
   const gl = createContext();
   canvas.getContext = () => gl;
   ============================================================ */

/* Analyseur GLSL optionnel : s'il est installé, le simulateur se met
   à rejeter les shaders invalides comme le ferait un vrai pilote.
   C'est ce qui permet de détecter une erreur de compilation que le
   simulateur masquait jusqu'ici. */
let glslParser = null;
try {
  const require = createRequire(import.meta.url);
  glslParser = require('glsl-parser');
} catch (error) {
  glslParser = null;
}

const GL_CONSTANTS = {
  DEPTH_TEST: 0x0b71,
  CULL_FACE: 0x0b44,
  BLEND: 0x0be2,
  LEQUAL: 0x0203,
  LESS: 0x0201,
  BACK: 0x0405,
  FRONT: 0x0404,
  CCW: 0x0901,
  CW: 0x0900,
  SRC_ALPHA: 0x0302,
  ONE_MINUS_SRC_ALPHA: 0x0303,
  ONE: 1,
  ZERO: 0,
  SRC_COLOR: 0x0300,
  FLOAT: 0x1406,
  UNSIGNED_SHORT: 0x1403,
  UNSIGNED_BYTE: 0x1401,
  TRIANGLES: 0x0004,
  LINES: 0x0001,
  POINTS: 0x0000,
  ARRAY_BUFFER: 0x8892,
  ELEMENT_ARRAY_BUFFER: 0x8893,
  STATIC_DRAW: 0x88e4,
  DYNAMIC_DRAW: 0x88e8,
  STREAM_DRAW: 0x88e0,
  FRAGMENT_SHADER: 0x8b30,
  VERTEX_SHADER: 0x8b31,
  COMPILE_STATUS: 0x8b81,
  LINK_STATUS: 0x8b82,
  TEXTURE_2D: 0x0de1,
  TEXTURE0: 0x84c0,
  RGBA: 0x1908,
  RGB: 0x1907,
  ALPHA: 0x1906,
  UNSIGNED_BYTE_TYPE: 0x1401,
  UNSIGNED_SHORT_TYPE: 0x1403,
  NEAREST: 0x2600,
  LINEAR: 0x2601,
  LINEAR_MIPMAP_LINEAR: 0x2703,
  TEXTURE_MAG_FILTER: 0x2800,
  TEXTURE_MIN_FILTER: 0x2801,
  TEXTURE_WRAP_S: 0x2802,
  TEXTURE_WRAP_T: 0x2803,
  CLAMP_TO_EDGE: 0x812f,
  REPEAT: 0x2901,
  COLOR_BUFFER_BIT: 0x4000,
  DEPTH_BUFFER_BIT: 0x0100,
  STENCIL_BUFFER_BIT: 0x0400,
  FRAMEBUFFER: 0x8d40,
  RENDERBUFFER: 0x8d41,
  COLOR_ATTACHMENT0: 0x8ce0,
  DEPTH_ATTACHMENT: 0x8d00,
  DEPTH_COMPONENT16: 0x81a5,
  DEPTH_COMPONENT24: 0x81a6,
  FRAMEBUFFER_COMPLETE: 0x8cd5,
  NO_ERROR: 0,
  VERTEX_ARRAY_BINDING: 0x85b5,
  TEXTURE_CUBE_MAP: 0x8513,
};

export function createContext(width = 320, height = 180) {
  const calls = [];
  const buffers = new Map();
  const textures = new Map();
  const framebuffers = new Map();
  const programs = [];
  const shaders = [];

  let nextId = 1;
  const id = () => nextId++;

  const state = {
    program: null,
    arrayBuffer: null,
    elementBuffer: null,
    framebuffer: null,
    viewport: [0, 0, width, height],
    enabled: new Set(),
    uniforms: new Map(),
    attributes: new Map(),
    drawCalls: 0,
    triangles: 0,
  };

  const record = (name, args) => { calls.push({ name, args }); };

  const gl = {
    canvas: { width, height },
    drawingBufferWidth: width,
    drawingBufferHeight: height,

    /* ---------- constantes ---------- */
    ...GL_CONSTANTS,

    /* ---------- état ---------- */
    getParameter() { return 0; },
    getExtension(name) {
      if (name === "OES_element_index_uint") return { UNSIGNED_INT: 0x1405 };
      return null;
    },
    getSupportedExtensions() { return ["OES_element_index_uint"]; },
    getShaderPrecisionFormat() { return { precision: 23 }; },
    getContextAttributes() { return { alpha: false, depth: true, stencil: false, antialias: false }; },

    /* ---------- shaders ---------- */
    createShader(type) {
      const shader = { id: id(), type, source: "", compiled: false, deleted: false };
      shaders.push(shader);
      return shader;
    },
    shaderSource(shader, source) { shader.source = source; record("shaderSource", [shader.type, source.length]); },
    compileShader(shader) {
      if (!/void\s+main/.test(shader.source)) {
        throw new Error("shader sans point d'entrée main");
      }
      // marqueur non substitué : le pilote le refuserait
      const placeholder = shader.source.match(/\b(LIT_COUNT|LIT_TOTAL|PLACEHOLDER)\b/);
      if (placeholder) {
        throw new Error("marqueur de shader non substitué : " + placeholder[0]);
      }
      if (glslParser) {
        try {
          glslParser(shader.source);
        } catch (error) {
          throw new Error("shader invalide : " + (error.message || error));
        }
      }
      shader.compiled = true;
    },
    getShaderParameter(shader, name) {
      if (name === GL_CONSTANTS.COMPILE_STATUS) {
        // on simule une compilation correcte tant que le code contient
        // un point d'entrée main
        return /void\s+main/.test(shader.source);
      }
      return 0;
    },
    getShaderInfoLog() { return ""; },
    deleteShader() {},

    createProgram() {
      const program = { id: id(), shaders: [], linked: false, attributes: {}, uniforms: {} };
      programs.push(program);
      return program;
    },
    attachShader(program, shader) { program.shaders.push(shader); },
    linkProgram(program) {
      program.linked = true;
      for (const shader of program.shaders) {
        const source = shader.source;
        // chaque attribut / uniform déclaré devient une location
        const attributeRe = /attribute\s+(\w+)\s+(\w+)\s*;/g;
        let match;
        while ((match = attributeRe.exec(source))) {
          program.attributes[match[2]] = Object.keys(program.attributes).length;
        }
        const uniformRe = /uniform\s+(\w+)\s+(\w+)\s*;/g;
        while ((match = uniformRe.exec(source))) {
          program.uniforms[match[2]] = Object.keys(program.uniforms).length;
        }
      }
    },
    getProgramParameter(program, name) {
      return name === GL_CONSTANTS.LINK_STATUS ? program.linked : 0;
    },
    getProgramInfoLog() { return ""; },
    useProgram(program) { state.program = program; record("useProgram", [program && program.id]); },
    deleteProgram() {},

    getAttribLocation(program, name) {
      if (!(name in program.attributes)) {
        throw new Error("attribut introuvable : " + name);
      }
      return program.attributes[name];
    },
    getUniformLocation(program, name) {
      if (!(name in program.uniforms)) return null;
      return program.uniforms[name];
    },
    uniform1i() {}, uniform1f() {}, uniform2f() {}, uniform3f() {}, uniform4f() {},
    uniform1fv() {}, uniform3fv() {}, uniform4fv() {}, uniformMatrix3fv() {},
    uniformMatrix4fv() {},

    /* ---------- buffers ---------- */
    createBuffer() { const buffer = { id: id(), data: null }; buffers.set(buffer.id, buffer); return buffer; },
    bindBuffer(target, buffer) {
      if (target === GL_CONSTANTS.ARRAY_BUFFER) state.arrayBuffer = buffer;
      else state.elementBuffer = buffer;
    },
    bufferData(target, data) {
      const buffer = target === GL_CONSTANTS.ARRAY_BUFFER ? state.arrayBuffer : state.elementBuffer;
      if (buffer) buffer.data = data;
    },
    bufferSubData() {},
    deleteBuffer(buffer) { buffers.delete(buffer.id); },

    /* ---------- attributs ---------- */
    enableVertexAttribArray(index) { state.attributes.set(index, true); },
    disableVertexAttribArray(index) { state.attributes.delete(index); },
    vertexAttribPointer(index, size, type, normalized, stride, offset) {
      if (typeof index !== "number") throw new Error("vertexAttribPointer : location invalide");
    },

    /* ---------- textures ---------- */
    createTexture() { const texture = { id: id(), unit: 0 }; textures.set(texture.id, texture); return texture; },
    bindTexture(target, texture) { state.boundTexture = texture; },
    activeTexture(unit) { state.activeUnit = unit; },
    texImage2D() {}, texImage2D9() {},
    texParameteri() {}, texParameterfv() {},
    generateMipmap() {}, deleteTexture() {},

    /* ---------- framebuffers ---------- */
    createFramebuffer() { const fb = { id: id(), attachments: [] }; framebuffers.set(fb.id, fb); return fb; },
    bindFramebuffer(target, fb) { state.framebuffer = fb; },
    framebufferTexture2D(target, attachment, textTarget, texture) {},
    framebufferRenderbuffer(target, attachment, renderbufferTarget, renderbuffer) {},
    checkFramebufferStatus(target) { return GL_CONSTANTS.FRAMEBUFFER_COMPLETE; },
    deleteFramebuffer(fb) { framebuffers.delete(fb.id); },
    createRenderbuffer() { const rb = { id: id() }; return rb; },
    bindRenderbuffer(target, rb) {},
    renderbufferStorage(target, format, width, height) {},
    deleteRenderbuffer() {},

    /* ---------- viewport / etat ---------- */
    viewport(x, y, w, h) { state.viewport = [x, y, w, h]; },
    scissor() {},
    enable(cap) { state.enabled.add(cap); record("enable", [cap]); },
    disable(cap) { state.enabled.delete(cap); record("disable", [cap]); },
    depthFunc() {}, depthMask() {},
    cullFace() {}, frontFace() {}, colorMask() {},
    blendFunc() { record("blendFunc", []); },
    blendFuncSeparate() {},
    clearColor() {}, clearDepth() {}, clearStencil() {},
    clear(mask) { record("clear", [mask]); },
    finish() {}, flush() {}, pixelStorei() {},

    /* ---------- dessin ---------- */
    drawArrays(mode, first, count) {
      state.drawCalls++;
      if (mode === GL_CONSTANTS.TRIANGLES) state.triangles += count / 3;
      record("drawArrays", [mode, first, count]);
      if (!state.program) throw new Error("drawArrays sans programme");
      if (!state.arrayBuffer) throw new Error("drawArrays sans buffer");
    },
    drawElements(mode, count, type, offset) {
      state.drawCalls++;
      if (mode === GL_CONSTANTS.TRIANGLES) state.triangles += count / 3;
      record("drawElements", [mode, count, type, offset]);
      if (!state.program) throw new Error("drawElements sans programme");
      if (!state.elementBuffer) throw new Error("drawElements sans buffer d'indices");
    },
  };

  gl.__calls = calls;
  gl.__state = state;
  gl.__programs = programs;
  gl.__shaders = shaders;
  gl.__textures = textures;
  gl.__buffers = buffers;
  return gl;
}
