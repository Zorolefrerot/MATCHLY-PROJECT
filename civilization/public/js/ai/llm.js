// Pont vers l'IA externe : POST /api/ai/decide côté serveur.
// Timeout strict, never bloque la simulation : erreur → null →
// la délibération locale prend le relais.
export async function llmDecide(context, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('/api/ai/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(context),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && data.assignments) return data;
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
