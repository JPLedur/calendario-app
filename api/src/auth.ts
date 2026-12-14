// Formato persistido: pbkdf2:<iteracoes>:<salt-hex-16-bytes>:<hash-hex-32-bytes>
// Preserva hashes existentes com 100_000 iteracoes; upgrade gradual em etapa separada.
const ITERATIONS = 600_000;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const DUMMY_SALT = Uint8Array.from({ length: 16 }, () => 7);
const MAX_STORED_ITERATIONS = 2_000_000; // limite defensivo contra hashes adulterados

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}
async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, ITERATIONS);
  return `pbkdf2:${ITERATIONS}:${toHex(salt)}:${toHex(hash)}`;
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 4) return false;
  const [algo, iterStr, saltHex, hashHex] = parts;
  if (algo !== 'pbkdf2' || !iterStr || !saltHex || !hashHex) return false;
  // Iteracoes inteiras, canonicas, positivas e limitadas para evitar abuso de CPU.
  if (!/^[1-9][0-9]{0,6}$/.test(iterStr)) return false;
  const iterations = Number(iterStr);
  if (!Number.isSafeInteger(iterations) || iterations > MAX_STORED_ITERATIONS) return false;
  // Compatibilidade: o formato anterior produz exatamente 16 bytes de salt e 32 de hash.
  if (!/^[0-9a-fA-F]{32}$/.test(saltHex) || !/^[0-9a-fA-F]{64}$/.test(hashHex)) return false;
  try {
    const actual = await pbkdf2(password, fromHex(saltHex), iterations);
    return timingSafeEqual(actual, fromHex(hashHex));
  } catch {
    return false;
  }
}
export async function spendDummyPasswordTime(password: string): Promise<void> {
  await pbkdf2(password, DUMMY_SALT, ITERATIONS);
}
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}
export async function createSession(db: D1Database, userId: string): Promise<string> {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = new Date(Date.now() + SESSION_MS).toISOString();
  await db.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, await sha256Hex(token), expiresAt).run();
  return token;
}
export async function findUserIdByToken(db: D1Database, token: string): Promise<string | null> {
  const row = await db.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(await sha256Hex(token), new Date().toISOString()).first<{ user_id: string }>();
  return row?.user_id ?? null;
}
export async function deleteSession(db: D1Database, token: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
}
export function readBearer(header: string | undefined): string | null {
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}
