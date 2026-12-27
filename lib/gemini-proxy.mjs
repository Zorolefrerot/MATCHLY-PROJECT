/* Ré-export : l'implémentation vit dans game/lib/gemini-proxy.mjs afin que le
   service Render « matchly-game » (rootDir: game) puisse l'importer.
   L'emplacement historique reste valide pour server.mjs et api/ai.mjs. */
export { callGeminiProxy, GEMINI_MODEL } from '../game/lib/gemini-proxy.mjs';
