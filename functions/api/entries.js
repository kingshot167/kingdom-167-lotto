function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: 'Database is not configured yet.' }, 503)
  const eventId = new URL(request.url).searchParams.get('eventId')
  if (!eventId) return json({ error: 'An event is required.' }, 400)
  const event = await env.DB.prepare('SELECT id, status FROM events WHERE id = ?').bind(eventId).first()
  if (!event) return json({ error: 'Event not found.' }, 404)
  const { results } = await env.DB.prepare('SELECT id, name, created_at AS createdAt FROM entries WHERE event_id = ? ORDER BY created_at ASC')
    .bind(eventId).all()
  return json({ entries: results })
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'Database is not configured yet.' }, 503)
  let body
  try { body = await request.json() } catch { return json({ error: 'Please send a valid name.' }, 400) }
  const eventId = typeof body.eventId === 'string' ? body.eventId : ''
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!eventId || !name || name.length > 60) return json({ error: 'Enter a name of 1 to 60 characters.' }, 400)
  const event = await env.DB.prepare('SELECT id, status FROM events WHERE id = ?').bind(eventId).first()
  if (!event) return json({ error: 'Event not found.' }, 404)
  if (event.status !== 'open') return json({ error: 'Sign-ups for this event are closed.' }, 409)
  const existing = await env.DB.prepare('SELECT id FROM entries WHERE event_id = ? AND name = ? COLLATE NOCASE')
    .bind(eventId, name).first()
  if (existing) return json({ error: 'That name is already registered for this event.' }, 409)
  const id = crypto.randomUUID()
  await env.DB.prepare('INSERT INTO entries (id, event_id, name) VALUES (?, ?, ?)').bind(id, eventId, name).run()
  return json({ entry: { id, name } }, 201)
}
