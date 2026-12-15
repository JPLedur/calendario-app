import { beforeEach, describe, expect, it } from 'vitest';
import { app, authed, env, register, resetDb } from './db';

beforeEach(resetDb);

const valid = { title: 'Evento válido', start_at: '2026-12-20T10:00:00', end_at: '2026-12-20T11:00:00' };
async function token() {
  const account = await register('validacao@example.com');
  expect(account.res.status).toBe(201);
  return account.token;
}
async function getEvents(authToken: string, from: string, to: string) {
  return app.request(`/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, authed(authToken, 'GET'), env);
}
async function postEvent(authToken: string, body: unknown) {
  return app.request('/events', authed(authToken, 'POST', body), env);
}

describe('validacao de datas e limites', () => {
  it('V01: rejeita from com dia inexistente', async () => {
    expect((await getEvents(await token(), '2026-02-30', '2026-03-31')).status).toBe(400);
  });
  it('V02: rejeita to com mes inexistente', async () => {
    expect((await getEvents(await token(), '2026-01-01', '2026-13-01')).status).toBe(400);
  });
  it('V03: rejeita intervalo invertido', async () => {
    expect((await getEvents(await token(), '2026-12-31', '2026-12-01')).status).toBe(400);
  });
  it('V04: rejeita intervalo com datas iguais', async () => {
    expect((await getEvents(await token(), '2026-12-01', '2026-12-01')).status).toBe(400);
  });
  it('V06: rejeita titulo com 151 caracteres', async () => {
    expect((await postEvent(await token(), { ...valid, title: 'T'.repeat(151) })).status).toBe(400);
  });
  it('V07: rejeita descricao com 2001 caracteres', async () => {
    expect((await postEvent(await token(), { ...valid, description: 'D'.repeat(2001) })).status).toBe(400);
  });
  it('V08: rejeita local com 201 caracteres', async () => {
    expect((await postEvent(await token(), { ...valid, location: 'L'.repeat(201) })).status).toBe(400);
  });
  it('V09: rejeita end_at anterior a start_at', async () => {
    expect((await postEvent(await token(), { ...valid, end_at: '2026-12-20T09:59:59' })).status).toBe(400);
  });
  it('aceita valores exatamente nos limites permitidos', async () => {
    const res = await postEvent(await token(), {
      ...valid, title: 'T'.repeat(150), description: 'D'.repeat(2000), location: 'L'.repeat(200),
    });
    expect(res.status).toBe(201);
  });
  it('aceita end_at igual a start_at conforme regra atual', async () => {
    expect((await postEvent(await token(), { ...valid, end_at: valid.start_at })).status).toBe(201);
  });
});
