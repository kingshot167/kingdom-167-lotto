import { useEffect, useMemo, useState } from 'react'
import './styles.css'

const ROTATION = [
  { id: 'armament-1', name: 'Armament Competition', round: 1, startOffset: 0, image: 'https://got-global-wiki.s3.us-west-1.amazonaws.com/wp-content/uploads/2026/02/activity_icon_2400008_transparent_128.png' },
  { id: 'officer-1', name: 'Officer Project', round: 1, startOffset: 2, image: 'https://got-global-wiki.s3.us-west-1.amazonaws.com/wp-content/uploads/2026/01/Adobe-Express-file.png' },
  { id: 'armament-2', name: 'Armament Competition', round: 2, startOffset: 4, image: 'https://got-global-wiki.s3.us-west-1.amazonaws.com/wp-content/uploads/2026/02/activity_icon_2400008_transparent_128.png' },
  { id: 'officer-2', name: 'Officer Project', round: 2, startOffset: 6, image: 'https://got-global-wiki.s3.us-west-1.amazonaws.com/wp-content/uploads/2026/01/Adobe-Express-file.png' },
]
const ANCHOR = Date.UTC(2026, 11, 7)
const DAY = 86400000
const CYCLE_DAYS = 14
const fmt = (ms) => `${new Date(ms).toISOString().slice(0, 10)} 00:00 UTC`
const cycleFor = (now) => {
  const cycleIndex = Math.floor((now - ANCHOR) / (CYCLE_DAYS * DAY))
  const cycleStart = ANCHOR + cycleIndex * CYCLE_DAYS * DAY
  const dayInCycle = Math.floor((now - cycleStart) / DAY)
  const events = ROTATION.map((event) => ({ ...event, start: cycleStart + event.startOffset * DAY, end: cycleStart + (event.startOffset + 2) * DAY }))
  const current = events.find((event) => now >= event.start && now < event.end)
  const next = events.find((event) => event.start > now) || null
  return { cycleIndex, cycleStart, dayInCycle, events, current, next, isGap: !current && !next }
}
async function request(path, options) {
  const response = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...options?.headers } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}
function Panel({ children, className = '' }) { return <section className={`panel ${className}`}>{children}</section> }
function removalStorageKey(governorId) { return 'kingdom167:signup-removal:' + governorId }
function savedRemovalToken(governorId) { try { return localStorage.getItem(removalStorageKey(governorId)) || '' } catch { return '' } }
function Avatar({ person, className = '' }) {
  const name = person.ign || person.name || '?'
  const [imageFailed, setImageFailed] = useState(false)
  useEffect(() => { setImageFailed(false) }, [person.avatarUrl])
  return <span className={`player-avatar ${className}`}>
    {person.avatarUrl && !imageFailed
      ? <img src={person.avatarUrl} alt="" loading="lazy" onError={() => setImageFailed(true)}/>
      : <span>{name.slice(0, 1).toUpperCase()}</span>}
  </span>
}

export default function App() {
  const [now, setNow] = useState(Date.now())
  const cycle = useMemo(() => cycleFor(now), [now])
  const targetCycle = cycle.cycleIndex + 1
  const [signups, setSignups] = useState([])
  const [history, setHistory] = useState([])
  const [draws, setDraws] = useState(null)
  const [currentDraws, setCurrentDraws] = useState(null)
  const [playerQuery, setPlayerQuery] = useState('')
  const [playerResults, setPlayerResults] = useState([])
  const [selectedPlayer, setSelectedPlayer] = useState(null)
  const [directory, setDirectory] = useState(null)
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmRedraw, setConfirmRedraw] = useState(false)
  const [adminRemovalTarget, setAdminRemovalTarget] = useState(null)
  const [adminPasscode, setAdminPasscode] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer) }, [])
  useEffect(() => {
    let active = true
    let timer
    const pollDirectory = async () => {
      try {
        const data = await request('/api/players')
        if (!active) return
        setDirectory(data.directory)
        if (data.directory.configured && (!data.directory.ready || data.directory.refreshing || data.directory.normalizing)) timer = setTimeout(pollDirectory, 5000)
      } catch (e) { if (active) setDirectory({ error: e.message }) }
    }
    pollDirectory()
    return () => { active = false; clearTimeout(timer) }
  }, [])
  useEffect(() => {
    let active = true
    let timer
    const query = playerQuery.trim()
    if (query.length < 2) { setPlayerResults([]); setSearching(false); return undefined }
    setSearching(true)
    const search = async () => {
      try {
        const data = await request(`/api/players?q=${encodeURIComponent(query)}`)
        if (!active) return
        setPlayerResults(data.players)
        setDirectory(data.directory)
        if (data.directory.configured && (data.directory.refreshing || !data.directory.ready || data.directory.normalizing)) timer = setTimeout(search, 6000)
      } catch (e) { if (active) setError(e.message) }
      finally { if (active) setSearching(false) }
    }
    const debounce = setTimeout(search, 250)
    return () => { active = false; clearTimeout(debounce); clearTimeout(timer) }
  }, [playerQuery])
  useEffect(() => {
    let active = true
    setLoaded(false)
    request(`/api/lotto?cycle=${cycle.cycleIndex}&target=${targetCycle}`)
      .then((data) => { if (!active) return; setSignups(data.signups); setHistory(data.history); setDraws(data.draws); setCurrentDraws(data.currentDraws); setError('') })
      .catch((e) => { if (active) setError(e.message) })
      .finally(() => { if (active) setLoaded(true) })
    return () => { active = false }
  }, [cycle.cycleIndex, targetCycle, refreshKey])

  const currentLabel = cycle.current ? `${cycle.current.name} ${cycle.current.round}` : cycle.isGap ? 'Gap Week — No Events' : 'Between Events'
  const nextLabel = cycle.next ? `${cycle.next.name} ${cycle.next.round} — ${fmt(cycle.next.start)}` : 'Next cycle starts Monday 00:00 UTC'
  const canDraw = now >= cycle.events[3].end
  const nextSeq = targetCycle * 4
  const lastSeq = (governorId) => {
    const rows = history.filter((item) => item.governorId === governorId && item.seq < nextSeq)
    return rows.length ? Math.max(...rows.map((item) => item.seq)) : -99
  }
  const onCooldown = signups.filter((person) => lastSeq(person.governorId) > -99 && nextSeq - lastSeq(person.governorId) <= 2).sort((a, b) => lastSeq(b.governorId) - lastSeq(a.governorId))

  async function signup(e) {
    e.preventDefault()
    if (!selectedPlayer) return
    const removalToken = crypto.randomUUID()
    setBusy(true); setError(''); setNotice('')
    try {
      await request('/api/lotto/signup', { method: 'POST', body: JSON.stringify({ cycle: cycle.cycleIndex, governorId: selectedPlayer.governorId, removalToken }) })
      let tokenSaved = true
      try { localStorage.setItem(removalStorageKey(selectedPlayer.governorId), removalToken) } catch { tokenSaved = false }
      setNotice(tokenSaved
        ? `${selectedPlayer.name} is signed up. This browser can remove this entry.`
        : `${selectedPlayer.name} is signed up. Use the organizer passcode to remove it.`)
      setSelectedPlayer(null); setPlayerQuery(''); setPlayerResults([]); setRefreshKey((key) => key + 1)
    } catch (e2) { setError(e2.message) }
    finally { setBusy(false) }
  }
  async function removeOwn(person) {
    const removalToken = savedRemovalToken(person.governorId)
    if (!removalToken) { setError('This browser did not add that entry. Use organizer removal instead.'); return }
    setBusy(true); setError('')
    try {
      await request('/api/lotto/signup', { method: 'DELETE', body: JSON.stringify({ cycle: cycle.cycleIndex, governorId: person.governorId, removalToken }) })
      localStorage.removeItem(removalStorageKey(person.governorId))
      setNotice(`${person.ign} was removed from sign-ups.`); setRefreshKey((key) => key + 1)
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  async function removeAsOrganizer(e) {
    e.preventDefault()
    if (!adminRemovalTarget || !adminPasscode) return
    setBusy(true); setError('')
    try {
      await request('/api/lotto/signup', { method: 'DELETE', body: JSON.stringify({ cycle: cycle.cycleIndex, governorId: adminRemovalTarget.governorId, adminPasscode }) })
      try { localStorage.removeItem(removalStorageKey(adminRemovalTarget.governorId)) } catch {}
      setNotice(`${adminRemovalTarget.ign} was removed by an organizer.`)
      setAdminRemovalTarget(null); setAdminPasscode(''); setRefreshKey((key) => key + 1)
    } catch (e2) { setError(e2.message) }
    finally { setBusy(false) }
  }
  async function draw() {
    setBusy(true); setError('')
    try {
      await request('/api/lotto/draw', { method: 'POST', body: JSON.stringify({ targetCycle, redraw: Boolean(draws) }) })
      setNotice('The lotto draw is complete. Picks are shown below.'); setConfirmRedraw(false); setRefreshKey((key) => key + 1)
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  const directoryText = directory?.error || (!directory?.configured ? 'Add the MightPulse API key to Cloudflare as MIGHTPULSE_API_KEY to load player data.' : directory?.message || (directory?.normalizing ? 'Preparing case-insensitive player search…' : directory?.refreshing ? `Loading Kingdom 167 player roster… ${directory.indexedAlliances || 0}/${directory.totalAlliances || '…'} alliances checked.` : directory?.ready && !directory.complete ? 'The directory may be incomplete because MightPulse did not return every alliance.' : directory?.ready ? `Roster refreshed ${new Date(directory.lastUpdated).toLocaleString()}.` : 'Starting the Kingdom 167 player directory…'))

  return <main className="site-shell">
    <header className="site-header"><a className="wordmark" href="#top"><span className="sigil">✦</span><span>KINGDOM <b>167</b></span></a><div className="header-meta"><span className="live-indicator"/>{cycle.current ? 'KINGDOM ACTIVITIES' : 'SIDE EVENTS'}<span className="header-rule"/>ALL TIMES UTC</div></header>
    <section className="intro" id="top"><div><p className="kicker"><span/> KINGDOM ACTIVITIES</p><h1>Side <em>Events</em></h1><p className="intro-copy">Sign up for the cycle. See the rotation. Let the lotto decide.</p></div><div className="intro-cycle"><small>CURRENT CYCLE</small><strong>{fmt(cycle.cycleStart)}</strong><span>14 DAY ROTATION <i>✦</i></span></div></section>

    {error && <div className="notice error" role="alert"><span>!</span>{error}<button onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
    {notice && <div className="notice success" role="status"><span>✓</span>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}

    <Panel className="now-panel"><div><p className="eyebrow">NOW LIVE</p><h2>{currentLabel}</h2>{cycle.current && <p className="subline">Ends {fmt(cycle.current.end)} <b>•</b> Day {cycle.dayInCycle + 1} of 14 in this cycle</p>}{cycle.isGap && <p className="subline">Events return Monday 00:00 UTC — Armament Competition 1</p>}</div><div className="up-next"><p className="eyebrow">UP NEXT</p><strong>{nextLabel}</strong></div></Panel>

    <Panel className="rotation-panel"><div className="panel-heading"><div><p className="eyebrow">THE SCHEDULE</p><h2>Rotation <span>—</span> This Cycle</h2><p className="subline">Cycle starts {fmt(cycle.cycleStart)} <b>•</b> All times UTC 00:00 <b>•</b> Each event runs 2 days</p></div><span className="cycle-stamp">CYCLE {String(cycle.cycleIndex + 1).padStart(2, '0')}</span></div><div className="rotation-grid">{cycle.events.map((event, index) => { const live = cycle.current?.id === event.id; const past = now >= event.end; return <div key={event.id} className={`rotation-item ${live ? 'is-live' : ''}`}><img className="rotation-art" src={event.image} alt="" loading="lazy"/><div><strong>{event.name} {event.round}</strong><small>{fmt(event.start)} → {fmt(event.end)}</small></div><span className={`event-state ${live ? 'live' : past ? 'done' : 'upcoming'}`}>{live ? '● LIVE' : past ? 'DONE' : 'UP NEXT'}</span></div>})}<div className="rotation-item gap-item"><span className="rotation-index">05</span><div><strong>Gap Week</strong><small>{fmt(cycle.cycleStart + 8 * DAY)} → {fmt(cycle.cycleStart + 14 * DAY)} <b>•</b> No events until next cycle</small></div><span className="event-state upcoming">REST</span></div></div></Panel>

    <Panel className="signup-panel"><div className="panel-heading signup-heading"><div><p className="eyebrow">JOIN THIS CYCLE</p><h2>Sign Up</h2><p className="subline">Search the Kingdom 167 roster. Your sign-up is tied to your permanent governor ID.</p></div><div className="signup-count"><strong>{signups.length}</strong><span>REGISTERED</span></div></div>
      <form className="signup-form player-search-form" onSubmit={signup}><label className="sr-only" htmlFor="player-search">Search Kingdom 167 players</label><input id="player-search" value={playerQuery} onChange={(e) => { setPlayerQuery(e.target.value); setSelectedPlayer(null) }} placeholder="Search player name or governor ID…" autoComplete="off"/><button type="submit" className="gold-button" disabled={busy || !selectedPlayer}>{busy ? 'Saving…' : 'Sign Up'} <span>↗</span></button></form>
      {playerQuery.trim().length >= 2 && !selectedPlayer && <div className="player-results" role="listbox" aria-label="Player search results">{playerResults.map((player) => <button type="button" key={player.governorId} className="player-result" onClick={() => { setSelectedPlayer(player); setPlayerQuery(player.name); setPlayerResults([]) }}><Avatar person={player}/><span className="player-result-info"><strong>{player.name}</strong><small>ID {player.governorId}</small></span><span className="alliance-tag">{player.alliance || 'No alliance'}</span><span className="select-player">SELECT</span></button>)}{searching && <div className="search-status">Searching the Kingdom 167 roster…</div>}{!searching && !playerResults.length && <div className="search-status">No matching player found yet. {directory?.refreshing ? 'The roster is still loading.' : 'Check the spelling or governor ID.'}</div>}</div>}
      {selectedPlayer && <div className="selected-player"><Avatar person={selectedPlayer}/><span className="selected-player-info"><strong>{selectedPlayer.name}</strong><small>Governor ID {selectedPlayer.governorId}</small></span><span className="alliance-tag">{selectedPlayer.alliance || 'No alliance'}</span><button type="button" onClick={() => { setSelectedPlayer(null); setPlayerQuery('') }} aria-label="Clear selected player">×</button></div>}
      <div className={`directory-status ${directory?.complete ? 'directory-complete' : ''}`}><span className={`directory-dot ${directory?.refreshing ? 'directory-pulsing' : ''}`}/>{directoryText}</div>
      <div className="roster-heading"><span>SIGNED UP</span><span>{loaded ? signups.length : '—'} {signups.length === 1 ? 'PERSON' : 'PEOPLE'}</span></div>{!loaded ? <div className="roster-empty">Loading this cycle’s sign-ups…</div> : signups.length === 0 ? <div className="roster-empty">No sign-ups yet. Search for a player to add them to this cycle.</div> : <ul className="roster">{signups.map((person, index) => <li key={person.governorId}><span className="roster-number">{String(index + 1).padStart(2, '0')}</span><Avatar person={person}/><span className="roster-player"><strong>{person.ign}</strong><small>ID {person.governorId}</small></span><span className="alliance-tag">{person.alliance}</span>{savedRemovalToken(person.governorId) && <button type="button" className="entry-remove-self" onClick={() => removeOwn(person)} disabled={busy} aria-label={`Remove ${person.ign} added from this browser`}>Remove <span>×</span></button>}<button type="button" className="entry-remove-admin" onClick={() => { setAdminRemovalTarget(person); setAdminPasscode('') }} disabled={busy} aria-label={`Organizer remove ${person.ign}`}>Organizer</button></li>)}</ul>}</Panel>

    <Panel className="lotto-panel"><div className="panel-heading"><div><p className="eyebrow">THE DRAW</p><h2>Lotto <span>—</span> Next Cycle</h2></div><div className="draw-seal"><span>✦</span><small>RANDOM<br/>DRAW</small></div></div><p className="lotto-description">At the end of Officer 2, randomly picks <strong>10 people for each of the 4 events</strong> in the next 2-week round. If picked for an event, you sit out the next <strong>2 events.</strong></p><p className="lotto-summary">Next draw: cycle starting <strong>{fmt(ANCHOR + targetCycle * CYCLE_DAYS * DAY)}</strong> <span>•</span> Pool: <strong>{signups.length} signed up</strong>{onCooldown.length > 0 && <> <span>•</span> <strong>{onCooldown.length} on cooldown</strong> for first event</>}</p>{onCooldown.length > 0 && <p className="cooldown-note">On cooldown for first event: {onCooldown.map((person) => `${person.ign} (${nextSeq - lastSeq(person.governorId)} events ago`).join(' · ')}</p>}
      {!canDraw && !draws && <div className="unlock-note"><span className="lock-icon">◷</span><span>Lotto unlocks at the end of Officer 2 — {fmt(cycle.events[3].end)}. Sign-ups stay open until then.</span><b>LOCKED</b></div>}
      {canDraw && !draws && <button className="gold-button draw-button" disabled={busy || signups.length === 0} onClick={draw}>{busy ? 'Drawing…' : 'Run Lotto for Next Cycle'} <span>✦</span></button>}
      {draws && !confirmRedraw && <div className="draw-actions"><span className="draw-time">DRAWN {new Date(draws.drawnAt).toLocaleString()}</span><button className="outline-button" disabled={busy} onClick={() => setConfirmRedraw(true)}>Re-draw <span>↻</span></button></div>}
      {draws && confirmRedraw && <div className="confirm-redraw"><span>Re-draw will replace this cycle’s picks. Sure?</span><button onClick={draw} disabled={busy}>Yes, re-draw</button><button className="cancel-button" onClick={() => setConfirmRedraw(false)}>Cancel</button></div>}
      {draws?.notes?.map((note) => <div className="draw-note" key={note}>{note}</div>)}
      {draws && <div className="draw-grid">{draws.draws.map((draw, index) => <div className="draw-card" key={draw.eventId}><div className="draw-card-heading"><span className="rotation-index">0{index + 1}</span><strong>{draw.eventLabel}</strong><small>{draw.picks.length}/10</small></div>{draw.picks.length ? <ol>{draw.picks.map((person) => <li key={person.governorId}><Avatar person={person}/><span>{person.ign}</span><small>{person.alliance}</small>{person.failsafe && <em>FAILSAFE</em>}</li>)}</ol> : <p className="draw-none">No names in pool</p>}</div>)}</div>}
      {currentDraws && <div className="previous-draw"><p className="eyebrow">PICKED FOR THIS CYCLE</p><div className="previous-grid">{currentDraws.draws.map((draw) => <div key={draw.eventId}><strong>{draw.eventLabel}</strong><span>{draw.picks.map((person) => person.ign).join(' · ') || '—'}</span></div>)}</div></div>}
    </Panel>
    {adminRemovalTarget && <div className="admin-dialog-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) { setAdminRemovalTarget(null); setAdminPasscode('') } }}><section className="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-remove-title"><div className="admin-dialog-head"><div><p className="eyebrow">ORGANIZER ACTION</p><h2 id="admin-remove-title">Remove {adminRemovalTarget.ign}?</h2></div><button type="button" onClick={() => { setAdminRemovalTarget(null); setAdminPasscode('') }} disabled={busy} aria-label="Close">×</button></div><p>Enter the organizer passcode to remove this player from the cycle.</p><form onSubmit={removeAsOrganizer}><label htmlFor="admin-passcode">Organizer passcode</label><input id="admin-passcode" type="password" autoComplete="current-password" autoFocus value={adminPasscode} onChange={(e) => setAdminPasscode(e.target.value)} /><div className="admin-dialog-actions"><button type="button" className="cancel-button" onClick={() => { setAdminRemovalTarget(null); setAdminPasscode('') }} disabled={busy}>Cancel</button><button type="submit" className="gold-button" disabled={busy || !adminPasscode}>{busy ? 'Removing…' : 'Remove player'}</button></div></form></section></div>}
    <footer className="site-footer"><span className="wordmark"><span className="sigil">✦</span>KINGDOM <b>167</b></span><span>ALL TIMES UTC <i>•</i> ONE SIGN-UP PER CYCLE</span><span>GOOD LUCK <b>✦</b></span></footer>
  </main>
}








