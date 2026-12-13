const KINGDOM_ID = 167
const API_ROOT = 'https://api.mightpulse.com/v1'
const REFRESH_MS = 24 * 60 * 60 * 1000
const CHUNK_SIZE = 6
const REQUEST_GAP_MS = 1100

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function mightPulse(path, key) {
  const response = await fetch(`${API_ROOT}${path}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(9000),
  })
  if (!response.ok) throw new Error(response.status === 429 ? 'MightPulse rate limit reached; retry later.' : `MightPulse returned ${response.status}.`)
  return response.json()
}

async function discoverAlliances(db, key) {
  const [kingdomResponse, ranksResponse] = await Promise.all([
    mightPulse(`/kingdoms/${KINGDOM_ID}`, key),
    mightPulse(`/kingdoms/${KINGDOM_ID}/ranks?board=alliance_power&limit=100`, key),
  ])
  const tags = ranksResponse.rows || ranksResponse.alliances || ranksResponse.board?.rows || []
  const unique = [...new Set(tags.map((row) => String(row.abbr || row.alliance_abbr || '').trim()).filter(Boolean))]
  const allianceCount = Number(kingdomResponse.kingdom?.alliance_count ?? kingdomResponse.alliance_count ?? unique.length)
  return { tags: unique, allianceCount }
}

async function refreshChunk(env) {
  const db = env.DB
  const key = env.MIGHTPULSE_API_KEY
  const now = Math.floor(Date.now() / 1000)
  const state = await db.prepare('SELECT * FROM kingdom_directory_state WHERE kingdom_id = ?').bind(KINGDOM_ID).first()
  if (!state) throw new Error('Directory migration is missing. Apply migration 0003_player_directory.sql.')
  let tags = state.alliance_tags ? JSON.parse(state.alliance_tags) : null
  let cursor = state.cursor
  let allianceCount = state.alliance_count
  let syncStartedAt = state.sync_started_at || new Date().toISOString()

  if (!tags || !state.sync_started_at || (!state.last_complete_at && cursor === 0) || Date.now() - Date.parse(state.sync_started_at) > REFRESH_MS) {
    const discovered = await discoverAlliances(db, key)
    tags = discovered.tags
    allianceCount = discovered.allianceCount
    cursor = 0
    await db.prepare(`UPDATE kingdom_directory_state SET alliance_tags = ?, alliance_count = ?, cursor = 0,
      sync_started_at = ?, sync_error = NULL, complete = 0 WHERE kingdom_id = ?`)
      .bind(JSON.stringify(tags), allianceCount, new Date().toISOString(), KINGDOM_ID).run()
    syncStartedAt = new Date().toISOString()
    state.sync_error = null
  }

  const start = cursor
  const end = Math.min(start + CHUNK_SIZE, tags.length)
  const stamp = new Date().toISOString()
  const statements = []
  const errors = []
  for (let index = start; index < end; index++) {
    if (index > start) await sleep(REQUEST_GAP_MS)
    const tag = tags[index]
    try {
      const response = await mightPulse(`/alliances/${KINGDOM_ID}/${encodeURIComponent(tag)}?include=info,roster`, key)
      const alliance = response.alliance || response
      const members = response.members || alliance.members || response.roster || []
      for (const member of members) {
        const governorId = member.governor_id ?? member.fid
        const nickName = typeof member.nick_name === 'string' ? member.nick_name.trim() : ''
        if (governorId == null || !nickName) continue
        statements.push(db.prepare(`INSERT INTO kingdom_players
          (governor_id, kingdom_id, nick_name, avatar_url, alliance_abbr, alliance_name, last_seen_at, active)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1)
          ON CONFLICT(governor_id) DO UPDATE SET kingdom_id=excluded.kingdom_id,
          nick_name=excluded.nick_name, avatar_url=excluded.avatar_url,
          alliance_abbr=excluded.alliance_abbr, alliance_name=excluded.alliance_name,
          last_seen_at=excluded.last_seen_at, active=1`)
          .bind(String(governorId), KINGDOM_ID, nickName, member.avatar_url || null,
            member.alliance_abbr || alliance.abbr || tag, alliance.name || member.alliance_name || '', stamp))
      }
    } catch (error) {
      errors.push(`${tag}: ${error.message}`)
    }
  }
  if (statements.length) await db.batch(statements)
  const nextCursor = end
  const finished = nextCursor >= tags.length
  const complete = finished && errors.length === 0 && !state.sync_error && allianceCount <= tags.length
  let syncError = errors.length ? [state.sync_error, errors.join(' ')].filter(Boolean).join(' ') : state.sync_error
  if (finished && allianceCount > tags.length) syncError = `MightPulse lists ${allianceCount} alliances in this kingdom, but its alliance ranking returned ${tags.length}. Some players may be missing.`
  if (finished && errors.length && !syncError) syncError = `${errors.length} alliance roster(s) could not be loaded.`

  if (finished && complete) {
    await db.prepare('DELETE FROM kingdom_players WHERE kingdom_id = ? AND last_seen_at < ?').bind(KINGDOM_ID, syncStartedAt).run()
    if (!state.legacy_migrated) {
      await db.batch([
        db.prepare(`INSERT OR IGNORE INTO player_cycle_signups
          (cycle_index, governor_id, nick_name_snapshot, avatar_url_snapshot, alliance_snapshot, created_at)
          SELECT old.cycle_index, player.governor_id, player.nick_name, player.avatar_url, player.alliance_abbr, old.created_at
          FROM cycle_signups old JOIN kingdom_players player
            ON player.kingdom_id = ? AND player.nick_name = old.ign COLLATE NOCASE`).bind(KINGDOM_ID),
        db.prepare(`INSERT OR IGNORE INTO player_lotto_picks
          (id, cycle_index, event_id, event_label, seq, governor_id, nick_name_snapshot, avatar_url_snapshot, alliance_snapshot, failsafe, created_at)
          SELECT old.id, old.cycle_index, old.event_id, old.event_label, old.seq, player.governor_id,
            player.nick_name, player.avatar_url, player.alliance_abbr, old.failsafe, old.created_at
          FROM lotto_picks old JOIN kingdom_players player
            ON player.kingdom_id = ? AND player.nick_name = old.ign COLLATE NOCASE`).bind(KINGDOM_ID),
        db.prepare('UPDATE kingdom_directory_state SET legacy_migrated = 1 WHERE kingdom_id = ?').bind(KINGDOM_ID),
      ])
    }
  }
  const nextRefresh = finished ? now + Math.floor(REFRESH_MS / 1000) : now + 20
  await db.prepare(`UPDATE kingdom_directory_state SET cursor = ?, complete = ?,
    last_complete_at = CASE WHEN ? THEN ? ELSE last_complete_at END,
    sync_error = ?, lock_until = 0, refresh_after = ? WHERE kingdom_id = ?`)
    .bind(nextCursor, complete ? 1 : 0, finished ? 1 : 0, finished ? stamp : null, syncError, nextRefresh, KINGDOM_ID).run()
}

async function startRefresh(context, env, state) {
  if (!env.MIGHTPULSE_API_KEY) return
  const now = Math.floor(Date.now() / 1000)
  if (state.lock_until > now || state.refresh_after > now) return
  const result = await env.DB.prepare(`UPDATE kingdom_directory_state SET lock_until = ?
    WHERE kingdom_id = ? AND lock_until <= ? AND refresh_after <= ?`)
    .bind(now + 90, KINGDOM_ID, now, now).run()
  if (result.meta.changes === 1) context.waitUntil(refreshChunk(env).catch(async (error) => {
    const retryAt = Math.floor(Date.now() / 1000) + 60
    await env.DB.prepare('UPDATE kingdom_directory_state SET lock_until = 0, refresh_after = ?, sync_error = ? WHERE kingdom_id = ?')
      .bind(retryAt, error.message, KINGDOM_ID).run()
  }))
}

export async function onRequestGet(context) {
  const { env, request } = context
  if (!env.DB) return json({ error: 'D1 binding DB is not configured.' }, 503)
  const state = await env.DB.prepare('SELECT * FROM kingdom_directory_state WHERE kingdom_id = ?').bind(KINGDOM_ID).first()
  if (!state) return json({ error: 'Player directory database migration has not been applied yet.' }, 503)
  const now = Math.floor(Date.now() / 1000)
  const stale = !state.last_complete_at || Date.now() - Date.parse(state.last_complete_at) > REFRESH_MS
  if (stale && state.refresh_after <= now && state.lock_until <= now) await startRefresh(context, env, state)

  const query = new URL(request.url).searchParams.get('q')?.trim() || ''
  let players = []
  if (query.length >= 2) {
    const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`
    const result = await env.DB.prepare(`SELECT governor_id AS governorId, nick_name AS name, avatar_url AS avatarUrl,
      alliance_abbr AS alliance, alliance_name AS allianceName FROM kingdom_players
      WHERE kingdom_id = ? AND active = 1 AND (nick_name LIKE ? ESCAPE '\\' COLLATE NOCASE OR governor_id LIKE ?)
      ORDER BY nick_name COLLATE NOCASE LIMIT 30`).bind(KINGDOM_ID, pattern, pattern).all()
    players = result.results
  }
  const currentState = await env.DB.prepare('SELECT * FROM kingdom_directory_state WHERE kingdom_id = ?').bind(KINGDOM_ID).first()
  const cursor = currentState.cursor || 0
  const tags = currentState.alliance_tags ? JSON.parse(currentState.alliance_tags) : []
  return json({
    players,
    directory: {
      ready: Boolean(currentState.last_complete_at || currentState.sync_error || (!tags.length && currentState.cursor === 0)),
      refreshing: Boolean(currentState.lock_until > now || (tags.length && cursor < tags.length)),
      indexedAlliances: Math.min(cursor, tags.length),
      totalAlliances: currentState.alliance_count || tags.length,
      complete: Boolean(currentState.complete),
      lastUpdated: currentState.last_complete_at,
      message: currentState.sync_error || null,
      configured: Boolean(env.MIGHTPULSE_API_KEY),
    },
  })
}







