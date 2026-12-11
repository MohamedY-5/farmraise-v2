import { useEffect, useState } from 'react'
import { db, le, run, values } from './db'
import { Verify } from './extras'
import { Market, Profile } from './market'
import './farmer.css'
import './admin.css'
import { Supplies } from './supplies'

const MENU = ['Campaign studio', 'Escrow milestones', 'Requests', 'Identity', 'Market', 'Profile']
const put = async (bucket, uid, file) => {
  const path = `${uid}/${Date.now()}.${file.name.split('.').pop()}`
  return (await run(db.storage.from(bucket).upload(path, file))) && path
}

export default function Farmer({ user, campaigns, investments, reload }) {
  const [page, setPage] = useState(MENU[0])
  const [pick, setPick] = useState()
  const [backers, setBackers] = useState([])
  const [kyc, setKyc] = useState('not sent')
  const c = campaigns.find(x => x.id === pick) || campaigns[0]
  useEffect(() => { db.from('kyc').select('status').then(r => setKyc(r.data?.[0]?.status || 'not sent')) }, [page])
  useEffect(() => { if (c) db.rpc('campaign_backers', { cid: c.id }).then(r => setBackers(r.data || [])) }, [c?.id, investments])

  const sum = (list, key) => list.reduce((t, x) => t + Number(x[key] || 0), 0)
  const mine = investments.filter(i => i.campaign_id === c?.id)
  const pledged = sum(mine, 'amount')
  const held = sum(mine.filter(i => i.status === 'confirmed'), 'amount')
  const steps = (c?.funding_milestones || []).filter(m => m.step).sort((a, b) => a.step - b.step)
  const released = sum(steps, 'released')
  const funded = c ? Math.min(100, Math.round(pledged / c.goal_amount * 100)) : 0

  async function send(e, query) {
    const form = e.target
    if (await run(query)) { form.reset(); reload() }
  }
  const start = e => send(e, db.from('campaigns').insert({ ...values(e), owner_id: user.id }))
  async function post(e) {
    const form = e.target
    const { title, photo, problem } = values(e)
    let image_url = null
    if (photo.size) {
      const path = await put('produce', user.id, photo)
      if (!path) return
      image_url = db.storage.from('produce').getPublicUrl(path).data.publicUrl
    }
    if (await run(db.from('campaign_updates').insert({ campaign_id: c.id, title, content: title, is_problem: !!problem, image_url }))) { form.reset(); reload() }
  }
  async function proof(m, file) {
    const path = file && await put('private', user.id, file)
    if (path && await run(db.rpc('submit_proof', { mid: m.id, path }))) reload()
  }

  const roadmap = <section className="card"><h3>Season roadmap</h3>
    {!c && <p>Start a campaign to see your stages.</p>}
    {steps.map(m => <div className="step" key={m.id}>
      <p><b>{m.step}. {m.title}</b><span>{m.released != null ? 'Verified' : m.proof_url ? 'Waiting for admin' : `${m.percent}% locked`}</span></p>
      <div className={'bar ' + (m.released != null ? 'done' : m.proof_url ? 'wait' : '')}><i /></div>
      {m.released == null && c.verification_status === 'approved' && <label className="proof">Upload proof photo<input type="file" accept="image/*" onChange={e => proof(m, e.target.files[0])} /></label>}
    </div>)}
  </section>

  return <div className="desk">
    <aside>
      <b>🌱 FarmRaise</b><small>Producer workspace</small>
      {MENU.map(m => <button key={m} className={m === page ? 'on' : ''} onClick={() => setPage(m)}>{m}</button>)}
      <button className="out" onClick={() => db.auth.signOut()}>Sign out</button>
    </aside>
    <div className="work">
      <h1>{page === MENU[0] ? 'Farmer campaign and escrow studio' : page}</h1>
      {campaigns.length > 1 && <select value={c.id} onChange={e => setPick(e.target.value)} aria-label="Campaign">{campaigns.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</select>}

      {page === MENU[0] && <>
        <div className="stats">
          <div className="card">Identity<strong>{kyc}</strong><small>Needed to ask for funding</small></div>
          <div className="card">Campaign target<strong>{le(c?.goal_amount)}</strong><small>{funded}% pledged, {le(pledged)}</small><div className="bar wait"><i style={{ width: funded + '%' }} /></div></div>
          <div className="card">Confirmed in escrow<strong>{le(held)}</strong><small>Use it through Requests</small></div>
        </div>
        <div className="cols">
          <div>
            <section className="card"><h3>Field diary {c && `: ${c.title}`}</h3>
              {c && <form onSubmit={post}><input name="title" placeholder="How is the crop today?" required />
                <input name="photo" type="file" accept="image/*" aria-label="Field photo" />
                <label><input name="problem" type="checkbox" /> There is a problem</label> <button>Post update</button></form>}
              <div className="shots">{(c?.campaign_updates || []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).map(u =>
                <figure key={u.id}>{u.image_url ? <img src={u.image_url} alt={u.title} /> : <div className="noimg">🌱</div>}<figcaption>{u.is_problem && '⚠️ '}{u.title}<small>{u.created_at.slice(0, 10)}</small></figcaption></figure>)}</div>
            </section>
            <section className="card"><h3>New campaign</h3><form className="two" onSubmit={start}>
              {[['title', 'Title'], ['crop_type', 'Crop'], ['location', 'District'], ['goal_amount', 'Goal in Le', 'number'], ['roi_percent', 'Expected ROI %', 'number'], ['duration_months', 'Months', 'number']]
                .map(([n, label, type]) => <input key={n} name={n} placeholder={label} type={type || 'text'} min="1" required />)}
              <button>Send for approval</button></form></section>
          </div>
          <div>{roadmap}
            <section className="card"><h3>Your backers</h3>{backers.length ? backers.map((b, n) => <p className="row" key={n}><span>{b.name}<small>{b.status}</small></span><b>{le(b.amount)}</b></p>) : <p>No pledges yet.</p>}</section>
          </div>
        </div>
      </>}
      {page === 'Escrow milestones' && roadmap}
      {page === 'Requests' && <Supplies role="farmer" campaigns={campaigns} investments={investments} />}
      {page === 'Identity' && <Verify user={user} role="farmer" />}
      {page === 'Market' && <div className="grid"><Market user={user} role="farmer" /></div>}
      {page === 'Profile' && <Profile user={user} />}
    </div>
  </div>
}