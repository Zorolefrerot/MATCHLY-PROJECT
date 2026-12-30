/**
 * Validation GLSL synchrone pour les tests.
 *
 * `@shaderfrog/glsl-parser` analyse le GLSL ES 1.00 et signale les
 * expressions incomplètes ainsi que les variables non déclarées quand
 * `failOnWarn` est activé. L'ancien `glsl-parser` ne faisait pas cela de
 * façon fiable : certaines erreurs étaient émises après le `try/catch`.
 *
 * Le parseur ne sait pas toujours détecter une variable qui masque une
 * fonction intégrée (`float step` puis `step(...)`). On ajoute donc un
 * contrôle ciblé sur les appels et les déclarations du scope.
 */

let parseGlsl = null;
let parserError = null;
try {
  // Import explicite du fichier : le paquet ne déclare pas de champ
  // `exports`, et cet import fonctionne aussi sur les versions Node 18.
  ({ parse: parseGlsl } = await import("@shaderfrog/glsl-parser/index.js"));
} catch (error) {
  parserError = error;
}

function inferStage(source) {
  if (/\bgl_FragColor\b/.test(source)) return "fragment";
  return "vertex";
}

/** Parcourt l'AST sans suivre les liens `parent` circulaires. */
function walkAst(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) walkAst(child, visit);
    return;
  }
  visit(node);
  for (const [key, value] of Object.entries(node)) {
    if (key === "parent" || key === "location" || key === "scopes" ||
        key === "bindings" || key === "functions" || key === "types" ||
        key === "whitespace") continue;
    if (value && typeof value === "object") walkAst(value, visit);
  }
}

/**
 * Repère les appels dont le nom est aussi une variable déclarée. Dans ce
 * cas le pilote ne peut pas résoudre l'appel comme la fonction intégrée.
 * Le parseur place les variables et les fonctions dans des tables
 * séparées, donc ce contrôle complète utilement `failOnWarn`.
 */
function findVariableFunctionConflicts(ast) {
  const variables = new Set();
  const userFunctions = new Set();
  for (const scope of ast.scopes || []) {
    for (const [name, binding] of Object.entries(scope.bindings || {})) {
      if (binding.declaration) variables.add(name);
    }
    for (const name of Object.keys(scope.functions || {})) userFunctions.add(name);
  }

  const conflicts = new Set();
  walkAst(ast.program, (node) => {
    if (node.type !== "function_call") return;
    const name = typeof node.identifier === "string"
      ? node.identifier
      : node.identifier && node.identifier.identifier;
    // Une fonction utilisateur peut être surchargée ; ne pas confondre
    // ce cas avec une variable qui masque une fonction intégrée.
    if (name && variables.has(name) && !userFunctions.has(name)) conflicts.add(name);
  });
  return [...conflicts].sort();
}

/** Fonctions intégrées GLSL ES 1.00 qui renvoient un float (ou vec). */
const FLOAT_RETURNING_BUILTINS = new Set([
  "step", "smoothstep", "clamp", "mix", "min", "max", "abs", "fract", "floor",
  "ceil", "sin", "cos", "pow", "exp", "log", "sqrt", "dot", "length", "distance",
]);

/**
 * Repère `cond ? a : b` dont la condition est un appel numérique. En GLSL
 * ES, la condition du ternaire doit être un bool : `step(...) ? 0.0 : 1.0`
 * est refusé par le pilote (« boolean expression expected »).
 */
function findNumericTernaryConditions(ast) {
  const found = [];
  walkAst(ast.program, (node) => {
    if (node.type !== "ternary") return;
    const expr = node.expression;
    if (!expr || expr.type !== "function_call") return;
    const name = typeof expr.identifier === "string"
      ? expr.identifier
      : expr.identifier && expr.identifier.identifier;
    if (name && FLOAT_RETURNING_BUILTINS.has(name)) found.push(name);
  });
  return [...new Set(found)].sort();
}

/**
 * Vérifie une source GLSL.
 *
 * @param {string} source code du shader
 * @param {{ stage?: "vertex" | "fragment" }} [options]
 * @returns {{ ok: boolean, error?: string, conflicts?: string[] }}
 */
export function checkGlsl(source, options = {}) {
  if (!parseGlsl) {
    return {
      ok: false,
      error: `analyseur GLSL indisponible : ${parserError ? parserError.message : "module absent"}`,
    };
  }

  const stage = options.stage === "fragment" || options.stage === "vertex"
    ? options.stage
    : inferStage(source);

  let ast;
  try {
    ast = parseGlsl(source, {
      stage,
      failOnWarn: true,
      quiet: true,
      includeLocation: true,
    });
  } catch (error) {
    return { ok: false, error: `${stage} : ${error.message}` };
  }

  const conflicts = findVariableFunctionConflicts(ast);
  if (conflicts.length) {
    return {
      ok: false,
      error: `${stage} : variable utilisée comme fonction, nom masquant une fonction GLSL — ${conflicts.join(", ")}`,
      conflicts,
    };
  }

  const numericTernaries = findNumericTernaryConditions(ast);
  if (numericTernaries.length) {
    return {
      ok: false,
      error: `${stage} : condition de ternaire numérique (boolean attendu) — ${numericTernaries.join(", ")}`,
      conflicts: [],
    };
  }

  return { ok: true, error: null, conflicts: [] };
}

/** Variante qui lève une exception, pratique dans les tests. */
export function assertGlsl(source, options = {}) {
  const result = checkGlsl(source, options);
  if (!result.ok) throw new Error(result.error);
  return result;
}

export default { checkGlsl, assertGlsl };
