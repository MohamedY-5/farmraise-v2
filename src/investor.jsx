import { useState } from 'react'
import { db, le, run, values } from './db'
import { Market, Profile } from './market'
import './farmer.css'
import './investor.css'
import './admin.css'
import { FarmChart } from './supplies'

const MENU = ['Portfolio', 'Opportunities', 'Crop updates', 'Market', 'Profile']
const stagesOf = c => (c?.funding_milestones || []).filter(m => m.step).sort((a, b) => a.step - b.step)

export default function Investor({ user, campaigns, investments, reload }) {
  const [page, setPage] = useState(MENU[0])
  const [pick, setPick] = useState()
  const active = investments.filter(i => i.status !== 'cancelled')
  const rows = active.map(i => {
    const c = campaigns.find(x => x.id === i.campaign_id)
    return { ...i, c, back: Number(i.amount) * (1 + Number(c?.roi_percent || 0) / 100) }
  }).filter(r => r.c)
  const sum = (list, f) => list.reduce((t, x) => t + f(x), 0)
  const put = sum(rows, r => Number(r.amount))
  const back = sum(rows, r => r.back)
  const released = sum(rows.filter(r => r.status === 'confirmed'), r => r.amount * sum(stagesOf(r.c).filter(m => m.released != null), m => m.percent) / 100)
  const top = Math.max(1, ...rows.map(r => r.back))
  const watch = campaigns.find(c => c.id === pick) || rows[0]?.c
  const updates = rows.map(r => r.c).filter((c, n, all) => all.indexOf(c) === n)
    .flatMap(c => (c.campaign_updates || []).map(u => ({ ...u, farm: c.title })))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))

  async function pledge(e, c) {
    const form = e.target
    const { amount } = values(e)
    if (await run(db.from('investments').insert({ campaign_id: c.id, investor_id: user.id, amount }))) { form.reset(); reload() }
  }

  const gallery = <section className="card"><h3>Crop update gallery</h3>
    {!updates.length && <p>Updates from farms you back appear here.</p>}
    <div className="shots">{updates.map(u => <figure key={u.id}>
      {u.image_url ? <img src={u.image_url} alt={u.title} /> : <div className="noimg">🌱</div>}
      <figcaption>{u.is_problem && <span className="tag high">Problem reported</span>}<b>{u.farm}</b><br />{u.title}<small>{u.created_at.slice(0, 10)}</small></figcaption></figure>)}</div>
  </section>

  return <div className="desk inv">
    <aside>
      <b>🌱 FarmRaise</b><small>Investor desk</small>
      {MENU.map(m => <button key={m} className={m === page ? 'on' : ''} onClick={() => setPage(m)}>{m}</button>)}
      <button className="out" onClick={() => db.auth.signOut()}>Sign out</button>
    </aside>
    <div className="work">
      <div className="top"><div><h1>{page === 'Portfolio' ? 'Investor portfolio and returns' : page}</h1>
        {page === 'Portfolio' && <small>What you put in, what you expect back and how the farms are doing</small>}</div>
        {page !== 'Opportunities' && <button onClick={() => setPage('Opportunities')}>Invest in a farm</button>}</div>

      {page === 'Portfolio' && <>
        <div className="stats">
          <div className="card">Total pledged<strong>{le(put)}</strong><small>{rows.length} pledges</small></div>
          <div className="card">Expected back<strong>{le(back)}</strong><small>{le(back - put)} expected gain, not guaranteed</small></div>
          <div className="card">Problems reported<strong>{updates.filter(u => u.is_problem).length}</strong><small>On farms you back</small></div>
        </div>
        <FarmChart rows={rows} />
        <div className="cols">
          <section className="card"><h3>Returns and payout dates</h3>
            {!rows.length && <p>You have not pledged yet.</p>}
            {rows.map(r => <button className="payout" key={r.id} onClick={() => setPick(r.c.id)}>
              <span className="row"><b>{r.c.title}</b><b>{le(r.back)}</b></span>
              <span className="duo"><i style={{ width: r.amount / top * 100 + '%' }} /><i style={{ width: (r.back - r.amount) / top * 100 + '%' }} /></span>
              <small>Put in {le(r.amount)} ({r.status}). Payout {r.c.payout_date || 'date not set'}</small></button>)}
          </section>
          <section className="card"><h3>Milestone inspection</h3>
            {watch ? <><p><b>{watch.title}</b></p>{stagesOf(watch).map(m => <div className="step" key={m.id}>
              <p><span>{m.title}</span><small>{m.released != null ? 'Released' : m.proof_url ? 'Being checked' : 'Locked'}</small></p>
              <div className={'bar ' + (m.released != null ? 'done' : m.proof_url ? 'wait' : '')}><i /></div></div>)}</> : <p>Pledge to a farm to follow its stages.</p>}
          </section>
        </div>
        {gallery}
      </>}

      {page === 'Opportunities' && <div className="grid">{campaigns.map(c => {
        const open = c.verification_status === 'approved' && !stagesOf(c).some(m => m.released != null)
        return <article className="card" key={c.id}>
          <span className={'tag ' + (c.risk || '')}>{c.risk ? c.risk + ' risk' : 'Not rated'}</span>
          <h3>{c.title}</h3><p>{c.crop_type}, {c.location}</p>
          <p className="row"><span>Goal<br /><b>{le(c.goal_amount)}</b></span><span>Expected ROI<br /><b>{c.roi_percent}%</b></span><span>Term<br /><b>{c.duration_months} mo</b></span></p>
          {open ? <form onSubmit={e => pledge(e, c)}><input name="amount" type="number" min="1" placeholder="Amount in Le" required /><button>Pledge</button></form>
            : <small>{c.verification_status === 'approved' ? 'Funding closed' : 'Waiting for admin approval'}</small>}
        </article>
      })}</div>}
      {page === 'Crop updates' && gallery}
      {page === 'Market' && <div className="grid"><Market user={user} role="investor" /></div>}
      {page === 'Profile' && <Profile user={user} />}
    </div>
  </div>
}