import { useEffect, useState } from 'react'
import { db, le, run, values } from './db'
import './market.css'

const SPLIT = [['Investors', 65, '#1d3a2d'], ['Farmer', 30, '#3f6b3d'], ['FarmRaise', 5, '#c1760f']]

export function Market({ user, role }) {
  const [tab, setTab] = useState('Harvest lots')
  const [lots, setLots] = useState([])
  const [orders, setOrders] = useState([])
  const [meters, setMeters] = useState([])
  const [mine, setMine] = useState([])
  const [pick, setPick] = useState()
  const [kg, setKg] = useState('')
  const [mode, setMode] = useState('platform')
  const [chat, setChat] = useState()
  const [msgs, setMsgs] = useState([])
  const buyer = role === 'buyer' || role === 'investor'

  async function load() {
    setLots((await db.from('marketplace_listings').select('*').order('created_at', { ascending: false })).data || [])
    setOrders((await db.from('market_orders').select('*,marketplace_listings(product_name,seller_id)').order('created_at', { ascending: false })).data || [])
    setMeters((await db.rpc('campaign_sales')).data || [])
    if (role === 'farmer') setMine((await db.from('campaigns').select('id,title')).data || [])
  }
  useEffect(() => { load() }, [])
  const order = orders.find(o => o.id === chat) || orders[0]
  const loadChat = async () => order && setMsgs((await db.from('order_messages').select('*').eq('order_id', order.id).order('created_at')).data || [])
  useEffect(() => { loadChat(); const t = setInterval(loadChat, 5000); return () => clearInterval(t) }, [order?.id])

  const lot = lots.find(l => l.id === pick) || lots.find(l => l.available_volume > 0)
  const subtotal = Number(kg || 0) * Number(lot?.price_per_kg || 0)
  const delivery = mode === 'platform' ? 20 : 0

  async function buy(e) {
    const v = values(e)
    if (await run(db.rpc('place_order', { lid: lot.id, qty: Number(kg), addr: v.address || '', tel: v.phone, mode }))) { setKg(''); setChat(); load() }
  }
  async function post(e) {
    const form = e.target
    const { photo, campaign_id, ...v } = values(e)
    const path = `${user.id}/${Date.now()}.${photo.name.split('.').pop()}`
    if (!await run(db.storage.from('produce').upload(path, photo))) return
    const image_url = db.storage.from('produce').getPublicUrl(path).data.publicUrl
    if (await run(db.from('marketplace_listings').insert({ ...v, campaign_id: campaign_id || null, image_url }))) { form.reset(); load(); setTab('Harvest lots') }
  }
  async function say(e) {
    const form = e.target
    const { body } = values(e)
    if (await run(db.from('order_messages').insert({ order_id: order.id, body }))) { form.reset(); loadChat() }
  }
  const act = async q => { if (await run(q)) load() }

  const tabs = ['Harvest lots', 'Revenue split', 'Delivery and chat', ...(role === 'farmer' ? ['Post harvest lot'] : [])]

  const meter = <>{!meters.length && tab === 'Revenue split' && <section className="box">Sales meters appear for campaigns you own or back.</section>}
    {meters.map(m => {
      const done = m.target > 0 ? Math.min(100, m.sold / m.target * 100) : 0
      return <section className="box" key={m.id}>
        <div className="head"><div><h3>Campaign sales and payout meter <span className="pill">{done.toFixed(1)}% filled</span></h3><small>{m.title}. {Number(m.kg).toLocaleString()} kg paid for</small></div>
          <div className="sum"><small>Paid sales</small><b>{le(m.sold)} / {le(m.target)}</b></div></div>
        <div className="meter">{SPLIT.map(([n, p, color]) => <i key={n} style={{ width: done * p / 100 + '%', background: color }} />)}</div>
        <div className="three">{SPLIT.map(([n, p, color]) => <div className="cut" key={n}><span style={{ color }}>■</span> {n} ({p}%)<b>{le(m.sold * p / 100)}</b><small>Target {le(m.target * p / 100)}</small></div>)}</div>
      </section>
    })}</>

  const lotList = <div>
    <h3>Harvest lots (priced by weight)</h3>
    {!lots.length && <section className="box">No farmer has posted produce yet.</section>}
    {lots.map(l => <article className={'box lot' + (buyer && l.id === lot?.id ? ' on' : '')} key={l.id}>
      {l.image_url ? <img src={l.image_url} alt={l.product_name} /> : <div className="ph">🌾</div>}
      <div>
        <span className="pill right">{l.available_volume > 0 ? 'In stock' : 'Sold out'}</span>
        <h3>{l.product_name}</h3><small>{l.seller_name || 'Farmer'}{l.location && `, ${l.location}`}</small>
        <div className="three facts"><span><small>Price per kg</small>{le(l.price_per_kg)}</span><span><small>Available</small>{Number(l.available_volume).toLocaleString()} kg</span><span><small>Minimum order</small>{Number(l.min_kg).toLocaleString()} kg</span></div>
        {buyer && l.available_volume > 0 && (l.id === lot?.id
          ? <p><label>Order weight (kg) <input className="kg" type="number" min={Math.min(l.min_kg, l.available_volume)} max={l.available_volume} value={kg} onChange={e => setKg(e.target.value)} /></label> Subtotal: <b>{le(subtotal)}</b></p>
          : <button className="ghost" onClick={() => { setPick(l.id); setKg('') }}>Select lot</button>)}
      </div>
    </article>)}
  </div>

  const side = <div>
    {buyer && lot && <form className="box" onSubmit={buy}>
      <h3>Delivery option</h3>
      <div className="opts">{[['platform', 'FarmRaise delivery', '+ ' + le(20)], ['pickup', 'Collect it yourself', le(0)]].map(([k, n, c]) => <button type="button" key={k} className={mode === k ? 'opt on' : 'opt'} onClick={() => setMode(k)}>{n}<small>{c}</small></button>)}</div>
      {mode === 'platform' && <input name="address" placeholder="Delivery address" required />}
      <input name="phone" placeholder="Your phone" required />
      <p className="line"><span>Crop subtotal ({kg || 0} kg)</span><span>{le(subtotal)}</span></p>
      <p className="line"><span>Delivery fee</span><span>{le(delivery)}</span></p>
      <p className="line total"><span>Total</span><span>{le(subtotal + delivery)}</span></p>
      <button disabled={!Number(kg)}>Place order</button>
    </form>}
    <section className="box"><h3>Delivery and logistics chat</h3>
      {!order ? <p>The chat opens once there is an order.</p> : <>
        <select value={order.id} onChange={e => setChat(e.target.value)} aria-label="Order">{orders.map(o => <option key={o.id} value={o.id}>{o.marketplace_listings?.product_name}, {o.kg} kg, {o.created_at.slice(0, 10)}</option>)}</select>
        <small>{le(Number(order.total) + Number(order.delivery_fee))}. {order.paid ? 'Paid' : 'Not paid yet'}. {order.status}. {order.delivery === 'platform' ? `Deliver to ${order.address}` : 'Buyer collects'}. {order.phone}</small>
        <div className="chat">{msgs.map(m => <div key={m.id} className={m.sender_id === user.id ? 'msg me' : 'msg'}><small>{m.sender_id === user.id ? 'You' : m.sender_role === 'admin' ? 'FarmRaise' : m.sender_role}, {m.created_at.slice(11, 16)}</small>{m.body}</div>)}</div>
        <form className="send" onSubmit={say}><input name="body" placeholder="Arrange pickup or delivery" maxLength="1000" required /><button>Send</button></form>
        {role === 'admin' && !order.paid && <button onClick={() => confirm('Has payment been received?') && act(db.rpc('mark_paid', { oid: order.id }))}>Mark paid</button>}
        {order.status === 'placed' && order.marketplace_listings?.seller_id === user.id && <button onClick={() => act(db.rpc('advance_order', { oid: order.id }))}>Mark shipped</button>}
        {order.status === 'shipped' && order.buyer_id === user.id && <button onClick={() => act(db.rpc('advance_order', { oid: order.id }))}>I received it</button>}
      </>}
    </section>
  </div>

  return <div className="mkt">
    <nav>{tabs.map(t => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</nav>
    <h2>B2B crop marketplace and revenue split</h2><small>Buy harvests by weight straight from farmers and arrange delivery in chat. Paid sales fill the payout meter.</small>
    {(tab === 'Harvest lots' || tab === 'Revenue split') && meter}
    {tab === 'Harvest lots' && <div className="split">{lotList}{side}</div>}
    {tab === 'Delivery and chat' && side}
    {tab === 'Post harvest lot' && <form className="box" onSubmit={post}><h3>Post harvest lot</h3>
      <input name="product_name" placeholder="Crop and grade" required />
      <input name="available_volume" type="number" min="1" placeholder="Kg in store" required />
      <input name="price_per_kg" type="number" min="0.01" step="0.01" placeholder="Price per kg (Le)" required />
      <input name="min_kg" type="number" min="1" placeholder="Minimum order (kg)" required />
      <select name="campaign_id" aria-label="Campaign"><option value="">Not from a funded campaign</option>{mine.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
      <input name="photo" type="file" accept="image/*" aria-label="Photo" required />
      <button>Post lot</button></form>}
  </div>
}

export function Profile({ user }) {
  const [p, setP] = useState()
  useEffect(() => { db.from('users').select('*').eq('id', user.id).single().then(r => setP(r.data)) }, [])
  async function save(e) { if (await run(db.from('users').update(values(e)).eq('id', user.id))) alert('Saved') }
  if (!p) return null
  return <form className="card" onSubmit={save}><h3>Profile and settings</h3><p>{p.email}</p>
    <input name="full_name" defaultValue={p.full_name || ''} placeholder="Full name" required />
    <input name="phone" defaultValue={p.phone || ''} placeholder="Phone" />
    <input name="district" defaultValue={p.district || ''} placeholder="District" />
    <button>Save</button></form>
}