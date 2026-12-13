function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'Database is not configured yet.' }, 503)
  let body
  try { body = await request.json() } catch { return json({ error: 'An event is required.' }, 400) }
  const eventId = typeof body.eventId === 'string' ? body.eventId : ''
  const event = await env.DB.prepare('SELECT id, status FROM events WHERE id = ?').bind(eventId).first()
  if (!event) return json({ error: 'Event not found.' }, 404)
  if (event.status === 'drawn') return json({ error: 'A winner has already been drawn for this event.' }, 409)
  const winner = await env.DB.prepare('SELECT id, name FROM entries WHERE event_id = ? ORDER BY RANDOM() LIMIT 1')
    .bind(eventId).first()
  if (!winner) return json({ error: 'Add at least one entry before drawing a winner.' }, 400)
  const drawId = crypto.randomUUID()
  const batch = await env.DB.batch([
    env.DB.prepare('INSERT INTO draws (id, event_id, winner_entry_id, winner_name) VALUES (?, ?, ?, ?)')
      .bind(drawId, eventId, winner.id, winner.name),
    env.DB.prepare("UPDATE events SET status = 'drawn' WHERE id = ? AND status != 'drawn'").bind(eventId),
  ])
  if (batch[1].meta.changes !== 1) return json({ error: 'A winner has already been drawn for this event.' }, 409)
  const draw = await env.DB.prepare('SELECT id, winner_name AS winnerName, drawn_at AS drawnAt FROM draws WHERE id = ?')
    .bind(drawId).first()
  return json({ draw })
}
