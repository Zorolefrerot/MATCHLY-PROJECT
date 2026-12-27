/* ============================================================
   MATCHLY — Stockage des applications créées par les joueurs
   ------------------------------------------------------------
   Deux backends :
     • Supabase  (production, table matchly_apps)
     • mémoire    (dev local, tests, démo sans configuration)

   L'authentification est volontairement simple et sans compte :
   le client génère un jeton aléatoire, le conserve en localStorage
   et l'envoie en « Authorization: Bearer ». Le serveur n'en stocke
   que l'empreinte SHA-256 (jamais le jeton en clair).
   ============================================================ */
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

const TABLE_NAME = 'matchly_apps';
const MAX_CODE_BYTES = 64 * 1024;
const MAX_TITLE_LENGTH = 60;
const MAX_DESCRIPTION_LENGTH = 280;
const MAX_SLUG_LENGTH = 48;
const MAX_APPS_PER_OWNER = 100;

/* ---------- validation ---------- */

export function hashToken(token) {
  return createHash('sha256').update(String(token || '')).digest('hex');
}

export function ownerLabel(hash) {
  return `Joueur-${String(hash || '').slice(0, 6)}`;
}

export function normalizeSlug(input) {
  const base = String(input || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH);
  return base || 'application';
}

export function validateAppPayload(payload) {
  const errors = [];

  const title = String(payload?.title ?? '').trim();
  if (!title) errors.push('Le titre est obligatoire.');
  if (title.length > MAX_TITLE_LENGTH) errors.push(`Le titre ne doit pas dépasser ${MAX_TITLE_LENGTH} caractères.`);

  const description = String(payload?.description ?? '').trim();
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    errors.push(`La description ne doit pas dépasser ${MAX_DESCRIPTION_LENGTH} caractères.`);
  }

  const code = String(payload?.code ?? '');
  if (!code.trim()) errors.push('Le code est vide.');
  if (Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
    errors.push('Le code dépasse 64 Ko.');
  }

  const icon = String(payload?.icon ?? 'crafting_table').trim();
  if (!/^[a-z_0-9]{1,32}$/.test(icon)) errors.push('Icône invalide.');

  const visibility = payload?.visibility === 'private' ? 'private' : 'public';

  if (errors.length) {
    const error = new Error(errors[0]);
    error.status = 400;
    error.details = errors;
    throw error;
  }

  return {
    title,
    description,
    code,
    icon,
    slug: normalizeSlug(payload?.slug || title),
    visibility,
  };
}

function publicView(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    icon: row.icon,
    visibility: row.visibility,
    status: row.status,
    version: row.version,
    owner: row.owner_label,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at ?? null,
    bytes: Buffer.byteLength(row.code || '', 'utf8'),
  };
}

function fullView(row) {
  return { ...publicView(row), code: row.code };
}

/* ---------- backend mémoire ---------- */

function createMemoryStore() {
  const rows = new Map();
  return {
    kind: 'memory',
    async list({ status, owner, limit }) {
      let all = [...rows.values()];
      if (status) all = all.filter((r) => r.status === status);
      if (owner) all = all.filter((r) => r.owner_id === owner);
      all.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      return all.slice(0, limit).map(publicView);
    },
    async get(id) {
      const row = rows.get(id);
      return row ? fullView(row) : null;
    },
    async getOwnerId(id) {
      const row = rows.get(id);
      return row ? row.owner_id : null;
    },
    async getByOwner(owner) {
      return [...rows.values()].filter((r) => r.owner_id === owner).length;
    },
    async create(row) {
      rows.set(row.id, row);
      return fullView(row);
    },
    async update(id, patch) {
      const row = rows.get(id);
      if (!row) return null;
      const next = { ...row, ...patch, updated_at: new Date().toISOString() };
      rows.set(id, next);
      return fullView(next);
    },
    async remove(id) {
      return rows.delete(id);
    },
    async touchPublish(id) {
      const row = rows.get(id);
      if (!row) return null;
      const now = new Date().toISOString();
      const next = {
        ...row,
        status: 'published',
        published_at: now,
        updated_at: now,
        version: (row.version || 0) + 1,
      };
      rows.set(id, next);
      return fullView(next);
    },
  };
}

/* ---------- backend Supabase ---------- */

function supabaseConfig() {
  const baseUrl = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = String(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  );
  if (!baseUrl || !serviceKey) return null;
  return { baseUrl, serviceKey };
}

function supabaseHeaders(serviceKey, extra = {}) {
  const headers = { apikey: serviceKey, Accept: 'application/json', ...extra };
  if (!serviceKey.startsWith('sb_secret_')) headers.Authorization = `Bearer ${serviceKey}`;
  return headers;
}

async function supabaseRequest(path, init = {}) {
  const config = supabaseConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(`${config.baseUrl}/rest/v1/${TABLE_NAME}${path}`, {
      ...init,
      signal: controller.signal,
      headers: supabaseHeaders(config.serviceKey, {
        'Content-Type': 'application/json',
        ...init.headers,
      }),
    });
    const text = await response.text();
    let body = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }
    if (!response.ok) {
      const error = new Error('storage_unavailable');
      error.status = 503;
      error.detail = { status: response.status, body };
      throw error;
    }
    return body;
  } catch (error) {
    if (error?.status) throw error;
    const failure = new Error('storage_unavailable');
    failure.status = 503;
    throw failure;
  } finally {
    clearTimeout(timeout);
  }
}

function createSupabaseStore() {
  return {
    kind: 'supabase',
    async list({ status, owner, limit }) {
      const filters = [];
      if (status) filters.push(`status=eq.${status}`);
      if (owner) filters.push(`owner_id=eq.${owner}`);
      const query = filters.length ? `?${filters.join('&')}&select=*&order=updated_at.desc&limit=${limit}` : `?select=*&order=updated_at.desc&limit=${limit}`;
      const rows = await supabaseRequest(query);
      return (rows || []).map(publicView);
    },
    async get(id) {
      const rows = await supabaseRequest(`?id=eq.${encodeURIComponent(id)}&select=*&limit=1`);
      return rows && rows[0] ? fullView(rows[0]) : null;
    },
    async getOwnerId(id) {
      const rows = await supabaseRequest(`?id=eq.${encodeURIComponent(id)}&select=owner_id&limit=1`);
      return rows && rows[0] ? rows[0].owner_id : null;
    },
    async getByOwner(owner) {
      const rows = await supabaseRequest(`?owner_id=eq.${encodeURIComponent(owner)}&select=id&limit=${MAX_APPS_PER_OWNER + 1}`);
      return (rows || []).length;
    },
    async create(row) {
      await supabaseRequest('', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(row),
      });
      return fullView(row);
    },
    async update(id, patch) {
      const rows = await supabaseRequest(`?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(patch),
      });
      return rows && rows[0] ? fullView(rows[0]) : null;
    },
    async remove(id) {
      await supabaseRequest(`?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
      return true;
    },
    async touchPublish(id) {
      const rows = await supabaseRequest(`?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          status: 'published',
          published_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }),
      });
      return rows && rows[0] ? fullView(rows[0]) : null;
    },
  };
}

/* ---------- fabrique ---------- */

export function createAppsStore() {
  return supabaseConfig() ? createSupabaseStore() : createMemoryStore();
}

export function newAppRow({ ownerId, ownerLabel, payload }) {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    owner_id: ownerId,
    owner_label: ownerLabel,
    slug: payload.slug,
    title: payload.title,
    description: payload.description,
    icon: payload.icon,
    visibility: payload.visibility,
    code: payload.code,
    status: 'draft',
    version: 1,
    created_at: now,
    updated_at: now,
    published_at: null,
  };
}

export function assertOwner(ownerIdOfRow, ownerId) {
  const a = Buffer.from(String(ownerIdOfRow || ''), 'utf8');
  const b = Buffer.from(String(ownerId || ''), 'utf8');
  const same = a.length === b.length && timingSafeEqual(a, b);
  if (!same) {
    const error = new Error('forbidden');
    error.status = 403;
    throw error;
  }
}

export const LIMITS = {
  MAX_CODE_BYTES,
  MAX_APPS_PER_OWNER,
  MAX_TITLE_LENGTH,
  MAX_DESCRIPTION_LENGTH,
};
