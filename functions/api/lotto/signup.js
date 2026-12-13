function json(data, status = 200) { return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } }) }
const anchor = Date.UTC(2026, 11, 7)
const cycleLength = 14 * 86400000
const adminWindowSeconds = 15 * 60
const adminAttemptLimit = 5
function currentCycleIndex() { return Math.floor((Date.now() - anchor) / cycleLength) }
async function sha256(value) {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
function constantTimeEqual(left, right) {
  const a = new TextEncoder().encode(left)
  const b = new TextEncoder().encode(right)
  let difference = a.length ^ b.length
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i++) difference |= (a[i] || 0) ^ (b[i] || 0)
  return difference === 0
}
async function getActiveCycleAndCheckDraw(env, cycle) {
  if (cycle !== currentCycleIndex()) return { error: json({ error: 'Sign-ups are only open for the current cycle.' }, 409) }
  const hasDrawn = await env.DB.prepare('SELECT 1 FROM player_lotto_picks WHERE cycle_index = ? LIMIT 1').bind(cycle + 1).first()
  if (hasDrawn) return { error: json({ error: 'Sign-ups are closed because the next cycle has already been drawn.' }, 409) }
  return {}
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'D1 binding DB is not configured.' }, 503)
  let body
  try { body = await request.json() } catch { return json({ error: 'Invalid sign-up.' }, 400) }
  const cycle = Number(body.cycle)
  const governorId = typeof body.governorId === 'string' ? body.governorId.trim() : ''
  const removalToken = typeof body.removalToken === 'string' ? body.removalToken : ''
  if (!Number.isInteger(cycle) || !/^\d{1,20}$/.test(governorId) || removalToken.length < 20 || removalToken.length > 200) return json({ error: 'Choose a player from the directory and try again.' }, 400)
  const cycleCheck = await getActiveCycleAndCheckDraw(env, cycle)
  if (cycleCheck.error) return cycleCheck.error
  const player = await env.DB.prepare(`SELECT governor_id AS governorId, nick_name AS name, avatar_url AS avatarUrl,
    alliance_abbr AS alliance FROM kingdom_players WHERE governor_id = ? AND kingdom_id = ? AND active = 1`).bind(governorId, 167).first()
  if (!player) return json({ error: 'That player is not in the current Kingdom 167 directory. Refresh and try again.' }, 404)
  try {
    await env.DB.prepare(`INSERT INTO player_cycle_signups
      (cycle_index, governor_id, nick_name_snapshot, avatar_url_snapshot, alliance_snapshot, removal_token_hash)
      VALUES (?, ?, ?, ?, ?, ?)`).bind(cycle, player.governorId, player.name, player.avatarUrl, player.alliance, await sha256(removalToken)).run()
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
  if (!/^\d{1,20}$/.test(governorId) || !Number.isInteger(cycle)) return json({ error: 'Invalid removal request.' }, 400)
  const cycleCheck = await getActiveCycleAndCheckDraw(env, cycle)
  if (cycleCheck.error) return cycleCheck.error

  const removalToken = typeof body.removalToken === 'string' ? body.removalToken : ''
  if (removalToken) {
    const entry = await env.DB.prepare('SELECT removal_token_hash FROM player_cycle_signups WHERE cycle_index = ? AND governor_id = ?')
      .bind(cycle, governorId).first()
    if (!entry?.removal_token_hash || !constantTimeEqual(entry.removal_token_hash, await sha256(removalToken))) {
      return json({ error: 'This browser does not have permission to remove that sign-up.' }, 403)
    }
    await env.DB.prepare('DELETE FROM player_cycle_signups WHERE cycle_index = ? AND governor_id = ?').bind(cycle, governorId).run()
    return json({ removed: governorId, method: 'entry-token' })
  }

  const passcode = typeof body.adminPasscode === 'string' ? body.adminPasscode : ''
  const expected = env.SIGNUP_ADMIN_PASSCODE
  if (!expected) return json({ error: 'Organizer removal is not configured. Set the SIGNUP_ADMIN_PASSCODE Cloudflare secret.' }, 503)
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown-client'
  const ipHash = await sha256(`${expected}\u0000${ip}`)
  const now = Math.floor(Date.now() / 1000)
  await env.DB.prepare('DELETE FROM signup_admin_attempts WHERE window_start < ?').bind(now - 86400).run()
  const attempts = await env.DB.prepare('SELECT window_start AS windowStart, attempts FROM signup_admin_attempts WHERE ip_hash = ?').bind(ipHash).first()
  if (attempts && now - attempts.windowStart < adminWindowSeconds && attempts.attempts >= adminAttemptLimit) {
    return json({ error: 'Too many incorrect organizer passcodes. Try again in 15 minutes.' }, 429)
  }
  if (!constantTimeEqual(passcode, expected)) {
    await env.DB.prepare(`INSERT INTO signup_admin_attempts (ip_hash, window_start, attempts) VALUES (?, ?, 1)
      ON CONFLICT(ip_hash) DO UPDATE SET
        attempts = CASE WHEN excluded.window_start - window_start >= ? THEN 1 ELSE attempts + 1 END,
        window_start = CASE WHEN excluded.window_start - window_start >= ? THEN excluded.window_start ELSE window_start END`)
      .bind(ipHash, now, adminWindowSeconds, adminWindowSeconds).run()
    return json({ error: 'Organizer passcode is incorrect.' }, 401)
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM player_cycle_signups WHERE cycle_index = ? AND governor_id = ?').bind(cycle, governorId),
    env.DB.prepare('DELETE FROM signup_admin_attempts WHERE ip_hash = ?').bind(ipHash),
  ])
  return json({ removed: governorId, method: 'organizer' })
}
