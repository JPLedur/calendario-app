import { beforeEach, describe, expect, it } from 'vitest';
import { app, authed, env, register, resetDb } from './db';

beforeEach(resetDb);

const event = { title: 'Show', start_at: '2026-12-25T20:00:00' };

async function tokenOf(email: string) {
	const { token } = await register(email);
	return token;
}

describe('GET /events', () => {
	it('devolve 401 sem token', async () => {
		const res = await app.request('/events?from=2026-12-01&to=2027-01-01', {}, env);
		expect(res.status).toBe(401);
	});

	it('devolve 400 sem from/to', async () => {
		const token = await tokenOf('ana@example.com');
		const res = await app.request('/events', authed(token, 'GET'), env);
		expect(res.status).toBe(400);
	});

	it('devolve 200 e lista com from/to', async () => {
		const token = await tokenOf('ana@example.com');
		const res = await app.request('/events?from=2026-12-01&to=2027-01-01', authed(token, 'GET'), env);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual([]);
	});
});

describe('POST /events', () => {
	it('devolve 400 sem title', async () => {
		const token = await tokenOf('ana@example.com');
		const res = await app.request('/events', authed(token, 'POST', { start_at: '2026-12-25T20:00:00' }), env);
		expect(res.status).toBe(400);
	});

	it('devolve 201 com evento válido', async () => {
		const token = await tokenOf('ana@example.com');
		const res = await app.request('/events', authed(token, 'POST', event), env);
		expect(res.status).toBe(201);
		const data = (await res.json()) as { id: string; title: string };
		expect(data.title).toBe('Show');
		expect(data.id).toBeTruthy();
	});

	it('devolve 400 com start_at inválido', async () => {
		const token = await tokenOf('ana@example.com');
		const res = await app.request('/events', authed(token, 'POST', { title: 'Show', start_at: 'amanha' }), env);
		expect(res.status).toBe(400);
	});

	it('devolve 400 se o corpo não for JSON', async () => {
		const token = await tokenOf('ana@example.com');
		const res = await app.request(
			'/events',
			{ method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: 'abc' },
			env,
		);
		expect(res.status).toBe(400);
	});
});

describe('isolamento entre contas', () => {
	it('uma conta não vê nem apaga o evento da outra', async () => {
		const ana = await tokenOf('ana@example.com');
		const bruno = await tokenOf('bruno@example.com');

		const created = await app.request('/events', authed(ana, 'POST', event), env);
		const { id } = (await created.json()) as { id: string };

		const list = await app.request('/events?from=2026-12-01&to=2027-01-01', authed(bruno, 'GET'), env);
		expect(await list.json()).toEqual([]);

		const removed = await app.request(`/events/${id}`, authed(bruno, 'DELETE'), env);
		expect(removed.status).toBe(404);

		const anaList = await app.request('/events?from=2026-12-01&to=2027-01-01', authed(ana, 'GET'), env);
		expect(await anaList.json()).toHaveLength(1);
	});

	it('não altera evento de outra conta', async () => {
		const ana = await tokenOf('ana@example.com');
		const bruno = await tokenOf('bruno@example.com');
		const created = await app.request('/events', authed(ana, 'POST', event), env);
		const { id } = (await created.json()) as { id: string };

		const res = await app.request(`/events/${id}`, authed(bruno, 'PUT', { title: 'Invadido', start_at: '2026-12-25T21:00:00' }), env);
		expect(res.status).toBe(404);
	});
});

describe('DELETE /events/:id', () => {
	it('devolve 204 quando o evento existe', async () => {
		const token = await tokenOf('ana@example.com');
		const created = await app.request('/events', authed(token, 'POST', event), env);
		const { id } = (await created.json()) as { id: string };
		const res = await app.request(`/events/${id}`, authed(token, 'DELETE'), env);
		expect(res.status).toBe(204);
	});

	it('devolve 404 quando o evento não existe', async () => {
		const token = await tokenOf('ana@example.com');
		const res = await app.request('/events/abc', authed(token, 'DELETE'), env);
		expect(res.status).toBe(404);
	});
});

describe('PUT /events/:id', () => {
	it('substitui o evento do próprio usuário', async () => {
		const token = await tokenOf('ana@example.com');
		const created = await app.request('/events', authed(token, 'POST', event), env);
		const { id } = (await created.json()) as { id: string };
		const res = await app.request(`/events/${id}`, authed(token, 'PUT', { title: 'Consulta', start_at: '2026-12-26T09:00:00' }), env);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ id, title: 'Consulta' });
	});
});
