function json(data, status = 200) { return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } }) }
const ROTATION = [
  { id: 'armament-1', label: 'Armament Competition 1' },
  { id: 'officer-1', label: 'Officer Project 1' },
  { id: 'armament-2', label: 'Armament Competition 2' },
  { id: 'officer-2', label: 'Officer Project 2' },
]
const anchor = Date.UTC(2026, 11, 7)
const day = 86400000
const cycleLength = 14 * day
const picksPerEvent = 10
const cooldownEvents = 2
function secureShuffle(items) {
  const result = [...items]
  const max = 0x100000000
  const bytes = new Uint32Array(1)
  for (let i = result.length - 1; i > 0; i--) {
    const limit = max - (max % (i + 1))
    let value
    do { crypto.getRandomValues(bytes); value = bytes[0] } while (value >= limit)
    const j = value % (i + 1)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
function lastSequence(history, governorId) {
  let last = -99
  for (const pick of history) if (pick.governor_id === governorId && pick.seq > last) last = pick.seq
  return last
}
export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'D1 binding DB is not configured.' }, 503)
  let body
  try { body = await request.json() } catch { return json({ error: 'Invalid draw request.' }, 400) }
  const targetCycle = Number(body.targetCycle)
  const redraw = body.redraw === true
  const currentCycle = Math.floor((Date.now() - anchor) / cycleLength)
  if (!Number.isInteger(targetCycle) || targetCycle !== currentCycle + 1) return json({ error: 'The requested draw is not for the next cycle. Refresh and try again.' }, 409)
  const unlockAt = anchor + currentCycle * cycleLength + 8 * day
  if (Date.now() < unlockAt) return json({ error: 'The lotto unlocks at the end of Officer Project 2.' }, 403)
  const existing = await env.DB.prepare('SELECT 1 FROM player_lotto_picks WHERE cycle_index = ? LIMIT 1').bind(targetCycle).first()
  if (existing && !redraw) return json({ error: 'This cycle has already been drawn. Use re-draw to replace it.' }, 409)
  if (!existing && redraw) return json({ error: 'There is no draw to re-draw yet.' }, 409)
  const [{ results: pool }, { results: pastPicks }] = await Promise.all([
    env.DB.prepare(`SELECT s.governor_id AS governor_id, COALESCE(k.nick_name, s.nick_name_snapshot) AS nick_name,
      COALESCE(k.avatar_url, s.avatar_url_snapshot) AS avatar_url,
      COALESCE(k.alliance_abbr, s.alliance_snapshot) AS alliance_abbr
      FROM player_cycle_signups s LEFT JOIN kingdom_players k ON k.governor_id = s.governor_id
      WHERE s.cycle_index = ? ORDER BY s.created_at, s.governor_id`).bind(currentCycle).all(),
    env.DB.prepare('SELECT governor_id, seq FROM player_lotto_picks WHERE cycle_index != ? ORDER BY seq, created_at').bind(targetCycle).all(),
  ])
  if (!pool.length) return json({ error: 'No one is signed up for this cycle yet.' }, 400)
  const history = [...pastPicks]
  const picks = []
  const notes = []
  for (let index = 0; index < ROTATION.length; index++) {
    const event = ROTATION[index]
    const seq = targetCycle * 4 + index
    const eligible = secureShuffle(pool.filter((player) => seq - lastSequence(history, player.governor_id) > cooldownEvents))
    const chosen = eligible.slice(0, picksPerEvent).map((player) => ({ ...player, seq, eventId: event.id, eventLabel: event.label, cycleIndex: targetCycle, failsafe: false }))
    if (chosen.length < picksPerEvent) {
      const selected = new Set(chosen.map((player) => player.governor_id))
      const fallback = pool.filter((player) => !selected.has(player.governor_id))
        .filter((player) => seq - lastSequence(history, player.governor_id) <= cooldownEvents)
        .sort((a, b) => lastSequence(history, b.governor_id) - lastSequence(history, a.governor_id))
      chosen.push(...fallback.slice(0, picksPerEvent - chosen.length).map((player) => ({ ...player, seq, eventId: event.id, eventLabel: event.label, cycleIndex: targetCycle, failsafe: true })))
    }
    const failsafeCount = chosen.filter((player) => player.failsafe).length
    if (chosen.length < picksPerEvent) notes.push(`${event.label}: only ${chosen.length}/${picksPerEvent} available — pool too small, even with failsafe.`)
    else if (failsafeCount) notes.push(`${event.label}: failsafe used — ${failsafeCount} pick(s) came from cooldown because there were not enough eligible names.`)
    picks.push(...chosen)
    history.push(...chosen.map((player) => ({ governor_id: player.governor_id, seq })))
  }
  const timestamp = new Date().toISOString()
  const statements = []
  if (existing) {
    statements.push(env.DB.prepare('DELETE FROM player_lotto_picks WHERE cycle_index = ?').bind(targetCycle))
    statements.push(env.DB.prepare('DELETE FROM lotto_draw_notes WHERE cycle_index = ?').bind(targetCycle))
  }
  for (const player of picks) statements.push(env.DB.prepare(`INSERT INTO player_lotto_picks
    (id, cycle_index, event_id, event_label, seq, governor_id, nick_name_snapshot, avatar_url_snapshot, alliance_snapshot, failsafe, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), targetCycle, player.eventId, player.eventLabel, player.seq, player.governor_id,
      player.nick_name, player.avatar_url, player.alliance_abbr, player.failsafe ? 1 : 0, timestamp))
  for (const note of notes) statements.push(env.DB.prepare('INSERT INTO lotto_draw_notes (cycle_index, note, created_at) VALUES (?, ?, ?)').bind(targetCycle, note, timestamp))
  await env.DB.batch(statements)
  return json({ targetCycle, drawnAt: timestamp, picks: picks.length })
}
