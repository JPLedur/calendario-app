import { Hono } from 'hono'

const app = new Hono<{ Bindings: Env }>()

const USER_ID = 'user-1'

app.get('/events', async (c) => {
  // 1. Ler parâmetros
  const from   = c.req.query('from')
  const to     = c.req.query('to')

  // 2. Validar
  if (!from || !to) {
    return c.json({ error: 'user_id, from e to são obrigatórios' }, 400)
  }

  // 3. Consultar D1
  const { results, error } = await c.env.DB.prepare(
    'SELECT * FROM events WHERE user_id = ? AND start_at >= ? AND start_at < ? ORDER BY start_at'
  )
    .bind(USER_ID, from, to)
    .all()

  // 4. Devolver JSON
  return c.json(results)
})

export default app   