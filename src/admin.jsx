
import { useEffect, useState } from 'react'
import { db, le, run } from './db'
import { Verify } from './extras'
import { Market, Profile } from './market'
import './Farmer.css'
import './investor.css'
import './admin.css'
import { Supplies } from './supplies'

const MENU = [
  'Approval queue',
  'Agent Applications',
  'Milestone verifier',
  'Supply requests',
  'Oversight ledger',
  'Identity checks',
  'Market',
  'Profile'
]

export default function Admin({ user, campaigns, investments, reload }) {
  const [page, setPage] = useState(MENU[0])
  const [users, setUsers] = useState([])
  const [kyc, setKyc] = useState([])
  const [shots, setShots] = useState({})
  const [search, setSearch] = useState('')
  const [applications, setApplications] = useState([])
  const [loadingApplications, setLoadingApplications] = useState(false)
  const [processingApplication, setProcessingApplication] = useState(null)

  const waiting = campaigns.filter(
    c => !['approved', 'rejected'].includes(c.verification_status)
  )

  const unconfirmed = investments.filter(i => i.status === 'pending')

  const reviews = campaigns.flatMap(c =>
    (c.funding_milestones || [])
      .filter(m => m.step && m.proof_url && m.released == null)
      .map(m => ({ ...m, c }))
  )

  const alerts = campaigns.flatMap(c =>
    (c.campaign_updates || [])
      .filter(u => u.is_problem)
      .map(u => ({ ...u, c }))
  )

  const sum = list =>
    list.reduce((t, i) => t + Number(i.amount || 0), 0)

  const confirmed = investments.filter(i => i.status === 'confirmed')

  const released = campaigns
    .flatMap(c => c.funding_milestones || [])
    .reduce((t, m) => t + Number(m.released || 0), 0)

  const name = id =>
    users.find(u => u.id === id)?.full_name ||
    users.find(u => u.id === id)?.email ||
    'Unknown'

  const campaign = id => campaigns.find(c => c.id === id)

  useEffect(() => {
    async function loadUsers() {
      const [userResult, kycResult] = await Promise.all([
        db.from('users').select('id,full_name,email'),
        db.from('kyc').select('user_id,status')
      ])

      if (userResult.error) console.error(userResult.error)
      if (kycResult.error) console.error(kycResult.error)

      setUsers(userResult.data || [])
      setKyc(kycResult.data || [])
    }

    loadUsers()
  }, [])

  async function loadApplications() {
    setLoadingApplications(true)

    const { data, error } = await db
      .from('agent_applications')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      alert(error.message)
      setLoadingApplications(false)
      return
    }

    setApplications(data || [])
    setLoadingApplications(false)
  }

  useEffect(() => {
    if (page === 'Agent Applications') {
      loadApplications()
    }
  }, [page])

  useEffect(() => {
    reviews.forEach(m => {
      db.storage
        .from('private')
        .createSignedUrl(m.proof_url, 3600)
        .then(r => {
          if (r.data) {
            setShots(s => ({
              ...s,
              [m.id]: r.data.signedUrl
            }))
          }
        })
    })
  }, [campaigns])

  const act = async q => {
    if (await run(q)) reload()
  }

  function review(e, c) {
    e.preventDefault()

    const f = new FormData(e.currentTarget)
    const status = e.nativeEvent.submitter.value

    act(
      db
        .from('campaigns')
        .update({
          verification_status: status,
          risk: f.get('risk'),
          payout_date: f.get('date') || null,
          approved_at:
            status === 'approved'
              ? new Date().toISOString()
              : null
        })
        .eq('id', c.id)
    )
  }

  async function reviewApplication(e, application) {
    e.preventDefault()

    const form = new FormData(e.currentTarget)
    const decision = e.nativeEvent.submitter.value
    const admin_notes = form.get('admin_notes') || ''

    await processApplication(application, decision, admin_notes)
  }

  async function processApplication(application, decision, admin_notes = '') {
    if (processingApplication) return

    setProcessingApplication(application.id)

    try {
      if (decision === 'more_info') {
        const { error } = await db
          .from('agent_applications')
          .update({
            status: 'more_info',
            admin_notes,
            reviewed_by: user.id,
            reviewed_at: new Date().toISOString()
          })
          .eq('id', application.id)

        if (error) throw error

        alert('Request for more information saved.')
      } else {
        const { data, error } = await db.functions.invoke(
          'approve-agent-application',
          {
            body: {
              application_id: application.id,
              decision,
              admin_notes
            }
          }
        )

        if (error) throw error

        if (data?.error) {
          throw new Error(data.error)
        }

        if (decision === 'approved') {
          if (data.email_sent) {
            alert('Agent activated and invitation email sent.')
          } else {
            alert(
              'Agent activation completed, but the invitation email was not sent. Check your Resend configuration.'
            )
          }
        } else {
          alert('Application rejected.')
        }
      }

      await loadApplications()
    } catch (error) {
      console.error('Agent application review error:', error)
      alert(error.message || 'Could not process this application.')
    } finally {
      setProcessingApplication(null)
    }
  }

  const ledger = investments
    .map(i => {
      const c = campaign(i.campaign_id)
      const done = (c?.funding_milestones || [])
        .filter(m => m.released != null).length

      return [
        c?.title || '',
        name(c?.owner_id),
        name(i.investor_id),
        Number(i.amount),
        i.status,
        `${done} of 4`
      ]
    })
    .filter(r =>
      r.join(' ').toLowerCase().includes(search.toLowerCase())
    )

  const HEAD = [
    'Campaign',
    'Farmer',
    'Investor',
    'Amount (Le)',
    'Pledge',
    'Stages released'
  ]

  function exportCsv() {
    const cell = v =>
      `"${String(v)
        .replace(/^[=+\-@]/, "'$&")
        .replace(/"/g, '""')}"`

    const link = document.createElement('a')

    link.href = URL.createObjectURL(
      new Blob(
        [[HEAD, ...ledger]
          .map(r => r.map(cell).join(','))
          .join('\n')],
        { type: 'text/csv' }
      )
    )

    link.download = 'farmraise-ledger.csv'
    link.click()

    URL.revokeObjectURL(link.href)
  }

  const pendingApplications = applications.filter(
    a => a.status === 'pending'
  ).length

  return (
    <div className="desk inv">
      <aside>
        <b>🌱 FarmRaise</b>
        <small>Oversight and risk</small>

        {MENU.map(m => (
          <button
            key={m}
            className={m === page ? 'on' : ''}
            onClick={() => setPage(m)}
          >
            {m}
            {m === 'Agent Applications' && pendingApplications > 0
              ? ` (${pendingApplications})`
              : ''}
          </button>
        ))}

        <button
          className="out"
          onClick={() => db.auth.signOut()}
        >
          Sign out
        </button>
      </aside>

      <div className="work">
        <div className="top">
          <div>
            <h1>{page}</h1>
            <small>
              Approve campaigns, check proof and follow the money
            </small>
          </div>

          <button onClick={exportCsv}>
            Export ledger CSV
          </button>
        </div>

        <div className="stats">
          <div className="card">
            Pending approvals
            <strong>{waiting.length}</strong>
            <small>{unconfirmed.length} pledges to confirm</small>
          </div>

          <div className="card">
            Stages under review
            <strong>{reviews.length}</strong>
            <small>Proof sent by farmers</small>
          </div>

          <div className="card">
            Confirmed money
            <strong>{le(sum(confirmed))}</strong>
            <small>Spending is under Supply requests</small>
          </div>

          <div className="card">
            Problem reports
            <strong>{alerts.length}</strong>
            <small>From field diaries</small>
          </div>
        </div>

        {/* CAMPAIGN APPROVALS */}

        {page === 'Approval queue' && (
          <div className="cols">
            <section className="card">
              <h3>Campaign requests</h3>

              {!waiting.length && <p>Nothing waiting.</p>}

              {waiting.map(c => (
                <form
                  className="item"
                  key={c.id}
                  onSubmit={e => review(e, c)}
                >
                  <b>{c.title}</b>

                  <span
                    className={
                      'tag ' +
                      (kyc.find(k => k.user_id === c.owner_id)
                        ?.status === 'approved'
                        ? 'low'
                        : 'medium')
                    }
                  >
                    {kyc.find(k => k.user_id === c.owner_id)
                      ?.status === 'approved'
                      ? 'ID verified'
                      : 'ID not verified'}
                  </span>

                  <small>
                    {name(c.owner_id)}. {c.crop_type}, {c.location}.
                    {' '}{le(c.goal_amount)}, {c.roi_percent}% over
                    {' '}{c.duration_months} months
                  </small>

                  <div className="two">
                    <select
                      name="risk"
                      defaultValue="medium"
                      aria-label="Risk"
                    >
                      <option>low</option>
                      <option>medium</option>
                      <option>high</option>
                    </select>

                    <input
                      name="date"
                      type="date"
                      aria-label="Payout date"
                      required
                    />
                  </div>

                  <button value="approved">
                    Approve
                  </button>

                  <button
                    value="rejected"
                    className="no"
                    formNoValidate
                  >
                    Reject
                  </button>
                </form>
              ))}
            </section>

            <div>
              <section className="card">
                <h3>Pledges to confirm</h3>

                {!unconfirmed.length && <p>Nothing waiting.</p>}

                {unconfirmed.map(i => (
                  <div className="item" key={i.id}>
                    <p className="row">
                      <span>
                        {name(i.investor_id)}
                        <small>
                          {campaign(i.campaign_id)?.title}
                        </small>
                      </span>

                      <b>{le(i.amount)}</b>
                    </p>

                    <button
                      onClick={() =>
                        confirm('Has this money been received?') &&
                        act(
                          db
                            .from('investments')
                            .update({ status: 'confirmed' })
                            .eq('id', i.id)
                        )
                      }
                    >
                      Confirm received
                    </button>
                  </div>
                ))}
              </section>

              <section className="card">
                <h3>Problem reports</h3>

                {!alerts.length && <p>No problems reported.</p>}

                {alerts.map(u => (
                  <p key={u.id}>
                    <span className="tag high">
                      {u.created_at?.slice(0, 10)}
                    </span>
                    {' '}
                    <b>{u.c.title}</b>: {u.title}
                  </p>
                ))}
              </section>
            </div>
          </div>
        )}

        {/* AGENT APPLICATIONS */}

        {page === 'Agent Applications' && (
          <section className="card">
            <div className="row">
              <div>
                <h3>Field agent applications</h3>
                <p>
                  Review qualifications, experience and references
                  before accepting applicants into the FarmRaise
                  field network.
                </p>
              </div>

              <button
                onClick={loadApplications}
                disabled={loadingApplications}
              >
                {loadingApplications ? 'Refreshing...' : 'Refresh'}
              </button>
            </div>

            <div className="stats">
              <div className="card">
                Total applications
                <strong>{applications.length}</strong>
              </div>

              <div className="card">
                Awaiting review
                <strong>{pendingApplications}</strong>
              </div>

              <div className="card">
                Approved
                <strong>
                  {applications.filter(a => a.status === 'approved').length}
                </strong>
              </div>

              <div className="card">
                More information
                <strong>
                  {applications.filter(a => a.status === 'more_info').length}
                </strong>
              </div>
            </div>

            {loadingApplications && <p>Loading applications...</p>}

            {!loadingApplications && !applications.length && (
              <p>No agent applications have been submitted yet.</p>
            )}

            {applications.map(a => {
              const applicant = users.find(u => u.id === a.user_id)
              const isProcessing = processingApplication === a.id

              return (
                <article className="item" key={a.id}>
                  <div className="row">
                    <div>
                      <h3>
                        {a.applicant_name ||
                          applicant?.full_name ||
                          'Unknown applicant'}
                      </h3>

                      <small>
                        {a.applicant_email ||
                          applicant?.email ||
                          'No email available'}
                      </small>
                    </div>

                    <span
                      className={
                        'tag ' +
                        (a.status === 'approved'
                          ? 'low'
                          : a.status === 'rejected'
                            ? 'high'
                            : 'medium')
                      }
                    >
                      {a.status}
                    </span>
                  </div>

                  <p>
                    <b>Application date:</b>{' '}
                    {a.created_at
                      ? new Date(a.created_at).toLocaleDateString()
                      : 'Unknown'}
                  </p>

                  <div className="two">
                    <div>
                      <p><b>Phone</b></p>
                      <p>{a.applicant_phone || 'Not provided'}</p>
                    </div>

                    <div>
                      <p><b>District</b></p>
                      <p>{a.applicant_district || 'Not provided'}</p>
                    </div>

                    <div>
                      <p><b>Chiefdom</b></p>
                      <p>{a.applicant_chiefdom || 'Not provided'}</p>
                    </div>

                    <div>
                      <p><b>Qualification</b></p>
                      <p>{a.qualification || 'Not provided'}</p>
                    </div>

                    <div>
                      <p><b>Institution</b></p>
                      <p>{a.institution || 'Not provided'}</p>
                    </div>

                    <div>
                      <p><b>Years of experience</b></p>
                      <p>{a.years_experience ?? 0} years</p>
                    </div>

                    <div>
                      <p><b>Specialization</b></p>
                      <p>{a.specialization || 'Not provided'}</p>
                    </div>
                  </div>

                  <p>
                    <b>Crops and farming systems experience:</b><br />
                    {a.crops_experience || 'Not provided'}
                  </p>

                  <p>
                    <b>Experience summary:</b><br />
                    {a.experience_summary || 'Not provided'}
                  </p>

                  <p>
                    <b>Reference:</b>{' '}
                    {a.reference_name || 'Not provided'}
                  </p>

                  <p>
                    <b>Reference contact:</b>{' '}
                    {a.reference_contact || 'Not provided'}
                  </p>

                  {a.cv_path && (
                    <p>
                      <b>CV file:</b> {a.cv_path}
                    </p>
                  )}

                  {a.certificate_path && (
                    <p>
                      <b>Certificate file:</b> {a.certificate_path}
                    </p>
                  )}

                  {a.admin_notes && (
                    <div className="card">
                      <b>Previous admin notes</b>
                      <p>{a.admin_notes}</p>
                    </div>
                  )}

                  {/* PENDING OR MORE INFORMATION APPLICATIONS */}

                  {a.status !== 'approved' &&
                    a.status !== 'rejected' && (
                      <form
                        onSubmit={e => reviewApplication(e, a)}
                      >
                        <label>Review notes</label>

                        <textarea
                          name="admin_notes"
                          placeholder="Explain your decision or request additional information..."
                          defaultValue={a.admin_notes || ''}
                          rows="4"
                        />

                        <div className="two">
                          <button
                            type="submit"
                            value="approved"
                            disabled={isProcessing}
                          >
                            Approve application
                          </button>

                          <button
                            type="submit"
                            value="more_info"
                            disabled={isProcessing}
                          >
                            Request more information
                          </button>
                        </div>

                        <button
                          type="submit"
                          value="rejected"
                          className="no"
                          disabled={isProcessing}
                        >
                          Reject application
                        </button>

                        {isProcessing && (
                          <p>Processing application...</p>
                        )}
                      </form>
                    )}

                  {/* ALREADY APPROVED APPLICATIONS */}

                  {a.status === 'approved' && (
                    <div className="card">
                      {a.activation_completed_at && (
                        <p>
                          <strong>Agent account activated.</strong>
                        </p>
                      )}

                      {!a.activation_completed_at && (
                        <p>
                          Application approved. Agent account activation
                          has not yet been completed.
                        </p>
                      )}

                      {a.invitation_sent_at ? (
                        <p>
                          Invitation sent: {' '}
                          {new Date(a.invitation_sent_at).toLocaleString()}
                        </p>
                      ) : (
                        <>
                          <p>
                            No invitation has been recorded as sent.
                          </p>

                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() =>
                              processApplication(a, 'approved', a.admin_notes || '')
                            }
                          >
                            {isProcessing
                              ? 'Processing...'
                              : 'Activate agent and send invitation'}
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {a.status === 'rejected' && (
                    <p>This application has been rejected.</p>
                  )}
                </article>
              )
            })}
          </section>
        )}

        {/* MILESTONE VERIFICATION */}

        {page === 'Milestone verifier' && (
          <div className="grid">
            {!reviews.length && (
              <section className="card">
                No proof waiting.
              </section>
            )}

            {reviews.map(m => (
              <article className="card" key={m.id}>
                {shots[m.id] ? (
                  <a
                    href={shots[m.id]}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <img
                      src={shots[m.id]}
                      alt={'Proof for ' + m.title}
                    />
                  </a>
                ) : (
                  <div className="noimg">📷</div>
                )}

                <h3>{m.c.title}</h3>

                <p>
                  Stage {m.step}: {m.title} ({m.percent}%)<br />
                  Farmer: {name(m.c.owner_id)}
                </p>

                <button
                  onClick={() =>
                    confirm('Verify this stage?') &&
                    act(
                      db.rpc('release_milestone', {
                        mid: m.id
                      })
                    )
                  }
                >
                  Verify stage
                </button>
              </article>
            ))}
          </div>
        )}

        {/* OVERSIGHT LEDGER */}

        {page === 'Oversight ledger' && (
          <section className="card">
            <h3>Farmer to investor ledger</h3>

            <input
              placeholder="Filter by campaign or name"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />

            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {HEAD.map(h => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {ledger.map((r, n) => (
                    <tr key={n}>
                      {r.map((v, k) => (
                        <td key={k}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p>
              Total released: <b>{le(released)}</b>
            </p>
          </section>
        )}

        {/* OTHER ADMIN SECTIONS */}

        {page === 'Supply requests' && (
          <Supplies
            role="admin"
            campaigns={campaigns}
            investments={investments}
          />
        )}

        {page === 'Identity checks' && (
          <Verify user={user} role="admin" />
        )}

        {page === 'Market' && (
          <div className="grid">
            <Market user={user} role="admin" />
          </div>
        )}

        {page === 'Profile' && (
          <Profile user={user} />
        )}
      </div>
    </div>
  )
}
