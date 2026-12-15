import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:workers';
import { createSession, deleteSession, findUserIdByToken, hashPassword, readBearer, spendDummyPasswordTime, verifyPassword } from '../src/auth';
import { resetDb } from './db';

beforeEach(resetDb);
const password = 'Senha-teste-123!';
const validHash = () => hashPassword(password);
const sha256 = async (value: string) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, '0')).join('');
};

describe('PBKDF2: formato, verificacao e compatibilidade', () => {
it('gera formato com 600000 iteracoes, salt 16 bytes e hash 32 bytes', async () => {
  expect(await validHash()).toMatch(
    /^pbkdf2:600000:[0-9a-f]{32}:[0-9a-f]{64}$/
  );
});
  it('verifica a senha correta', async () => expect(await verifyPassword(password, await validHash())).toBe(true));
  it('rejeita senha incorreta', async () => expect(await verifyPassword('errada', await validHash())).toBe(false));
  it('senhas iguais recebem salts e hashes diferentes', async () => {
    const a = await validHash(); const b = await validHash();
    expect(a.split(':')[2]).not.toBe(b.split(':')[2]);
    expect(a).not.toBe(b);
  });
  it('aceita senha Unicode', async () => {
    const secret = 'Ação🔒漢字';
    expect(await verifyPassword(secret, await hashPassword(secret))).toBe(true);
  });
  it('preserva compatibilidade com hashes legados de 100000 iteracoes', async () => {
    const legacyPassword = 'SenhaTeste123!';
  
    const salt = crypto.getRandomValues(
      new Uint8Array(16)
    );
  
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(legacyPassword),
      'PBKDF2',
      false,
      ['deriveBits']
    );
  
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt,
        iterations: 100_000,
      },
      key,
      256
    );
  
    const toHex = (bytes: Uint8Array): string =>
      Array.from(bytes)
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');
  
    const legacyHash = [
      'pbkdf2',
      '100000',
      toHex(salt),
      toHex(new Uint8Array(bits)),
    ].join(':');
  
    expect(
      await verifyPassword(legacyPassword, legacyHash)
    ).toBe(true);
  
    expect(
      await verifyPassword('SenhaIncorreta', legacyHash)
    ).toBe(false);
  });
  it('aceita hexadecimal em maiusculas no hash armazenado', async () => {
    const stored = await validHash();
    const [algo, n, salt, digest] = stored.split(':');
    expect(await verifyPassword(password, `${algo}:${n}:${salt!.toUpperCase()}:${digest!.toUpperCase()}`)).toBe(true);
  });
  it('rejeita algoritmo desconhecido', async () => expect(await verifyPassword(password, (await validHash()).replace('pbkdf2:', 'sha256:'))).toBe(false));
  it('rejeita formato vazio', async () => expect(await verifyPassword(password, '')).toBe(false));
  it('rejeita campos adicionais', async () => expect(await verifyPassword(password, `${await validHash()}:extra`)).toBe(false));
  it('rejeita hash truncado', async () => expect(await verifyPassword(password, (await validHash()).slice(0, -2))).toBe(false));
  it('rejeita salt truncado', async () => {
    const p = (await validHash()).split(':'); p[2] = p[2]!.slice(0, -2);
    expect(await verifyPassword(password, p.join(':'))).toBe(false);
  });
  it('rejeita hexadecimal invalido no salt', async () => {
    const p = (await validHash()).split(':'); p[2] = 'z' + p[2]!.slice(1);
    expect(await verifyPassword(password, p.join(':'))).toBe(false);
  });
  it('rejeita hexadecimal invalido no hash', async () => {
    const p = (await validHash()).split(':'); p[3] = 'g' + p[3]!.slice(1);
    expect(await verifyPassword(password, p.join(':'))).toBe(false);
  });
  it.each(['0', '-1', '1.5', 'NaN', 'Infinity', '100000abc', '020000', '2000001', '999999999999'])('rejeita iteracoes invalidas: %s', async iterations => {
    const p = (await validHash()).split(':'); p[1] = iterations;
    expect(await verifyPassword(password, p.join(':'))).toBe(false);
  });
  it('executa derivacao ficticia sem erro', async () => expect(await spendDummyPasswordTime(password)).toBeUndefined());
});

describe('tokens e sessoes D1', () => {
  it('gera token com 256 bits codificados em hexadecimal', async () => {
    const token = await createSession(env.DB, 'usuario-teste');
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });
  it('gera tokens diferentes para sessoes distintas', async () => {
    const a = await createSession(env.DB, 'usuario-teste');
    const b = await createSession(env.DB, 'usuario-teste');
    expect(a).not.toBe(b);
  });
  it('armazena SHA-256 do token e nao o token original', async () => {
    const token = await createSession(env.DB, 'usuario-teste');
    const row = await env.DB.prepare('SELECT token_hash FROM sessions').first<{token_hash: string}>();
    expect(row?.token_hash).toBe(await sha256(token));
    expect(row?.token_hash).not.toBe(token);
  });
  it('associa token valido ao usuario', async () => {
    const token = await createSession(env.DB, 'usuario-teste');
    expect(await findUserIdByToken(env.DB, token)).toBe('usuario-teste');
  });
  it('rejeita token adulterado', async () => {
    const token = await createSession(env.DB, 'usuario-teste');
    const altered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a');
    expect(await findUserIdByToken(env.DB, altered)).toBeNull();
  });
  it('rejeita sessao expirada', async () => {
    const token = await createSession(env.DB, 'usuario-teste');
    await env.DB.prepare('UPDATE sessions SET expires_at = ?').bind('2000-01-01T00:00:00.000Z').run();
    expect(await findUserIdByToken(env.DB, token)).toBeNull();
  });
  it('revoga sessao ao excluir token', async () => {
    const token = await createSession(env.DB, 'usuario-teste');
    await deleteSession(env.DB, token);
    expect(await findUserIdByToken(env.DB, token)).toBeNull();
  });
  it('revoga apenas a sessao escolhida', async () => {
    const a = await createSession(env.DB, 'usuario-teste');
    const b = await createSession(env.DB, 'usuario-teste');
    await deleteSession(env.DB, a);
    expect(await findUserIdByToken(env.DB, a)).toBeNull();
    expect(await findUserIdByToken(env.DB, b)).toBe('usuario-teste');
  });
  it('define expiracao aproximadamente 30 dias a frente', async () => {
    const start = Date.now();
    await createSession(env.DB, 'usuario-teste');
    const end = Date.now();
    const row = await env.DB.prepare('SELECT expires_at FROM sessions').first<{expires_at: string}>();
    const expiry = Date.parse(row!.expires_at);
    const duration = 30 * 24 * 60 * 60 * 1000;
    expect(expiry).toBeGreaterThanOrEqual(start + duration);
    expect(expiry).toBeLessThanOrEqual(end + duration);
  });
  it('extrai token de Bearer valido', () => expect(readBearer('Bearer abc123')).toBe('abc123'));
  it('rejeita cabecalho ausente', () => expect(readBearer(undefined)).toBeNull());
  it('rejeita cabecalho sem Bearer', () => expect(readBearer('abc123')).toBeNull());
  it('rejeita Bearer vazio', () => expect(readBearer('Bearer  ')).toBeNull());
});
