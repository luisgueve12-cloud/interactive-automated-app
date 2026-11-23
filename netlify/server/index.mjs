import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/netlify-db';
import { workspaces } from '../../db/schema.ts';
import { emptyWorkspace, validateWorkspace } from '../../src/model.js';

const db = drizzle({ schema: { workspaces } });
const identityEndpoint = 'https://interactive-automated-app.netlify.app/.netlify/identity/user';
const maximumBody = 1_750_000;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export const config = { path: '/api/*' };

async function ownerFor(request) {
  const token = request.headers.get('cookie')?.match(/(?:^|;\s*)nf_jwt=([\w.-]{20,4096})(?:;|$)/)?.[1];
  if (!token) return null;
  const response = await fetch(identityEndpoint, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(5500),
  });
  if ([401, 403].includes(response.status)) return null;
  if (!response.ok) throw new Error('Identity verification unavailable');
  const user = await response.json();
  return typeof user?.id === 'string' && user.id.length <= 100 && user.confirmed_at ? user.id : null;
}

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let length = 0;
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maximumBody) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()); } catch { return null; }
}

export default async function handle(request) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/workspace') return json({ error: 'Not found.' }, 404);
  if (!['GET', 'PUT'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);
  if (request.method === 'PUT' && (request.headers.get('origin') !== url.origin || !request.headers.get('content-type')?.startsWith('application/json'))) return json({ error: 'Invalid request origin or format.' }, 403);
  let ownerId;
  try {
    ownerId = await ownerFor(request);
  } catch {
    console.error('Vault workspace: Identity verification unavailable.');
    return json({ error: 'Vault couldn’t verify your sign-in right now. Try again in a moment.' }, 503);
  }
  if (!ownerId) return json({ error: 'Sign in to open a private workspace.' }, 401);
  try {
    if (request.method === 'GET') {
      const [existing] = await db.select({ data: workspaces.data, revision: workspaces.revision }).from(workspaces).where(eq(workspaces.ownerId, ownerId));
      return json(existing || { data: emptyWorkspace(), revision: 0 });
    }
    const payload = await readBody(request);
    if (!payload || !Number.isInteger(payload.revision) || payload.revision < 0 || payload.revision >= 2147483647 || !validateWorkspace(payload.data)) {
      return json({ error: 'This workspace is invalid or exceeds the size limit.' }, 400);
    }
    const revision = payload.revision + 1;
    const updated = payload.revision === 0
      ? await db.insert(workspaces).values({ ownerId, revision, data: payload.data }).onConflictDoNothing().returning({ revision: workspaces.revision })
      : await db.update(workspaces).set({ data: payload.data, revision, updatedAt: new Date() })
        .where(and(eq(workspaces.ownerId, ownerId), eq(workspaces.revision, payload.revision))).returning({ revision: workspaces.revision });
    if (!updated.length) return json({ error: 'This workspace changed in another tab. Reload before trying again.' }, 409);
    return json({ revision });
  } catch {
    console.error('Vault workspace: Workspace storage request failed.');
    return json({ error: 'Your workspace is temporarily unavailable. Please try again.' }, 503);
  }
}
