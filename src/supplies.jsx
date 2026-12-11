import { useEffect, useState } from 'react'
import { db, le, run, values } from './db'

const used = r => r.status === 'sent' || r.status === 'received'
function useRequests() {
  const [list, setList] = useState([])
  const load = async () => setList((await db.from('supply_requests').select('*').order('created_at', { ascending: false })).data || [])
  useEffect(() => { load() }, [])
  return [list, load]
}

export function Supplies({ role, campaigns, investments }) {
  const [list, load] = useRequests()
  const [items, setItems] = useState([])
  const [pick, setPick] = useState()
  const loadShop = async () => setItems((await db.from('shop_items').select('*').order('name')).data || [])
  useEffect(() => { loadShop() }, [])
  const approved = campaigns.filter(c => c.verification_status === 'approved')
  const cid = pick || approved[0]?.id
  const act = async (q, form) => { if (await run(q)) { form?.reset(); load(); loadShop() } }
  const total = (id, test) => list.filter(r => r.campaign_id === id && test(r)).reduce((t, r) => t + Number(r.cost), 0)
  const money = c => {
    const pot = investments.filter(i => i.campaign_id === c.id && i.status === 'confirmed').reduce((t, i) => t + Number(i.amount), 0)
    const done = (c.funding_milestones || []).filter(m => m.released != null).length
    const balance = pot - total(c.id, r => r.status === 'received')
    const reserved = total(c.id, r => r.status === 'sent' || (r.status === 'requested' && r.item_id))
    const open = pot * Math.min(done + 1, 4) / 4 - total(c.id, r => used(r) || (r.status === 'requested' && r.item_id))
    return { balance, reserved, open: Math.max(0, open), locked: pot * (4 - Math.min(done + 1, 4)) / 4 }
  }
  function buy(e, item) {
    const form = e.target
    const { qty } = values(e)
    if (confirm(`Buy ${qty} x ${item.name} for ${le(qty * item.price + Number(item.delivery_fee))} including delivery?`)) act(db.rpc('buy_item', { cid, iid: item.id, qty: Number(qty) }), form)
  }
    async function addItem(e) {
    e.preventDefault()
    const form = e.target
    const { photo, ...item } = Object.fromEntries(new FormData(form))
    try {
      if (photo.size) {
        const { data } = await db.auth.getSession()
        const path = `${data.session.user.id}/${Date.now()}.${photo.name.split('.').pop()}`
        const up = await db.storage.from('produce').upload(path, photo)
        if (up.error) throw up.error
        item.image_url = db.storage.from('produce').getPublicUrl(path).data.publicUrl
      }
      const { error } = await db.from('shop_items').insert(item)
      if (error) throw error
      alert(item.name + ' added to the store')
      form.reset()
      loadShop()
    } catch (err) {
      alert('Could not add item: ' + err.message)
    }
  }
  function handle(e, r) {
    e.preventDefault()
    const f = new FormData(e.target)
    const reject = e.nativeEvent.submitter.value === 'reject'
    act(db.rpc('handle_request', { rid: r.id, final_cost: reject ? null : f.get('cost') || r.cost, ref: f.get('ref') }))
  }
  return <>
    <section className="card"><h3>Escrow wallet</h3>
      {!approved.length && <p>No approved campaign yet.</p>}
      {approved.map(c => { const m = money(c); return <p className="row" key={c.id}><span>{c.title}<small>Open to spend now: {le(m.open)}. Locked for later stages: {le(m.locked)}. Reserved for orders: {le(m.reserved)}</small></span><b>{le(m.balance)}</b></p> })}
    </section>

    {role !== 'investor' && <section className="card"><h3>Farm store</h3>
      <small>Paid from your open stage money. One delivery fee per order.</small>
      {role === 'farmer' && approved.length > 1 && <select value={cid} onChange={e => setPick(e.target.value)} aria-label="Pay from">{approved.map(c => <option key={c.id} value={c.id}>Pay from {c.title}</option>)}</select>}
      {!items.length && <p>The store has no items yet.</p>}
      <div className="shots">{items.filter(i => role === 'admin' || i.available).map(i => <figure key={i.id}>
        {i.image_url ? <img src={i.image_url} alt={i.name} /> : <div className="noimg">🌾</div>}
        <figcaption><b>{i.name}</b><small>{i.kind}, per {i.unit}</small>{le(i.price)}<small>Delivery {le(i.delivery_fee)}</small>
          {role === 'farmer' && cid && <form onSubmit={e => buy(e, i)}><input name="qty" type="number" min="1" defaultValue="1" aria-label="Quantity" required /><button>Buy</button></form>}
          {role === 'admin' && <button onClick={() => act(db.from('shop_items').update({ available: !i.available }).eq('id', i.id))}>{i.available ? 'Hide' : 'Show'}</button>}
          {role === 'admin' && <button onClick={() => { const fee = prompt('Delivery fee (Le)', i.delivery_fee); if (fee) act(db.from('shop_items').update({ delivery_fee: Number(fee) }).eq('id', i.id)) }}>Delivery fee</button>}
        </figcaption></figure>)}</div>
    </section>}

    {role === 'admin' && <form className="card" onSubmit={addItem}><h3>Add store item</h3>
      <select name="kind" aria-label="Type">{['Seeds', 'Fertiliser', 'Tools', 'Other'].map(k => <option key={k}>{k}</option>)}</select>
      <input name="name" placeholder="Item name" required /><input name="unit" placeholder="Unit, e.g. 50 kg bag" required />
      <input name="price" type="number" min="1" placeholder="Price (Le)" required />
      <input name="delivery_fee" type="number" min="0" placeholder="Delivery fee per order (Le)" required />
      <input name="photo" type="file" accept="image/*" aria-label="Photo" /><button>Add item</button></form>}

    {role === 'farmer' && cid && <form className="card" onSubmit={e => { const form = e.target; act(db.from('supply_requests').insert({ ...values(e), campaign_id: cid, kind: 'Workers' }), form) }}>
      <h3>Pay workers</h3>
      <input name="details" placeholder="Work, worker names and mobile money numbers" required />
      <input name="amount" type="number" min="1" placeholder="Total pay (Le)" required />
      <button>Request payment</button></form>}

    <section className="card"><h3>Orders and payments</h3>
      {!list.length && <p>Nothing yet.</p>}
      {list.map(r => <div className="item" key={r.id}>
        <p className="row"><span><b>{r.kind}</b>: {r.details}<small>{campaigns.find(c => c.id === r.campaign_id)?.title}, {campaigns.find(c => c.id === r.campaign_id)?.location}, {r.created_at.slice(0, 10)}</small></span><b>{le(r.cost || r.amount)}</b></p>
        <small>{{ requested: 'Waiting for FarmRaise', sent: 'On the way', received: 'Received', rejected: 'Rejected' }[r.status]}{r.reference && `. Reference: ${r.reference}`}</small>
        {role === 'farmer' && r.status === 'sent' && <button onClick={() => act(db.rpc('receive_request', { rid: r.id }))}>I received it</button>}
        {role === 'admin' && r.status === 'requested' && <form onSubmit={e => handle(e, r)}>
          {!r.item_id && <input name="cost" type="number" min="1" defaultValue={r.amount} aria-label="Amount to send" />}
          <input name="ref" placeholder={r.item_id ? 'Delivery note number' : 'Mobile money transaction ID'} />
          <button>Mark sent</button><button value="reject" className="no">Reject</button></form>}
      </div>)}
    </section>
  </>
}

export function FarmChart({ rows }) {
  const [list] = useRequests()
  const farms = [...new Set(rows.map(r => r.c))].map(c => {
    const mine = rows.filter(r => r.c === c)
    const put = mine.reduce((t, r) => t + Number(r.amount), 0)
    const done = (c.funding_milestones || []).filter(m => m.released != null).length
    return { title: c.title, done, put, back: mine.reduce((t, r) => t + r.back, 0) }
  })
  const top = Math.max(1, ...farms.map(f => f.back))
  const W = Math.max(farms.length * 140, 420)
  return <section className="card"><h3>How your farms are doing</h3>
    {!farms.length ? <p>Pledge to a farm to see its chart.</p> : <div className="scroll"><svg viewBox={`0 0 ${W} 220`} style={{ width: '100%', minWidth: W, maxHeight: 260 }} role="img" aria-label="Amount pledged and expected back for each farm">
      {farms.map((f, n) => <g key={n} transform={`translate(${n * 140 + 20},0)`}>
        {[[f.put, '#003629', 0], [f.back, '#D97707', 46]].map(([v, fill, x]) => <g key={x}>
          <rect x={x} y={170 - v / top * 140} width="40" height={v / top * 140} fill={fill} />
          <text x={x + 20} y={164 - v / top * 140} fontSize="10" textAnchor="middle">{Number(v).toLocaleString()}</text></g>)}
        <text x="43" y="188" fontSize="12" textAnchor="middle">{f.title.slice(0, 18)}</text>
        <text x="43" y="204" fontSize="11" textAnchor="middle" fill="#707974">{f.done} of 4 stages verified</text>
      </g>)}
    </svg></div>}
    <small>Green: you pledged. Amber: expected back, not guaranteed. Amounts in Le.</small>
    {list.filter(used).slice(0, 5).map(r => <p className="row" key={r.id}><span>{r.kind}: {r.details}<small>Spent on your farm, {r.status}</small></span><b>{le(r.cost)}</b></p>)}
  </section>
}