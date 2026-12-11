import { useEffect, useState } from 'react'
import { db, le, run, values } from './db'

const upload = async (uid, file) => {
  const path = `${uid}/${Date.now()}-${file.name.replace(/[^\w.]/g, '_')}`
  return (await run(db.storage.from('private').upload(path, file))) && path
}
const view = async path => {
  const tab = window.open()
  const { data, error } = await db.storage.from('private').createSignedUrl(path, 60)
  if (error) { tab.close(); alert(error.message) } else tab.location = data.signedUrl
}

export function Verify({ user, role }) {
  const [rows, setRows] = useState([])
  const load = async () => setRows((await db.from('kyc').select('*')).data || [])
  useEffect(() => { load() }, [])
  async function send(e) {
    const { id, ...v } = values(e)
    const id_path = await upload(user.id, id)
    if (id_path && await run(db.from('kyc').insert({ ...v, id_path }))) load()
  }
  const act = async q => { if (await run(q)) load() }
  if (role === 'admin') return <section className="card"><h3>Farmer verification</h3>
    {rows.filter(k => k.status === 'pending').map(k => <div key={k.user_id}><p>NIN {k.nin}<br />{k.address}, {k.phone}</p>
      <button onClick={() => view(k.id_path)}>View ID</button>
      {['approved', 'rejected'].map(s => <button key={s} onClick={() => act(db.from('kyc').update({ status: s }).eq('user_id', k.user_id))}>{s === 'approved' ? 'Approve' : 'Reject'}</button>)}</div>)}</section>
  const k = rows[0]
  if (k) return <section className="card"><h3>Verification: {k.status}</h3>{k.status === 'rejected' && <button onClick={() => act(db.from('kyc').delete().eq('user_id', user.id))}>Send again</button>}</section>
  return <form className="card" onSubmit={send}><h3>Verify your identity</h3><p>Needed before you can ask for funding. Only you and FarmRaise admins can see this.</p>
    <input name="nin" placeholder="National ID number (NIN)" required /><input name="address" placeholder="Home address" required /><input name="phone" placeholder="Phone number" required />
    <label>Photo of your ID card<input name="id" type="file" accept="image/*,.pdf" required /></label><button>Send for review</button></form>
}

export function Escrow({ c, role, user, pot, reload }) {
  const steps = [...(c.funding_milestones || [])].filter(m => m.step).sort((a, b) => a.step - b.step)
  const paid = steps.reduce((t, m) => t + Number(m.released || 0), 0)
  const act = async q => { if (await run(q)) reload() }
  const proof = async (m, file) => { const path = file && await upload(user.id, file); if (path) act(db.rpc('submit_proof', { mid: m.id, path })) }
  return <><h4>Escrow</h4>{pot != null && <p>Held: {le(pot - paid)}. Released: {le(paid)}</p>}
    {steps.map(m => <p key={m.id}><input type="checkbox" checked={m.released != null} readOnly style={{ width: 'auto' }} /> {m.title} ({m.percent}%) {m.released != null ? le(m.released) : m.proof_url ? 'proof sent' : ''}
      {role === 'farmer' && m.released == null && c.verification_status === 'approved' && <input type="file" accept="image/*" aria-label={'Proof for ' + m.title} onChange={e => proof(m, e.target.files[0])} />}
      {role === 'admin' && m.released == null && m.proof_url && <><button onClick={() => view(m.proof_url)}>View proof</button><button onClick={() => confirm('Release this stage?') && act(db.rpc('release_milestone', { mid: m.id }))}>Release</button></>}</p>)}</>
}

export function Market({ user, role }) {
  const [items, setItems] = useState([])
  const [orders, setOrders] = useState([])
  async function load() {
    setItems((await db.from('marketplace_listings').select('*')).data || [])
    setOrders((await db.from('market_orders').select('*,marketplace_listings(product_name)')).data || [])
  }
  useEffect(() => { load() }, [])
  const act = async (q, form) => { if (await run(q)) { form.reset(); load() } }
  const mine = items.filter(i => role !== 'farmer' || i.seller_id === user.id)
  return <section className="card"><h3>B2B market</h3>
    {role === 'farmer' && <form onSubmit={e => act(db.from('marketplace_listings').insert(values(e)), e.target)}>
      <p>Opens after your first escrow release.</p><input name="product_name" placeholder="Produce" required /><input name="available_volume" type="number" min="1" placeholder="Kg available" required /><input name="price_per_kg" type="number" min="1" placeholder="Price per kg (Le)" required /><button>List produce</button></form>}
    {mine.map(i => <div key={i.id}><p>{i.product_name}: {i.available_volume} kg at {le(i.price_per_kg)}</p>
      {role === 'investor' && i.available_volume > 0 && <form onSubmit={e => act(db.rpc('place_order', { lid: i.id, qty: values(e).kg }), e.target)}><input name="kg" type="number" min="1" max={i.available_volume} placeholder="Kg" required /><button>Order</button></form>}</div>)}
    <h4>Orders</h4>{orders.map(o => <p key={o.id}>{o.marketplace_listings?.product_name}, {o.kg} kg: {le(o.total)} (fee {le(o.fee)})</p>)}</section>
}
