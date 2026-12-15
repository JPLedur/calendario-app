import { Hono, type MiddlewareHandler } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { createSession, deleteSession, findUserIdByToken, hashPassword, readBearer, spendDummyPasswordTime, verifyPassword } from './auth';

const eventSchema = z.object({
	title: z.string().trim().min(1).max(150),
  
	description: z.string().max(2000).optional(),
  
	location: z.string().max(200).optional(),
  
	start_at: z.string().datetime({ local: true }),
  
	end_at: z.string().datetime({ local: true }).optional(),
  }).refine(
	(data) => {
	  if (!data.end_at) return true;
  
	  return data.end_at >= data.start_at;
	},
	{
	  message: 'A data de término deve ser igual ou posterior à data de início',
	  path: ['end_at'],
	}
  );

  const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number);

    const date = new Date(Date.UTC(year, month - 1, day));

    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() + 1 === month &&
      date.getUTCDate() === day
    );
  }, 'Data inválida');

  const querySchema = z
  .object({
    from: dateSchema,
    to: dateSchema,
  })
  .refine((data) => data.from < data.to, {
    message: 'A data inicial deve ser anterior à data final',
    path: ['to'],
  });

type Credentials = { email: string; password: string };

function parseCredentials(body: unknown): Credentials | { error: string } {
	if (!body || typeof body !== 'object') return { error: 'Corpo inválido' };
	const record = body as Record<string, unknown>;
	const email = typeof record.email === 'string' ? record.email.trim().toLowerCase() : '';
	const password = typeof record.password === 'string' ? record.password : '';
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'E-mail inválido' };
	if (password.length < 8) return { error: 'A senha precisa ter pelo menos 8 caracteres' };
	if (password.length > 200) return { error: 'A senha pode ter no máximo 200 caracteres' };
	return { email, password };
}

function isCredentials(value: Credentials | { error: string }): value is Credentials {
	return 'email' in value;
}

type AppEnv = { Bindings: Env; Variables: { userId: string; token: string } };

const app = new Hono<AppEnv>();
app.use('*', cors());

const attachUser: MiddlewareHandler<AppEnv> = async (c, next) => {
	const token = readBearer(c.req.header('Authorization'));
	if (!token) return c.json({ error: 'Não autenticado' }, 401);
	const userId = await findUserIdByToken(c.env.DB, token);
	if (!userId) return c.json({ error: 'Não autenticado' }, 401);
	c.set('userId', userId);
	c.set('token', token);
	await next();
};

app.use('/events', attachUser);
app.use('/events/*', attachUser);
app.use('/me', attachUser);
app.use('/logout', attachUser);

app.post('/register', async (c) => {
	const parsed = parseCredentials(
	  await c.req.json().catch(() => null)
	);
  
	if (!isCredentials(parsed)) {
	  return c.json({ error: parsed.error }, 400);
	}
  
	const existing = await c.env.DB
	  .prepare('SELECT id FROM users WHERE email = ?')
	  .bind(parsed.email)
	  .first();
  
	if (existing) {
	  return c.json(
		{ error: 'E-mail já cadastrado' },
		409
	  );
	}
  
	// Gerar os dados antes de executar o INSERT.
	const id = crypto.randomUUID();
	const passwordHash = await hashPassword(parsed.password);
  
	try {
	  const result = await c.env.DB
		.prepare(
		  'INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)'
		)
		.bind(id, parsed.email, passwordHash)
		.run();
  
	  if (!result.success) {
		throw new Error('Falha ao criar usuário no D1');
	  }
	} catch (err) {
	  if (String(err).includes('UNIQUE')) {
		return c.json(
		  { error: 'E-mail já cadastrado' },
		  409
		);
	  }
  
	  throw err;
	}
  
	const token = await createSession(c.env.DB, id);
  
	return c.json(
	  {
		token,
		user: {
		  id,
		  email: parsed.email,
		},
	  },
	  201
	);
  });

app.post('/login', async (c) => {
	const parsed = parseCredentials(await c.req.json().catch(() => null));
	if (!isCredentials(parsed)) return c.json({ error: parsed.error }, 400);

	

	const user = await c.env.DB.prepare('SELECT id, password_hash FROM users WHERE email = ?').bind(parsed.email).first<{ id: string; password_hash: string }>();
	if (!user) {
		await spendDummyPasswordTime(parsed.password);
		return c.json({ error: 'E-mail ou senha inválidos' }, 401);
	}
	if (!(await verifyPassword(parsed.password, user.password_hash))) {
		return c.json({ error: 'E-mail ou senha inválidos' }, 401);
	}

	const token = await createSession(c.env.DB, user.id);
	return c.json({ token, user: { id: user.id, email: parsed.email } });
});

app.post('/logout', async (c) => {
	await deleteSession(c.env.DB, c.get('token'));
	return c.body(null, 204);
});

app.get('/me', async (c) => {
	const user = await c.env.DB.prepare('SELECT id, email FROM users WHERE id = ?').bind(c.get('userId')).first<{ id: string; email: string }>();
	if (!user) return c.json({ error: 'Não autenticado' }, 401);
	return c.json(user);
});

app.get('/events', async (c) => {
	const parsed = querySchema.safeParse({
	  from: c.req.query('from'),
	  to: c.req.query('to'),
	});
  
	if (!parsed.success) {
	  return c.json(
		{ error: parsed.error.flatten() },
		400
	  );
	}
  
	const { from, to } = parsed.data;
	const userId = c.get('userId');
  
	try {
	  const result = await c.env.DB.prepare(
		`SELECT *
		 FROM events
		 WHERE user_id = ?
		   AND start_at >= ?
		   AND start_at < ?
		 ORDER BY start_at`
	  )
		.bind(userId, from, to)
		.all();
  
	  if (!result.success) {
		throw new Error('Falha na consulta ao D1');
	  }
  
	  return c.json(result.results);
	} catch (error) {
	  console.error('Erro ao consultar eventos:', error);
  
	  return c.json(
		{ error: 'Erro interno' },
		500
	  );
	}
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
		.bind(id, c.get('userId'), data.title, data.description ?? null, data.location ?? null, data.start_at, data.end_at ?? null)
		.run();

	return c.json({ id, ...data }, 201);
});

app.delete('/events/:id', async (c) => {
	const id = c.req.param('id');

	const result = await c.env.DB.prepare('DELETE FROM events WHERE id = ? AND user_id = ?').bind(id, c.get('userId')).run();

	if (!result.success) {
		throw new Error('Falha na consulta ao D1');
	}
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
		.bind(data.title, data.description ?? null, data.location ?? null, data.start_at, data.end_at ?? null, id, c.get('userId'))
		.run();
		if (!result.success) {
			throw new Error('Falha na consulta ao D1');
		  }	

	if (result.meta.changes === 0) {
		return c.json({ error: 'Evento não encontrado' }, 404);
	}

	return c.json({ id, ...data });
});

app.onError((err, c) => {
	console.error(err);
	return c.json({ error: 'Erro interno' }, 500);
});

app.get('/', (c) => c.json({ name: 'calendario-api', status: 'ok' }));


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
