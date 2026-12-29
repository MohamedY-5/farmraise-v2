
import { useEffect, useState } from 'react'
import { db } from './db'

export default function AgentDashboard({ user }) {
  const [agent, setAgent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadAgent() {
      const { data, error } = await db
        .from('agents')
        .select('id, district, chiefdom, status, created_at')
        .eq('user_id', user.id)
        .maybeSingle()

      if (error) {
        setError(error.message)
      } else if (!data) {
        setError('Your agent record could not be found. Please contact FarmRaise support.')
      } else {
        setAgent(data)
      }

      setLoading(false)
    }

    loadAgent()
  }, [user.id])

  if (loading) {
    return <p>Loading your Field Agent dashboard...</p>
  }

  return (
    <>
      <header style={{ background: '#3F5E45' }}>
        <b>🌱 FarmRaise Field Agent</b>

        <button onClick={() => db.auth.signOut()}>
          Sign out
        </button>
      </header>

      <div className="hero">
        <h1>Field Agent Dashboard</h1>
        <p>Welcome, {user.user_metadata?.full_name || user.email}</p>
      </div>

      <main>
        {error ? (
          <section className="card">
            <h2>Account information</h2>
            <p>{error}</p>
          </section>
        ) : (
          <>
            <section className="card">
              <h2>Your agent profile</h2>

              <p><strong>Name:</strong> {user.user_metadata?.full_name || 'Field Agent'}</p>
              <p><strong>Email:</strong> {user.email}</p>
              <p><strong>District:</strong> {agent.district || 'Not assigned'}</p>
              <p><strong>Chiefdom:</strong> {agent.chiefdom || 'Not assigned'}</p>
              <p><strong>Status:</strong> {agent.status}</p>
            </section>

            <section className="card">
              <h2>Field Agent Workspace</h2>
              <p>
                Your FarmRaise agent account is active.
                Your assigned field activities and responsibilities
                will appear here as they are made available.
              </p>
            </section>
          </>
        )}
      </main>
    </>
  )
}
