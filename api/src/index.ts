import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';

const eventSchema = z.object({
	title: z.string().min(1),
	description: z.string().optional(),
	location: z.string().optional(),
	start_at: z.string().datetime({ local: true }),
	end_at: z.string().datetime({ local: true }).optional(),
});

const app = new Hono<{ Bindings: Env }>();
app.use('*', cors());

const USER_ID = 'user-1';

app.get('/events', async (c) => {
	// 1. Ler parâmetros
	const from = c.req.query('from');
	const to = c.req.query('to');

	// 2. Validar
	if (!from || !to) {
		return c.json({ error: 'user_id, from e to são obrigatórios' }, 400);
	}

	// 3. Consultar D1
	const { results, error } = await c.env.DB.prepare(
		'SELECT * FROM events WHERE user_id = ? AND start_at >= ? AND start_at < ? ORDER BY start_at',
	)
		.bind(USER_ID, from, to)
		.all();

	// 4. Devolver JSON
	return c.json(results);
});
app.post('/events', async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = eventSchema.safeParse(body);

	if (!parsed.success) {
		return c.json({ error: parsed.error.flatten() }, 400);
	}

	const data = parsed.data;
	const id = crypto.randomUUID();

	await c.env.DB.prepare('INSERT INTO events (id, user_id, title, description, location, start_at, end_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
		.bind(id, USER_ID, data.title, data.description ?? null, data.location ?? null, data.start_at, data.end_at ?? null)
		.run();

	return c.json({ id, ...data }, 201);
});

app.delete('/events/:id', async (c) => {
	const id = c.req.param('id');

	const result = await c.env.DB.prepare('DELETE FROM events WHERE id = ? AND user_id = ?').bind(id, USER_ID).run();

	if (result.meta.changes === 0) {
		return c.json({ error: 'Evento não encontrado' }, 404);
	}

	return c.body(null, 204);
});

app.put('/events/:id', async (c) => {
	const id = c.req.param('id');
	const body = await c.req.json().catch(() => null);
	const parsed = eventSchema.safeParse(body);

	if (!parsed.success) {
		return c.json({ error: parsed.error.flatten() }, 400);
	}

	const data = parsed.data;

	const result = await c.env.DB.prepare(
		'UPDATE events SET title = ?, description = ?, location = ?, start_at = ?, end_at = ? WHERE id = ? AND user_id = ?',
	)
		.bind(data.title, data.description ?? null, data.location ?? null, data.start_at, data.end_at ?? null, id, USER_ID)
		.run();

	if (result.meta.changes === 0) {
		return c.json({ error: 'Evento não encontrado' }, 404);
	}

	return c.json({ id, ...data });
});

app.onError((err, c) => {
	console.error(err);
	return c.json({ error: 'Erro interno' }, 500);
});

app.get('/', (c) => c.json({ name: 'calendario-api', status: 'ok' }))

export default app;

/*
O .catch(() => null) no c.req.json() cobre o caso de o corpo nem ser JSON válido. Sem ele, a rota estoura com erro 500. Com ele, o safeParse recebe null e devolve o 400.
Removi o type EventInput, porque parsed.data já vem tipado. Se um dia você passar os dados para uma função separada, aí sim type EventInput = z.infer<typeof eventSchema> volta a fazer sentido.
*/

/*

meta.changes diz quantas linhas foram afetadas. Se for 0, o evento não existe (ou não é do usuário), então 404.
204 significa sucesso sem corpo.
O PUT reaproveita o eventSchema, então a validação não duplica.

*/
