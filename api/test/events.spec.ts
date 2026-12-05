import { describe, it, expect } from 'vitest';
import app from '../src/index';

// Banco falso: responde como o D1, sem acessar nada de verdade
const fakeDb = {
	prepare: () => ({
		bind: () => ({
			run: async () => ({ meta: { changes: 1 } }),
			all: async () => ({ results: [] }),
		}),
	}),
};
const env = { DB: fakeDb } as unknown as Env;

const post = (body: unknown) =>
	app.request(
		'/events',
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		},
		env,
	);

describe('GET /events', () => {
	it('devolve 400 sem from/to', async () => {
		const res = await app.request('/events', {}, env);
		expect(res.status).toBe(400);
	});

	it('devolve 200 e lista com from/to', async () => {
		const res = await app.request('/events?from=2026-12-01&to=2027-01-01', {}, env);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual([]);
	});
});

describe('POST /events', () => {
	it('devolve 400 sem title', async () => {
		const res = await post({ start_at: '2026-12-25T20:00:00' });
		expect(res.status).toBe(400);
	});

	it('devolve 201 com evento válido', async () => {
		const res = await post({ title: 'Show', start_at: '2026-12-25T20:00:00' });
		expect(res.status).toBe(201);
		const data = (await res.json()) as { id: string; title: string };
		expect(data.title).toBe('Show');
		expect(data.id).toBeTruthy();
	});

	it('devolve 400 com start_at inválido', async () => {
		const res = await post({ title: 'Show', start_at: 'amanha' });
		expect(res.status).toBe(400);
	});

	it('devolve 400 se o corpo não for JSON', async () => {
		const res = await app.request('/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'abc' }, env);
		expect(res.status).toBe(400);
	});
});

describe('DELETE /events/:id', () => {
	it('devolve 204 quando o evento existe', async () => {
		const res = await app.request('/events/abc', { method: 'DELETE' }, env);
		expect(res.status).toBe(204);
	});

	it('devolve 404 quando o evento não existe', async () => {
		const dbSemLinhas = {
			prepare: () => ({ bind: () => ({ run: async () => ({ meta: { changes: 0 } }) }) }),
		};
		const res = await app.request('/events/abc', { method: 'DELETE' }, { DB: dbSemLinhas } as unknown as Env);
		expect(res.status).toBe(404);
	});
});
