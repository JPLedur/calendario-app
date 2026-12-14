import { beforeEach, describe, expect, it } from 'vitest';
import { app, authed, env, register, resetDb } from './db';

beforeEach(resetDb);

const range = '/events?from=2026-12-01&to=2027-01-01';
const validEvent = { title: 'Evento A', start_at: '2026-12-20T10:00:00' };

type CreatedEvent = { id: string; title: string };
async function account(email: string) {
  const result = await register(email);
  expect(result.res.status).toBe(201);
  expect(result.token).toBeTruthy();
  return { token: result.token, id: result.user.id };
}
async function create(token: string, data: unknown = validEvent) {
  const res = await app.request('/events', authed(token, 'POST', data), env);
  expect(res.status).toBe(201);
  return (await res.json()) as CreatedEvent;
}
async function list(token: string) {
  const res = await app.request(range, authed(token, 'GET'), env);
  expect(res.status).toBe(200);
  return (await res.json()) as CreatedEvent[];
}

// 8 novos testes de autenticacao e sessao.
describe('seguranca adicional de autenticacao', () => {
  it('rejeita token aleatorio em /me', async () => {
    const res = await app.request('/me', authed('token-invalido-123', 'GET'), env);
    expect(res.status).toBe(401);
  });
  it('rejeita token aleatorio em /events', async () => {
    const res = await app.request(range, authed('token-invalido-123', 'GET'), env);
    expect(res.status).toBe(401);
  });
  it('rejeita Authorization Bearer vazio', async () => {
    const res = await app.request('/me', { headers: { Authorization: 'Bearer ' } }, env);
    expect(res.status).toBe(401);
  });
  it('rejeita Authorization sem Bearer', async () => {
    const { token } = await account('ana@example.com');
    const res = await app.request('/me', { headers: { Authorization: token } }, env);
    expect(res.status).toBe(401);
  });
  it('rejeita token adulterado', async () => {
    const { token } = await account('ana@example.com');
    const tampered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a');
    const res = await app.request('/me', authed(tampered, 'GET'), env);
    expect(res.status).toBe(401);
  });
  it('logout impede reutilizacao do token em /events', async () => {
    const { token } = await account('ana@example.com');
    const out = await app.request('/logout', authed(token, 'POST'), env);
    expect(out.status).toBe(204);
    const res = await app.request(range, authed(token, 'GET'), env);
    expect(res.status).toBe(401);
  });
  it('sessao expirada nao consulta /events', async () => {
    const { token } = await account('ana@example.com');
    await env.DB.prepare('UPDATE sessions SET expires_at = ?').bind('2000-01-01T00:00:00.000Z').run();
    const res = await app.request(range, authed(token, 'GET'), env);
    expect(res.status).toBe(401);
  });
  it('duas autenticacoes geram tokens diferentes', async () => {
    const { token: first } = await account('ana@example.com');
    const res = await app.request('/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ana@example.com', password: 'senha-segura' }),
    }, env);
    expect(res.status).toBe(200);
    const second = (await res.json()) as { token: string };
    expect(second.token).not.toBe(first);
  });
});

// 14 novos testes de rotas, integridade e isolamento.
describe('seguranca adicional de eventos', () => {
  it('GET sem from retorna 400', async () => {
    const { token } = await account('ana@example.com');
    const res = await app.request('/events?to=2027-01-01', authed(token, 'GET'), env);
    expect(res.status).toBe(400);
  });
  it('GET sem to retorna 400', async () => {
    const { token } = await account('ana@example.com');
    const res = await app.request('/events?from=2026-12-01', authed(token, 'GET'), env);
    expect(res.status).toBe(400);
  });
  it('POST com titulo vazio retorna 400', async () => {
    const { token } = await account('ana@example.com');
    const res = await app.request('/events', authed(token, 'POST', { ...validEvent, title: '' }), env);
    expect(res.status).toBe(400);
  });
  it('POST com start_at numerico retorna 400', async () => {
    const { token } = await account('ana@example.com');
    const res = await app.request('/events', authed(token, 'POST', { title: 'Teste', start_at: 123 }), env);
    expect(res.status).toBe(400);
  });
  it('POST com title numerico retorna 400', async () => {
    const { token } = await account('ana@example.com');
    const res = await app.request('/events', authed(token, 'POST', { ...validEvent, title: 123 }), env);
    expect(res.status).toBe(400);
  });
  it('POST com end_at invalido retorna 400', async () => {
    const { token } = await account('ana@example.com');
    const res = await app.request('/events', authed(token, 'POST', { ...validEvent, end_at: 'nao-data' }), env);
    expect(res.status).toBe(400);
  });
  it('POST sem token retorna 401', async () => {
    const res = await app.request('/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(validEvent) }, env);
    expect(res.status).toBe(401);
  });
  it('PUT sem token retorna 401', async () => {
    const res = await app.request('/events/qualquer-id', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(validEvent) }, env);
    expect(res.status).toBe(401);
  });
  it('DELETE sem token retorna 401', async () => {
    const res = await app.request('/events/qualquer-id', { method: 'DELETE' }, env);
    expect(res.status).toBe(401);
  });
  it('POST nao permite atribuir evento a outro usuario', async () => {
    const ana = await account('ana@example.com');
    const bruno = await account('bruno@example.com');
    const created = await create(bruno.token, { ...validEvent, user_id: ana.id });
    const row = await env.DB.prepare('SELECT user_id FROM events WHERE id = ?').bind(created.id).first<{ user_id: string }>();
    expect(row?.user_id).toBe(bruno.id);
  });
  it('PUT nao transfere propriedade para outro usuario', async () => {
    const ana = await account('ana@example.com');
    const bruno = await account('bruno@example.com');
    const created = await create(bruno.token);
    const res = await app.request(`/events/${created.id}`, authed(bruno.token, 'PUT', { ...validEvent, title: 'Editado', user_id: ana.id }), env);
    expect(res.status).toBe(200);
    const row = await env.DB.prepare('SELECT user_id FROM events WHERE id = ?').bind(created.id).first<{ user_id: string }>();
    expect(row?.user_id).toBe(bruno.id);
  });
  it('PUT de outra conta nao altera titulo no banco', async () => {
    const ana = await account('ana@example.com');
    const bruno = await account('bruno@example.com');
    const created = await create(ana.token);
    const res = await app.request(`/events/${created.id}`, authed(bruno.token, 'PUT', { ...validEvent, title: 'Invadido' }), env);
    expect(res.status).toBe(404);
    const row = await env.DB.prepare('SELECT title FROM events WHERE id = ?').bind(created.id).first<{ title: string }>();
    expect(row?.title).toBe('Evento A');
  });
  it('DELETE de outra conta preserva registro no banco', async () => {
    const ana = await account('ana@example.com');
    const bruno = await account('bruno@example.com');
    const created = await create(ana.token);
    const res = await app.request(`/events/${created.id}`, authed(bruno.token, 'DELETE'), env);
    expect(res.status).toBe(404);
    const row = await env.DB.prepare('SELECT id FROM events WHERE id = ?').bind(created.id).first<{ id: string }>();
    expect(row?.id).toBe(created.id);
  });
  it('duas contas criam eventos e cada uma lista apenas os seus', async () => {
    const ana = await account('ana@example.com');
    const bruno = await account('bruno@example.com');
    const [a, b] = await Promise.all([create(ana.token, { ...validEvent, title: 'A' }), create(bruno.token, { ...validEvent, title: 'B' })]);
    expect(a.id).not.toBe(b.id);
    const [listA, listB] = await Promise.all([list(ana.token), list(bruno.token)]);
    expect(listA.map(x => x.id)).toContain(a.id);
    expect(listA.map(x => x.id)).not.toContain(b.id);
    expect(listB.map(x => x.id)).toContain(b.id);
    expect(listB.map(x => x.id)).not.toContain(a.id);
  });
});
