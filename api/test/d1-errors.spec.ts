import { beforeEach, describe, expect, it } from 'vitest';
import { app, authed, env, register, resetDb } from './db';

beforeEach(resetDb);

const range = '/events?from=2026-12-01&to=2027-01-01';
const event = { title: 'Teste de falha D1', start_at: '2026-12-20T10:00:00' };

async function createTestUser(): Promise<string> {
  const result = await register('d1-test@example.com');
  expect(result.res.status).toBe(201);
  expect(result.token).toBeTruthy();
  return result.token;
}

async function createTestEvent(token: string): Promise<string> {
  const response = await app.request('/events', authed(token, 'POST', event), env);
  expect(response.status).toBe(201);
  const { id } = (await response.json()) as { id: string };
  expect(id).toBeTruthy();
  return id;
}

// Falha somente nas consultas que correspondem ao padrao; a autenticacao usa o D1 real de teste.
// O callback permite comprovar que a falha esperada foi realmente injetada.
function withD1Failure(
  sqlPattern: RegExp,
  onFailure?: () => void,
  errorMessage = 'Falha simulada no D1',
): typeof env {
  const failingDb = new Proxy(env.DB, {
    get(target, property, receiver) {
      if (property === 'prepare') {
        return (sql: string) => {
          if (sqlPattern.test(sql)) {
            onFailure?.();
            throw new Error(errorMessage);
          }
          return target.prepare(sql);
        };
      }
      return Reflect.get(target, property, receiver);
    },
  });
  return { ...env, DB: failingDb };
}

async function expectInternalError(response: Response): Promise<void> {
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'Erro interno' });
}

describe('Falhas do Cloudflare D1', () => {
  it('D01: retorna 500 quando a consulta falha', async () => {
    const token = await createTestUser();
    let failureTriggered = false;
    const failingEnv = withD1Failure(/SELECT\s+\*\s+FROM\s+events/i, () => {
      failureTriggered = true;
    });

    const response = await app.request(range, authed(token, 'GET'), failingEnv);
    expect(failureTriggered).toBe(true);
    await expectInternalError(response);
  });

  it('D02: retorna 500 quando o INSERT falha e nao grava o evento', async () => {
    const token = await createTestUser();
    let failureTriggered = false;
    const failingEnv = withD1Failure(/INSERT\s+INTO\s+events/i, () => {
      failureTriggered = true;
    });

    const response = await app.request('/events', authed(token, 'POST', event), failingEnv);
    expect(failureTriggered).toBe(true);
    await expectInternalError(response);
    const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM events').first<{ total: number }>();
    expect(row?.total).toBe(0);
  });

  it('D03: retorna 500 quando o UPDATE falha e preserva o evento', async () => {
    const token = await createTestUser();
    const id = await createTestEvent(token);
    let failureTriggered = false;
    const failingEnv = withD1Failure(/UPDATE\s+events/i, () => {
      failureTriggered = true;
    });

    const response = await app.request(
      `/events/${id}`,
      authed(token, 'PUT', { ...event, title: 'Evento alterado' }),
      failingEnv,
    );
    expect(failureTriggered).toBe(true);
    await expectInternalError(response);
    const row = await env.DB.prepare('SELECT title FROM events WHERE id = ?')
      .bind(id).first<{ title: string }>();
    expect(row?.title).toBe(event.title);
  });

  it('D04: retorna 500 quando o DELETE falha e preserva o evento', async () => {
    const token = await createTestUser();
    const id = await createTestEvent(token);
    let failureTriggered = false;
    const failingEnv = withD1Failure(/DELETE\s+FROM\s+events/i, () => {
      failureTriggered = true;
    });

    const response = await app.request(`/events/${id}`, authed(token, 'DELETE'), failingEnv);
    expect(failureTriggered).toBe(true);
    await expectInternalError(response);
    const row = await env.DB.prepare('SELECT id FROM events WHERE id = ?')
      .bind(id).first<{ id: string }>();
    expect(row?.id).toBe(id);
  });

  it('D05: nao expoe detalhes SQL na resposta HTTP', async () => {
    const token = await createTestUser();
    let failureTriggered = false;
    const sensitiveMessage = 'SQLITE_ERROR: no such table: events - SELECT * FROM events';
    const failingEnv = withD1Failure(
      /SELECT\s+\*\s+FROM\s+events/i,
      () => { failureTriggered = true; },
      sensitiveMessage,
    );

    const response = await app.request(range, authed(token, 'GET'), failingEnv);
    expect(failureTriggered).toBe(true);
    await expectInternalError(response);
  });

  it('D06: banco normal continua funcionando depois da falha simulada', async () => {
    const token = await createTestUser();
    let failureTriggered = false;
    const failingEnv = withD1Failure(/SELECT\s+\*\s+FROM\s+events/i, () => {
      failureTriggered = true;
    });

    const failed = await app.request(range, authed(token, 'GET'), failingEnv);
    expect(failureTriggered).toBe(true);
    await expectInternalError(failed);

    const normal = await app.request(range, authed(token, 'GET'), env);
    expect(normal.status).toBe(200);
    expect(await normal.json()).toEqual([]);
  });
});
