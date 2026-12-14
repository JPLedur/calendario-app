import { beforeEach, describe, expect, it } from 'vitest';
import { app, authed, env, register, resetDb } from './db';

beforeEach(resetDb);

describe('POST /register', () => {
	it('cria a conta e devolve um token', async () => {
		const { res, token, user } = await register('Ana@Example.com');
		expect(res.status).toBe(201);
		expect(token).toBeTruthy();
		expect(user).toEqual({ id: expect.any(String), email: 'ana@example.com' });
		expect(JSON.stringify({ token, user })).not.toContain('senha');
	});

	it('devolve 409 quando o e-mail já existe', async () => {
		await register('ana@example.com');
		const { res, error } = await register('Ana@example.com');
		expect(res.status).toBe(409);
		expect(error).toBe('E-mail já cadastrado');
	});

	it('devolve 400 com senha curta', async () => {
		const { res } = await register('ana@example.com', 'curta');
		expect(res.status).toBe(400);
	});

	it('devolve 400 com e-mail inválido', async () => {
		const { res } = await register('nao-e-email');
		expect(res.status).toBe(400);
	});
});

describe('POST /login', () => {
	it('entra com o mesmo e-mail em outro caixa', async () => {
		await register('ana@example.com');
		const res = await app.request(
			'/login',
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: 'ANA@example.com', password: 'senha-segura' }),
			},
			env,
		);
		expect(res.status).toBe(200);
		const data = (await res.json()) as { token: string; user: { email: string } };
		expect(data.token).toBeTruthy();
		expect(data.user.email).toBe('ana@example.com');
	});

	it('devolve 401 com senha errada', async () => {
		await register('ana@example.com');
		const res = await app.request(
			'/login',
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: 'ana@example.com', password: 'senha-errada' }),
			},
			env,
		);
		expect(res.status).toBe(401);
	});

	it('devolve 401 quando o e-mail não existe', async () => {
		const res = await app.request(
			'/login',
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: 'ninguem@example.com', password: 'senha-segura' }),
			},
			env,
		);
		expect(res.status).toBe(401);
	});
});

describe('sessão', () => {
	it('GET /me devolve o usuário do token', async () => {
		const { token } = await register('ana@example.com');
		const res = await app.request('/me', authed(token, 'GET'), env);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ email: 'ana@example.com' });
	});

	it('recusa pedido sem token', async () => {
		const res = await app.request('/me', {}, env);
		expect(res.status).toBe(401);
	});

	it('logout invalida o token', async () => {
		const { token } = await register('ana@example.com');
		const out = await app.request('/logout', authed(token, 'POST'), env);
		expect(out.status).toBe(204);
		const me = await app.request('/me', authed(token, 'GET'), env);
		expect(me.status).toBe(401);
	});

	it('recusa sessão vencida', async () => {
		const { token } = await register('ana@example.com');
		await env.DB.prepare('UPDATE sessions SET expires_at = ?').bind('2000-01-01T00:00:00.000Z').run();
		const res = await app.request('/me', authed(token, 'GET'), env);
		expect(res.status).toBe(401);
	});
});
