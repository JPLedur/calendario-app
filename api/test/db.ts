import { env } from 'cloudflare:workers';
import app from '../src/index';

const STATEMENTS = [
	'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)',
	'CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)',
	'CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT, location TEXT, start_at TEXT NOT NULL, end_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)',
	'DELETE FROM sessions',
	'DELETE FROM events',
	'DELETE FROM users',
];

export async function resetDb() {
	for (const sql of STATEMENTS) await env.DB.prepare(sql).run();
}

type SessionBody = { token: string; user: { id: string; email: string } };

export async function register(email: string, password = 'senha-segura') {
	const res = await app.request(
		'/register',
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email, password }),
		},
		env,
	);
	const data = (await res.json()) as SessionBody & { error?: string };
	return { res, ...data };
}

export function authed(token: string, method: string, body?: unknown): RequestInit {
	const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
	if (body !== undefined) headers['Content-Type'] = 'application/json';
	return { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined };
}



export { app, env };

