import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { db, le, run, values } from './db'
import { Verify, Escrow } from './extras'
import { Market, Profile } from './market'
import Farmer from './Farmer'
import Investor from './investor'
import Admin from './admin'
import './style.css'

// One portal per kind of user, each with its own address, colour and menu
const PORTALS = {
  farmer: { name: 'Farmer', color: '#3F5E45', title: 'Your farm office', tabs: ['My campaigns', 'My produce', 'Profile'] },
  investor: { name: 'Investor', color: '#172638', title: 'Your investment desk', tabs: ['Opportunities', 'Market', 'Profile'] },
  buyer: { name: 'Buyer', color: '#8A4B22', title: 'Fresh from the farm', tabs: ['Market', 'Profile'] },
  staff: { name: 'Admin', color: '#3B2F4A', title: 'Control room', tabs: ['Approvals', 'Market', 'Profile'] },
}
const portalNow = () => PORTALS[location.hash.slice(1)] ? location.hash.slice(1) : null

function Home() {
  return <><div className="hero"><h1>FarmRaise</h1><p>Choose how you use FarmRaise</p></div>
    <main>{['farmer', 'investor', 'buyer'].map(k => <a key={k} className="card" href={'#' + k}><h2>{PORTALS[k].name}</h2><p>{PORTALS[k].title}</p></a>)}</main></>
}

function Login({ portal }) {
  const p = PORTALS[portal]
  const [isNew, setNew] = useState(false)
  async function submit(e) {
    const { email, password, full_name } = values(e)
    sessionStorage.setItem('portal', portal)
    if (!isNew) return run(db.auth.signInWithPassword({ email, password }))
    const { error } = await db.auth.signUp({ email, password, options: { data: { full_name, role: portal } } })
    if (error) alert(error.message)
  }
  return <form className="card login" style={{ borderTop: `8px solid ${p.color}` }} onSubmit={submit}>
    <h1>{p.name} {isNew ? 'sign up' : 'sign in'}</h1>
    {isNew && <input name="full_name" placeholder="Full name" required />}
    <input name="email" type="email" placeholder="Email" required />
    <input name="password" type="password" placeholder="Password" minLength="6" required />
    <button>{isNew ? 'Create account' : 'Sign in'}</button>
    {portal !== 'staff' && <><button type="button" onClick={() => setNew(!isNew)}>{isNew ? 'I have an account' : 'I am new'}</button><p><a href="#">Choose another portal</a></p></>}
  </form>
}

function Campaign({ c, role, me, mine, reload, user, pledges }) {
  const [list, setList] = useState([])
  const status = c.verification_status || 'pending'
  async function load() {
    if (role === 'farmer') setList((await db.rpc('campaign_backers', { cid: c.id })).data || [])
  }
  useEffect(() => { load() }, [])
  const act = async (q, form) => { if (await run(q)) { form?.reset(); reload() } }
  const invest = e => { const v = values(e); act(db.from('investments').insert({ campaign_id: c.id, investor_id: me, amount: v.amount }), e.target) }
  const update = e => { const v = values(e); act(db.from('campaign_updates').insert({ campaign_id: c.id, title: v.title, content: v.title, is_problem: !!v.problem }), e.target) }
  const review = e => { const v = values(e), ok = e.nativeEvent.submitter.value; act(db.from('campaigns').update({ verification_status: ok, risk: v.risk, payout_date: v.date || null, approved_at: ok === 'approved' ? new Date().toISOString() : null }).eq('id', c.id)) }
  return <article className="card">
    <h3>{c.title}</h3>
    <p>{c.crop_type}, {c.location}<br />Goal {le(c.goal_amount)} over {c.duration_months} months<br />
      Expected ROI {c.roi_percent}% (not guaranteed)<br />Status: {status}. Risk: {c.risk || 'not rated'}. Payout: {c.payout_date || 'not set'}</p>
    {mine.map(i => <p key={i.id}>You put in {le(i.amount)} ({i.status}). Expected back <b>{le(i.amount * (1 + (c.roi_percent || 0) / 100))}</b></p>)}
    {role === 'investor' && status === 'approved' && <form onSubmit={invest}><input name="amount" type="number" min="1" placeholder="Amount in Le" required /><button>Pledge</button></form>}
    {role === 'farmer' && <>
      <h4>Backers</h4>{list.length ? list.map((b, n) => <p key={n}>{b.name}: {le(b.amount)} ({b.status})</p>) : <p>No pledges yet.</p>}
      <form onSubmit={update}><input name="title" placeholder="How is the crop today?" required />
        <label><input name="problem" type="checkbox" style={{ width: 'auto' }} /> Report a problem</label> <button>Post update</button></form></>}
    {role === 'admin' && <form onSubmit={review}>
      <select name="risk" defaultValue={c.risk || 'medium'}><option>low</option><option>medium</option><option>high</option></select>
      <input name="date" type="date" defaultValue={c.payout_date || ''} aria-label="Payout date" />
      <button value="approved">Approve</button><button value="rejected">Reject</button></form>}
    <Escrow c={c} role={role} user={user} reload={reload} pot={role === 'investor' ? null : role === 'admin' ? pledges.filter(i => i.status === 'confirmed').reduce((t, i) => t + Number(i.amount), 0) : list.filter(b => b.status === 'confirmed').reduce((t, b) => t + Number(b.amount), 0)} />
    {(c.campaign_updates || []).map(u => <p key={u.id}>{u.is_problem ? '⚠️ ' : ''}{u.created_at.slice(0, 10)}: {u.title}</p>)}
  </article>
}

function Dashboard({ user }) {
  const [role, setRole] = useState()
  const [tab, setTab] = useState()
  const [campaigns, setCampaigns] = useState([])
  const [investments, setInvestments] = useState([])
  async function reload() {
    setCampaigns((await db.from('campaigns').select('*,campaign_updates(*),funding_milestones(*)').order('created_at', { ascending: false })).data || [])
    setInvestments((await db.from('investments').select('*')).data || [])
  }
  useEffect(() => {
    db.from('users').select('role').eq('id', user.id).single().then(({ data, error }) => {
      const wanted = sessionStorage.getItem('portal')
      sessionStorage.removeItem('portal')
      const mine = data?.role === 'admin' ? 'staff' : data?.role
      if (!PORTALS[mine] || (wanted && wanted !== mine)) {
        alert(error?.message || 'This account belongs to a different portal.')
        return db.auth.signOut()
      }
      location.hash = mine
      setRole(data.role); reload()
    })
  }, [])
  async function start(e) {
    const form = e.target
    if (await run(db.from('campaigns').insert({ ...values(e), owner_id: user.id }))) { form.reset(); reload() }
  }
   if (!role) return <p>Loading…</p>
  if (role === 'farmer') return <Farmer user={user} campaigns={campaigns} investments={investments} reload={reload} />
  if (role === 'investor') return <Investor user={user} campaigns={campaigns} investments={investments} reload={reload} />
    if (role === 'admin') return <Admin user={user} campaigns={campaigns} investments={investments} reload={reload} />
  const p = PORTALS[role === 'admin' ? 'staff' : role]
  const page = tab || p.tabs[0]
  const total = list => le(list.reduce((t, i) => t + Number(i.amount), 0))
  const stats = {
    farmer: [['My campaigns', campaigns.length], ['Pledged to me', total(investments)]],
    investor: [['Open to invest', campaigns.filter(c => c.verification_status === 'approved').length], ['I have pledged', total(investments)]],
    admin: [['Campaigns waiting', campaigns.filter(c => c.verification_status === 'pending').length], ['Confirmed money', total(investments.filter(i => i.status === 'confirmed'))]],
  }[role]
  const cards = campaigns.map(c => { const own = investments.filter(i => i.campaign_id === c.id); return <Campaign key={c.id} c={c} role={role} me={user.id} user={user} reload={reload} pledges={own} mine={role === 'investor' ? own : []} /> })
  return <>
    <header style={{ background: p.color }}><b>🌱 FarmRaise {p.name}</b>
      {p.tabs.map(t => <button key={t} className={t === page ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      <button onClick={() => db.auth.signOut()}>Sign out</button></header>
    <div className="hero"><h1>{p.title}</h1></div>
    <main>
      {page === p.tabs[0] && stats?.map(([label, n]) => <div className="card" key={label}>{label}<h2>{n}</h2></div>)}
      {(page === 'Market' || page === 'My produce') && <Market user={user} role={role} />}
      {page === 'Profile' && <><Profile user={user} />{role === 'farmer' && <Verify user={user} role={role} />}</>}
      {page === 'My campaigns' && <><form className="card" onSubmit={start}><h3>Start a campaign</h3><p>Verify your identity under Profile first.</p>
        {[['title', 'Title'], ['crop_type', 'Crop'], ['location', 'Location'], ['goal_amount', 'Goal in Le', 'number'], ['roi_percent', 'Expected ROI %', 'number'], ['duration_months', 'Months', 'number']]
          .map(([n, label, type]) => <input key={n} name={n} placeholder={label} type={type || 'text'} min="1" required />)}
        <button>Send for approval</button></form>{cards}</>}
      {page === 'Opportunities' && cards}
      {page === 'Approvals' && <><Verify user={user} role={role} />
        <section className="card"><h3>Pledges to confirm</h3>
          {investments.filter(i => i.status === 'pending').map(i => <p key={i.id}>{campaigns.find(c => c.id === i.campaign_id)?.title}: {le(i.amount)} <button onClick={async () => { if (await run(db.from('investments').update({ status: 'confirmed' }).eq('id', i.id))) reload() }}>Confirm</button></p>)}</section>{cards}</>}
    </main></>
}

function App() {
  const [session, setSession] = useState(null)
  const [portal, setPortal] = useState(portalNow())
  useEffect(() => {
    onhashchange = () => setPortal(portalNow())
    db.auth.getSession().then(({ data }) => setSession(data.session))
    db.auth.onAuthStateChange((_, s) => setSession(s))
  }, [])
  if (session) return <Dashboard key={session.user.id} user={session.user} />
  return portal ? <Login key={portal} portal={portal} /> : <Home />
}

createRoot(document.getElementById('root')).render(<App />)