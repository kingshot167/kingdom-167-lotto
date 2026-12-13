import { useCallback, useEffect, useMemo, useState } from 'react'

const dateLabel = (value) => {
  if (!value) return 'Date not set'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

async function api(path, options) {
  const response = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...options?.headers } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}

function Icon({ name, size = 18 }) {
  const shared = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  const paths = {
    spark: <><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
    people: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></>,
    ticket: <><path d="M2 9a3 3 0 0 0 0 6v4h20v-4a3 3 0 0 1 0-6V5H2v4Z"/><path d="M13 5v2m0 4v2m0 4v2"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
    check: <><path d="m5 12 4 4L19 6"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  }
  return <svg {...shared}>{paths[name]}</svg>
}

function App() {
  const [events, setEvents] = useState([])
  const [entries, setEntries] = useState({})
  const [selectedId, setSelectedId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [modal, setModal] = useState(false)
  const [eventName, setEventName] = useState('')
  const [eventDescription, setEventDescription] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [entryName, setEntryName] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async (preferredId) => {
    setError('')
    try {
      const data = await api('/api/events')
      setEvents(data.events)
      const nextId = preferredId || selectedId
      setSelectedId(data.events.some((event) => event.id === nextId) ? nextId : data.events[0]?.id || null)
    } catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }, [selectedId])

  useEffect(() => { refresh() }, [])

  const selected = events.find((event) => event.id === selectedId)
  const selectedEntries = entries[selectedId] || []

  useEffect(() => {
    if (!selectedId) return
    let active = true
    api(`/api/entries?eventId=${encodeURIComponent(selectedId)}`)
      .then((data) => { if (active) setEntries((current) => ({ ...current, [selectedId]: data.entries })) })
      .catch((e) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [selectedId])

  const stats = useMemo(() => ({ open: events.filter((e) => e.status === 'open').length, people: events.reduce((total, e) => total + Number(e.entryCount || 0), 0), winners: events.filter((e) => e.status === 'drawn').length }), [events])

  async function createEvent(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const data = await api('/api/events', { method: 'POST', body: JSON.stringify({ name: eventName, description: eventDescription, eventDate: eventDate ? new Date(eventDate).toISOString() : null }) })
      setEventName(''); setEventDescription(''); setEventDate(''); setModal(false)
      await refresh(data.event.id)
      setNotice('Your event is ready for sign-ups.')
    } catch (e2) { setError(e2.message) }
    finally { setBusy(false) }
  }

  async function register(e) {
    e.preventDefault()
    if (!selected) return
    setBusy(true); setError('')
    try {
      await api('/api/entries', { method: 'POST', body: JSON.stringify({ eventId: selected.id, name: entryName }) })
      setEntryName(''); setNotice('You’re on the list. Good luck!')
      await refresh(selected.id)
      const data = await api(`/api/entries?eventId=${encodeURIComponent(selected.id)}`)
      setEntries((current) => ({ ...current, [selected.id]: data.entries }))
    } catch (e2) { setError(e2.message) }
    finally { setBusy(false) }
  }

  async function drawWinner() {
    if (!selected) return
    setBusy(true); setError('')
    try {
      const data = await api('/api/draw', { method: 'POST', body: JSON.stringify({ eventId: selected.id }) })
      setNotice(`The winner is ${data.draw.winnerName}!`)
      await refresh(selected.id)
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#home" aria-label="Drawday home"><span className="brand-mark"><Icon name="spark" size={19}/></span><span>drawday<span className="brand-dot">.</span></span></a>
      <div className="topbar-right"><span className="live-dot"/> <span>Simple event draws</span><span className="topbar-divider"/><span className="topbar-date">{new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(new Date())}</span></div>
    </header>

    <main id="home">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line"/> THE GOOD THINGS START HERE</div>
          <h1>Make room for<br/><span>good luck.</span></h1>
          <p className="hero-text">A little place to gather names, bring people together, and let chance pick what happens next.</p>
          <button className="button button-dark" onClick={() => setModal(true)}><Icon name="plus" size={17}/> Create an event <Icon name="arrow" size={16}/></button>
          <div className="hero-proof"><div className="proof-stars">✳ ✳ ✳</div><span>Thoughtful by design.<br/>Fair by chance.</span></div>
        </div>
        <div className="hero-art" aria-label="Abstract sunburst illustration">
          <div className="sun-halo"/><div className="sun-rays"/><div className="sun-disc"><span>✳</span></div>
          <div className="art-label label-top">A LITTLE LUCK<br/>GOES A LONG WAY</div><div className="art-label label-bottom">GATHER · DRAW · CELEBRATE</div>
          <div className="art-stamp"><Icon name="spark" size={21}/><span>made for<br/>the moment</span></div>
        </div>
      </section>

      <section className="stats-strip" aria-label="Event summary">
        <div className="stat"><span className="stat-icon"><Icon name="calendar" size={17}/></span><span className="stat-value">{stats.open}</span><span className="stat-label">Open events</span></div>
        <div className="stat-separator"/><div className="stat"><span className="stat-icon"><Icon name="people" size={17}/></span><span className="stat-value">{stats.people}</span><span className="stat-label">Names entered</span></div>
        <div className="stat-separator"/><div className="stat"><span className="stat-icon"><Icon name="spark" size={17}/></span><span className="stat-value">{stats.winners}</span><span className="stat-label">Lucky picks</span></div>
        <div className="stats-note">A fresh chance<br/>for everyone.</div>
      </section>

      <section className="events-section">
        <div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> THE LINEUP</div><h2>Find your <span>thing.</span></h2><p>Pick an event, add your name, and you’re in.</p></div><button className="button button-outline" onClick={() => setModal(true)}><Icon name="plus" size={16}/> New event</button></div>
        {error && <div className="message message-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss"><Icon name="close" size={15}/></button></div>}
        {notice && <div className="message message-success" role="status"><Icon name="check" size={16}/>{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><Icon name="close" size={15}/></button></div>}
        {loading ? <div className="empty-state"><span className="spinner"/><p>Gathering the good things…</p></div> : events.length === 0 ? <div className="empty-state empty-welcome"><span className="empty-icon"><Icon name="ticket" size={22}/></span><h3>It starts with an invitation.</h3><p>Create your first event and share it with your people.</p><button className="button button-dark" onClick={() => setModal(true)}><Icon name="plus" size={16}/> Create your first event</button></div> : <div className="events-layout">
          <div className="event-list">{events.map((event, index) => <button className={`event-row ${event.id === selectedId ? 'selected' : ''}`} key={event.id} onClick={() => setSelectedId(event.id)}><span className={`event-number ${index % 3 === 1 ? 'event-number-rose' : index % 3 === 2 ? 'event-number-blue' : ''}`}>{String(index + 1).padStart(2, '0')}</span><span className="event-row-main"><strong>{event.name}</strong><small><Icon name="calendar" size={12}/>{dateLabel(event.eventDate)}</small></span><span className={`status-pill status-${event.status}`}>{event.status === 'drawn' ? 'Winner picked' : event.status === 'closed' ? 'Closed' : 'Open'}</span><span className="row-arrow"><Icon name="arrow" size={16}/></span></button>)}</div>
          {selected && <article className="event-detail"><div className="detail-kicker"><span className={`status-dot status-dot-${selected.status}`}/>{selected.status === 'drawn' ? 'THE MOMENT HAS COME' : selected.status === 'closed' ? 'SIGN-UPS CLOSED' : 'SIGN-UPS ARE OPEN'}<span className="detail-number">NO. {String(events.findIndex((e) => e.id === selected.id) + 1).padStart(2, '0')}</span></div><h3>{selected.name}</h3><p className="detail-description">{selected.description || 'Good things happen when we get together. Add your name below to be part of it.'}</p><div className="detail-meta"><span><Icon name="calendar" size={15}/>{dateLabel(selected.eventDate)}</span><span><Icon name="people" size={15}/>{selected.entryCount} {Number(selected.entryCount) === 1 ? 'name' : 'names'} in the draw</span></div>
          {selected.status === 'drawn' ? <div className="winner-card"><div className="winner-spark">✳</div><div><small>THE LUCKY ONE</small><strong>{selected.winnerName}</strong></div><span className="winner-confetti">✦</span></div> : <form className="signup-form" onSubmit={register}><label htmlFor="entry-name">Your name</label><div className="signup-input-row"><input id="entry-name" value={entryName} maxLength={60} onChange={(e) => setEntryName(e.target.value)} placeholder="Write it here…"/><button className="button button-coral" disabled={busy || !entryName.trim()} type="submit">Count me in <Icon name="arrow" size={16}/></button></div><small className="form-note"><Icon name="clock" size={13}/> One entry per name. The draw is random.</small></form>}
          <div className="entries-preview"><div className="entries-head"><span>IN GOOD COMPANY</span><span>{selectedEntries.length} {selectedEntries.length === 1 ? 'entry' : 'entries'}</span></div>{selectedEntries.length ? <div className="entry-chips">{selectedEntries.slice(0, 12).map((entry, i) => <span className="entry-chip" key={entry.id}><span className={`chip-dot chip-${i % 4}`}/>{entry.name}</span>)}{selectedEntries.length > 12 && <span className="entry-chip more-chip">+{selectedEntries.length - 12} more</span>}</div> : <p className="no-entries">The first name is waiting to be written.</p>}</div>
          {selected.status !== 'drawn' && <div className="organizer-tools"><span>Organising this event?</span><button onClick={drawWinner} disabled={busy || !selectedEntries.length}>Draw a winner <Icon name="spark" size={14}/></button></div>}
          </article>}
        </div>}
      </section>
      <footer className="footer"><a className="brand footer-brand" href="#home"><span className="brand-mark"><Icon name="spark" size={15}/></span><span>drawday<span className="brand-dot">.</span></span></a><span>Gather a little. Leave it to luck.</span><span>Made for good moments <span className="footer-star">✳</span></span></footer>
    </main>

    {modal && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(false) }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-top"><span className="modal-icon"><Icon name="spark" size={20}/></span><button className="icon-button" aria-label="Close" onClick={() => setModal(false)}><Icon name="close" size={18}/></button></div><div className="eyebrow"><span className="eyebrow-line"/> MAKE IT A MOMENT</div><h2 id="modal-title">Start something <span>good.</span></h2><p className="modal-intro">A name, a date, and the people you want to bring together.</p><form onSubmit={createEvent} className="create-form"><label>Event name<input autoFocus required maxLength={100} value={eventName} onChange={(e) => setEventName(e.target.value)} placeholder="e.g. Friday night giveaway"/></label><label>A little about it <span className="optional">OPTIONAL</span><textarea maxLength={300} rows={3} value={eventDescription} onChange={(e) => setEventDescription(e.target.value)} placeholder="What are we gathering for?"/></label><label>When <span className="optional">OPTIONAL</span><input type="datetime-local" value={eventDate} onChange={(e) => setEventDate(e.target.value)}/></label><button className="button button-dark create-submit" disabled={busy || !eventName.trim()} type="submit">{busy ? 'Making it…' : 'Create event'}<Icon name="arrow" size={16}/></button></form></section></div>}
  </div>
}

export default App
