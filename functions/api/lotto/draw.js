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
function lastSequence(history, ign) {
  let last = -99
  for (const pick of history) if (pick.ign.toLowerCase() === ign.toLowerCase() && pick.seq > last) last = pick.seq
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
  const existing = await env.DB.prepare('SELECT 1 FROM lotto_picks WHERE cycle_index = ? LIMIT 1').bind(targetCycle).first()
  if (existing && !redraw) return json({ error: 'This cycle has already been drawn. Use re-draw to replace it.' }, 409)
  if (!existing && redraw) return json({ error: 'There is no draw to re-draw yet.' }, 409)
  const [{ results: pool }, { results: pastPicks }] = await Promise.all([
    env.DB.prepare('SELECT ign, alliance FROM cycle_signups WHERE cycle_index = ? ORDER BY created_at, ign').bind(currentCycle).all(),
    env.DB.prepare('SELECT ign, alliance, seq, cycle_index AS cycleIndex FROM lotto_picks WHERE cycle_index != ? ORDER BY seq, created_at').bind(targetCycle).all(),
  ])
  if (!pool.length) return json({ error: 'No one is signed up for this cycle yet.' }, 400)
  const history = [...pastPicks]
  const picks = []
  const notes = []
  for (let index = 0; index < ROTATION.length; index++) {
    const event = ROTATION[index]
    const seq = targetCycle * 4 + index
    const eligible = secureShuffle(pool.filter((person) => seq - lastSequence(history, person.ign) > cooldownEvents))
    const chosen = eligible.slice(0, picksPerEvent).map((person) => ({ ...person, seq, eventId: event.id, eventLabel: event.label, cycleIndex: targetCycle, failsafe: false }))
    if (chosen.length < picksPerEvent) {
      const selected = new Set(chosen.map((person) => person.ign.toLowerCase()))
      const fallback = pool.filter((person) => !selected.has(person.ign.toLowerCase()))
        .filter((person) => seq - lastSequence(history, person.ign) <= cooldownEvents)
        .sort((a, b) => lastSequence(history, b.ign) - lastSequence(history, a.ign))
      const count = picksPerEvent - chosen.length
      chosen.push(...fallback.slice(0, count).map((person) => ({ ...person, seq, eventId: event.id, eventLabel: event.label, cycleIndex: targetCycle, failsafe: true })))
    }
    const failsafeCount = chosen.filter((person) => person.failsafe).length
    if (chosen.length < picksPerEvent) notes.push(`${event.label}: only ${chosen.length}/${picksPerEvent} available — pool too small, even with failsafe.`)
    else if (failsafeCount) notes.push(`${event.label}: failsafe used — ${failsafeCount} pick(s) came from cooldown because there were not enough eligible names.`)
    picks.push(...chosen)
    history.push(...chosen)
  }
  const timestamp = new Date().toISOString()
  const statements = []
  if (existing) {
    statements.push(env.DB.prepare('DELETE FROM lotto_picks WHERE cycle_index = ?').bind(targetCycle))
    statements.push(env.DB.prepare('DELETE FROM lotto_draw_notes WHERE cycle_index = ?').bind(targetCycle))
  }
  for (const pick of picks) statements.push(env.DB.prepare(`INSERT INTO lotto_picks
    (id, cycle_index, event_id, event_label, seq, ign, alliance, failsafe, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(crypto.randomUUID(), targetCycle, pick.eventId, pick.eventLabel, pick.seq, pick.ign, pick.alliance, pick.failsafe ? 1 : 0, timestamp))
  for (const note of notes) statements.push(env.DB.prepare('INSERT INTO lotto_draw_notes (cycle_index, note, created_at) VALUES (?, ?, ?)').bind(targetCycle, note, timestamp))
  await env.DB.batch(statements)
  return json({ targetCycle, drawnAt: timestamp, picks: picks.length })
}

