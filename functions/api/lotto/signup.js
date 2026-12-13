function json(data, status = 200) { return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } }) }
const anchor = Date.UTC(2026, 11, 7)
const cycleLength = 14 * 86400000
function currentCycleIndex() { return Math.floor((Date.now() - anchor) / cycleLength) }
export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'D1 binding DB is not configured.' }, 503)
  let body
  try { body = await request.json() } catch { return json({ error: 'Invalid sign-up.' }, 400) }
  const cycle = Number(body.cycle)
  const governorId = typeof body.governorId === 'string' ? body.governorId.trim() : ''
  if (!Number.isInteger(cycle) || !/^\\d{1,20}$/.test(governorId)) return json({ error: 'Choose a player from the Kingdom 167 directory.' }, 400)
  if (cycle !== currentCycleIndex()) return json({ error: 'Sign-ups are only open for the current cycle. Refresh and try again.' }, 409)
  const player = await env.DB.prepare(`SELECT governor_id AS governorId, nick_name AS name, avatar_url AS avatarUrl,
    alliance_abbr AS alliance FROM kingdom_players WHERE governor_id = ? AND kingdom_id = ? AND active = 1`).bind(governorId, 167).first()
  if (!player) return json({ error: 'That player is not in the current Kingdom 167 directory. Refresh the player list and try again.' }, 404)
  const hasDrawn = await env.DB.prepare('SELECT 1 FROM player_lotto_picks WHERE cycle_index = ? LIMIT 1').bind(cycle + 1).first()
  if (hasDrawn) return json({ error: 'The next cycle has already been drawn. Sign-ups are closed.' }, 409)
  try {
    await env.DB.prepare(`INSERT INTO player_cycle_signups
      (cycle_index, governor_id, nick_name_snapshot, avatar_url_snapshot, alliance_snapshot)
      VALUES (?, ?, ?, ?, ?)`).bind(cycle, player.governorId, player.name, player.avatarUrl, player.alliance).run()
  } catch (error) {
    if (String(error).includes('UNIQUE')) return json({ error: 'That player is already signed up for this cycle.' }, 409)
    throw error
  }
  return json({ signup: player }, 201)
}
export async function onRequestDelete({ request, env }) {
  if (!env.DB) return json({ error: 'D1 binding DB is not configured.' }, 503)
  let body
  try { body = await request.json() } catch { return json({ error: 'Invalid removal request.' }, 400) }
  const cycle = Number(body.cycle)
  const governorId = typeof body.governorId === 'string' ? body.governorId.trim() : ''
  if (!/^\\d{1,20}$/.test(governorId) || cycle !== currentCycleIndex()) return json({ error: 'Invalid sign-up removal.' }, 400)
  const hasDrawn = await env.DB.prepare('SELECT 1 FROM player_lotto_picks WHERE cycle_index = ? LIMIT 1').bind(cycle + 1).first()
  if (hasDrawn) return json({ error: 'Sign-ups are closed because the next cycle has already been drawn.' }, 409)
  await env.DB.prepare('DELETE FROM player_cycle_signups WHERE cycle_index = ? AND governor_id = ?').bind(cycle, governorId).run()
  return json({ removed: governorId })
}

