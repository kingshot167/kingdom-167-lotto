function json(data, status = 200) { return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } }) }
const ROTATION = [
  { id: 'armament-1', eventLabel: 'Armament Competition 1' },
  { id: 'officer-1', eventLabel: 'Officer Project 1' },
  { id: 'armament-2', eventLabel: 'Armament Competition 2' },
  { id: 'officer-2', eventLabel: 'Officer Project 2' },
]
function groupDraws(rows, cycleIndex) {
  return ROTATION.map((event, index) => {
    const seq = cycleIndex * 4 + index
    return { ...event, seq, picks: rows.filter((row) => row.seq === seq) }
  })
}
async function rowsForCycle(db, cycleIndex) {
  const { results } = await db.prepare(`SELECT p.event_id AS eventId, p.event_label AS eventLabel, p.seq,
    p.governor_id AS governorId, COALESCE(k.nick_name, p.nick_name_snapshot) AS ign,
    COALESCE(k.avatar_url, p.avatar_url_snapshot) AS avatarUrl,
    COALESCE(k.alliance_abbr, p.alliance_snapshot) AS alliance, p.failsafe
    FROM player_lotto_picks p LEFT JOIN kingdom_players k ON k.governor_id = p.governor_id
    WHERE p.cycle_index = ? ORDER BY p.seq, p.created_at`).bind(cycleIndex).all()
  return results.map((row) => ({ ...row, failsafe: Boolean(row.failsafe) }))
}
export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: 'D1 binding DB is not configured.' }, 503)
  const url = new URL(request.url)
  const cycle = Number(url.searchParams.get('cycle'))
  const target = Number(url.searchParams.get('target'))
  if (!Number.isInteger(cycle) || !Number.isInteger(target) || target !== cycle + 1) return json({ error: 'Invalid cycle requested.' }, 400)
  const [{ results: signupRows }, { results: historyRows }, targetRows, currentRows] = await Promise.all([
    env.DB.prepare(`SELECT s.governor_id AS governorId, COALESCE(k.nick_name, s.nick_name_snapshot) AS ign,
      COALESCE(k.avatar_url, s.avatar_url_snapshot) AS avatarUrl,
      COALESCE(k.alliance_abbr, s.alliance_snapshot) AS alliance
      FROM player_cycle_signups s LEFT JOIN kingdom_players k ON k.governor_id = s.governor_id
      WHERE s.cycle_index = ? ORDER BY s.created_at, s.governor_id`).bind(cycle).all(),
    env.DB.prepare(`SELECT p.governor_id AS governorId, COALESCE(k.nick_name, p.nick_name_snapshot) AS ign,
      COALESCE(k.avatar_url, p.avatar_url_snapshot) AS avatarUrl,
      COALESCE(k.alliance_abbr, p.alliance_snapshot) AS alliance,
      p.seq, p.cycle_index AS cycleIndex, p.event_id AS eventId, p.event_label AS eventLabel, p.failsafe
      FROM player_lotto_picks p LEFT JOIN kingdom_players k ON k.governor_id = p.governor_id
      ORDER BY p.seq, p.created_at`).all(),
    rowsForCycle(env.DB, target), rowsForCycle(env.DB, cycle),
  ])
  const history = historyRows.map((row) => ({ ...row, failsafe: Boolean(row.failsafe) }))
  let draws = null
  if (targetRows.length) {
    const [timestamp, noteRows] = await Promise.all([
      env.DB.prepare('SELECT MAX(created_at) AS drawnAt FROM player_lotto_picks WHERE cycle_index = ?').bind(target).first(),
      env.DB.prepare('SELECT note FROM lotto_draw_notes WHERE cycle_index = ? ORDER BY note').bind(target).all(),
    ])
    draws = { targetCycle: target, drawnAt: timestamp.drawnAt, draws: groupDraws(targetRows, target), notes: noteRows.results.map((row) => row.note) }
  }
  return json({ signups: signupRows, history, draws, currentDraws: currentRows.length ? { draws: groupDraws(currentRows, cycle) } : null })
}
