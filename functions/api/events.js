function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

function makeId() {
  return crypto.randomUUID()
}

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ error: 'Database is not configured yet.' }, 503)
  const { results } = await env.DB.prepare(`
    SELECT e.id, e.name, e.description, e.event_date AS eventDate, e.status,
      e.created_at AS createdAt, COUNT(DISTINCT en.id) AS entryCount,
      d.winner_name AS winnerName, d.drawn_at AS drawnAt
    FROM events e
    LEFT JOIN entries en ON en.event_id = e.id
    LEFT JOIN draws d ON d.event_id = e.id
    GROUP BY e.id
    ORDER BY CASE e.status WHEN 'open' THEN 0 WHEN 'closed' THEN 1 ELSE 2 END,
      CASE WHEN e.event_date IS NULL THEN 1 ELSE 0 END, e.event_date ASC, e.created_at DESC
  `).all()
  return json({ events: results })
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'Database is not configured yet.' }, 503)
  let body
  try { body = await request.json() } catch { return json({ error: 'Please send valid event details.' }, 400) }
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  const eventDate = typeof body.eventDate === 'string' && body.eventDate ? body.eventDate : null
  if (!name || name.length > 100) return json({ error: 'Event name must be between 1 and 100 characters.' }, 400)
  if (description.length > 300) return json({ error: 'Description must be 300 characters or fewer.' }, 400)
  const id = makeId()
  await env.DB.prepare('INSERT INTO events (id, name, description, event_date) VALUES (?, ?, ?, ?)')
    .bind(id, name, description, eventDate).run()
  return json({ event: { id, name, description, eventDate, status: 'open', entryCount: 0 } }, 201)
}
