function json(data, status = 200) { return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } }) }
const alliances = ['TNW', 'ONE', 'RYL', 'JUS', 'ITA']
const anchor = Date.UTC(2026, 11, 7)
const cycleLength = 14 * 86400000
function currentCycleIndex() { return Math.floor((Date.now() - anchor) / cycleLength) }

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'D1 binding DB is not configured.' }, 503)
  let body
  try { body = await request.json() } catch { return json({ error: 'Invalid sign-up.' }, 400) }
  const cycle = Number(body.cycle)
  const ign = typeof body.ign === 'string' ? body.ign.trim() : ''
  const alliance = typeof body.alliance === 'string' ? body.alliance.trim().toUpperCase() : ''
  if (!Number.isInteger(cycle) || !ign || ign.length > 40 || !alliances.includes(alliance)) return json({ error: 'Enter an in-game name and choose a valid alliance.' }, 400)
  if (cycle !== currentCycleIndex()) return json({ error: 'Sign-ups are only open for the current cycle. Refresh and try again.' }, 409)
  const hasDrawn = await env.DB.prepare('SELECT 1 FROM lotto_picks WHERE cycle_index = ? LIMIT 1').bind(cycle + 1).first()
  if (hasDrawn) return json({ error: 'The next cycle has already been drawn. Sign-ups are closed.' }, 409)
  try {
    await env.DB.prepare('INSERT INTO cycle_signups (cycle_index, ign, alliance) VALUES (?, ?, ?)').bind(cycle, ign, alliance).run()
  } catch (error) {
    if (String(error).includes('UNIQUE')) return json({ error: 'That name is already signed up for this cycle.' }, 409)
    throw error
  }
  return json({ signup: { ign, alliance } }, 201)
}

export async function onRequestDelete({ request, env }) {
  if (!env.DB) return json({ error: 'D1 binding DB is not configured.' }, 503)
  let body
  try { body = await request.json() } catch { return json({ error: 'Invalid removal request.' }, 400) }
  const cycle = Number(body.cycle)
  const ign = typeof body.ign === 'string' ? body.ign.trim() : ''
  if (!ign || cycle !== currentCycleIndex()) return json({ error: 'Invalid sign-up removal.' }, 400)
  await env.DB.prepare('DELETE FROM cycle_signups WHERE cycle_index = ? AND ign = ? COLLATE NOCASE').bind(cycle, ign).run()
  return json({ removed: ign })
}
