import { useEffect, useState } from 'react'
import { db, le, run } from './db'
import { Verify } from './extras'
import { Market, Profile } from './market'
import './farmer.css'
import './investor.css'
import './admin.css'
import { Supplies } from './supplies'

const MENU = ['Approval queue', 'Milestone verifier', 'Supply requests', 'Oversight ledger', 'Identity checks', 'Market', 'Profile']

export default function Admin({ user, campaigns, investments, reload }) {
  const [page, setPage] = useState(MENU[0])
  const [users, setUsers] = useState([])
  const [kyc, setKyc] = useState([])
  const [shots, setShots] = useState({})
  const [search, setSearch] = useState('')

  const waiting = campaigns.filter(c => !['approved', 'rejected'].includes(c.verification_status))
  const unconfirmed = investments.filter(i => i.status === 'pending')
  const reviews = campaigns.flatMap(c => (c.funding_milestones || []).filter(m => m.step && m.proof_url && m.released == null).map(m => ({ ...m, c })))
  const alerts = campaigns.flatMap(c => (c.campaign_updates || []).filter(u => u.is_problem).map(u => ({ ...u, c })))
  const sum = list => list.reduce((t, i) => t + Number(i.amount), 0)
  const confirmed = investments.filter(i => i.status === 'confirmed')
  const released = campaigns.flatMap(c => c.funding_milestones || []).reduce((t, m) => t + Number(m.released || 0), 0)
  const name = id => users.find(u => u.id === id)?.full_name || users.find(u => u.id === id)?.email || 'Unknown'
  const campaign = id => campaigns.find(c => c.id === id)

  useEffect(() => {
    db.from('users').select('id,full_name,email').then(r => setUsers(r.data || []))
    db.from('kyc').select('user_id,status').then(r => setKyc(r.data || []))
  }, [page])
  useEffect(() => {
    reviews.forEach(m => db.storage.from('private').createSignedUrl(m.proof_url, 3600)
      .then(r => r.data && setShots(s => ({ ...s, [m.id]: r.data.signedUrl }))))
  }, [campaigns])

  const act = async q => { if (await run(q)) reload() }
  function review(e, c) {
    e.preventDefault()
    const f = new FormData(e.target)
    const status = e.nativeEvent.submitter.value
    act(db.from('campaigns').update({ verification_status: status, risk: f.get('risk'), payout_date: f.get('date') || null, approved_at: status === 'approved' ? new Date().toISOString() : null }).eq('id', c.id))
  }

  const ledger = investments.map(i => {
    const c = campaign(i.campaign_id)
    const done = (c?.funding_milestones || []).filter(m => m.released != null).length
    return [c?.title || '', name(c?.owner_id), name(i.investor_id), Number(i.amount), i.status, `${done} of 4`]
  }).filter(r => r.join(' ').toLowerCase().includes(search.toLowerCase()))
  const HEAD = ['Campaign', 'Farmer', 'Investor', 'Amount (Le)', 'Pledge', 'Stages released']
  function exportCsv() {
    const cell = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([[HEAD, ...ledger].map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }))
    link.download = 'farmraise-ledger.csv'
    link.click()
  }

  return <div className="desk inv">
    <aside>
      <b>🌱 FarmRaise</b><small>Oversight and risk</small>
      {MENU.map(m => <button key={m} className={m === page ? 'on' : ''} onClick={() => setPage(m)}>{m}</button>)}
      <button className="out" onClick={() => db.auth.signOut()}>Sign out</button>
    </aside>
    <div className="work">
      <div className="top"><div><h1>{page}</h1><small>Approve campaigns, check proof and follow the money</small></div>
        <button onClick={exportCsv}>Export ledger CSV</button></div>
      <div className="stats">
        <div className="card">Pending approvals<strong>{waiting.length}</strong><small>{unconfirmed.length} pledges to confirm</small></div>
        <div className="card">Stages under review<strong>{reviews.length}</strong><small>Proof sent by farmers</small></div>
        <div className="card">Confirmed money<strong>{le(sum(confirmed))}</strong><small>Spending is under Supply requests</small></div>
        <div className="card">Problem reports<strong>{alerts.length}</strong><small>From field diaries</small></div>
      </div>

      {page === 'Approval queue' && <div className="cols">
        <section className="card"><h3>Campaign requests</h3>
          {!waiting.length && <p>Nothing waiting.</p>}
          {waiting.map(c => <form className="item" key={c.id} onSubmit={e => review(e, c)}>
            <b>{c.title}</b> <span className={'tag ' + (kyc.find(k => k.user_id === c.owner_id)?.status === 'approved' ? 'low' : 'medium')}>{kyc.find(k => k.user_id === c.owner_id)?.status === 'approved' ? 'ID verified' : 'ID not verified'}</span>
            <small>{name(c.owner_id)}. {c.crop_type}, {c.location}. {le(c.goal_amount)}, {c.roi_percent}% over {c.duration_months} months</small>
            <div className="two"><select name="risk" defaultValue="medium" aria-label="Risk"><option>low</option><option>medium</option><option>high</option></select>
              <input name="date" type="date" aria-label="Payout date" required /></div>
            <button value="approved">Approve</button><button value="rejected" className="no" formNoValidate>Reject</button>
          </form>)}
        </section>
        <div>
          <section className="card"><h3>Pledges to confirm</h3>
            {!unconfirmed.length && <p>Nothing waiting.</p>}
            {unconfirmed.map(i => <div className="item" key={i.id}><p className="row"><span>{name(i.investor_id)}<small>{campaign(i.campaign_id)?.title}</small></span><b>{le(i.amount)}</b></p>
              <button onClick={() => confirm('Has this money been received?') && act(db.from('investments').update({ status: 'confirmed' }).eq('id', i.id))}>Confirm received</button></div>)}
          </section>
          <section className="card"><h3>Problem reports</h3>
            {!alerts.length && <p>No problems reported.</p>}
            {alerts.map(u => <p key={u.id}><span className="tag high">{u.created_at.slice(0, 10)}</span> <b>{u.c.title}</b>: {u.title}</p>)}
          </section>
        </div>
      </div>}

      {page === 'Milestone verifier' && <div className="grid">
        {!reviews.length && <section className="card">No proof waiting.</section>}
        {reviews.map(m => <article className="card" key={m.id}>
          {shots[m.id] ? <a href={shots[m.id]} target="_blank" rel="noreferrer"><img src={shots[m.id]} alt={'Proof for ' + m.title} /></a> : <div className="noimg">📷</div>}
          <h3>{m.c.title}</h3><p>Stage {m.step}: {m.title} ({m.percent}%)<br />Farmer: {name(m.c.owner_id)}</p>
          <button onClick={() => confirm('Verify this stage?') && act(db.rpc('release_milestone', { mid: m.id }))}>Verify stage</button>
        </article>)}
      </div>}

      {page === 'Oversight ledger' && <section className="card"><h3>Farmer to investor ledger</h3>
        <input placeholder="Filter by campaign or name" value={search} onChange={e => setSearch(e.target.value)} />
        <div className="scroll"><table><thead><tr>{HEAD.map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{ledger.map((r, n) => <tr key={n}>{r.map((v, k) => <td key={k}>{v}</td>)}</tr>)}</tbody></table></div>
      </section>}
      {page === 'Supply requests' && <Supplies role="admin" campaigns={campaigns} investments={investments} />}
      {page === 'Identity checks' && <Verify user={user} role="admin" />}
      {page === 'Market' && <div className="grid"><Market user={user} role="admin" /></div>}
      {page === 'Profile' && <Profile user={user} />}
    </div>
  </div>
}