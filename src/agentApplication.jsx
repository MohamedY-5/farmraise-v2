
import { useEffect, useState } from 'react'
import { db } from './db'

export default function AgentApplication() {
  const [user, setUser] = useState(null)
  const [application, setApplication] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    loadApplication()
  }, [])

  async function loadApplication() {
    const { data: { user }, error: authError } = await db.auth.getUser()

    if (authError || !user) {
      setLoading(false)
      return
    }

    setUser(user)

    const { data, error } = await db
      .from('agent_applications')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()

    if (error) {
      alert(error.message)
    } else {
      setApplication(data)
    }

    setLoading(false)
  }

  async function submitApplication(e) {
    e.preventDefault()

    if (!user) {
      alert('Please sign in before applying.')
      return
    }

    setSubmitting(true)

    const form = new FormData(e.currentTarget)

    const applicationData = {
      user_id: user.id,
      applicant_name: form.get('applicant_name'),
      applicant_email: user.email,
      applicant_phone: form.get('applicant_phone'),
      applicant_district: form.get('applicant_district'),
      applicant_chiefdom: form.get('applicant_chiefdom'),
      qualification: form.get('qualification'),
      institution: form.get('institution'),
      years_experience: Number(form.get('years_experience') || 0),
      specialization: form.get('specialization'),
      crops_experience: form.get('crops_experience'),
      experience_summary: form.get('experience_summary'),
      reference_name: form.get('reference_name'),
      reference_contact: form.get('reference_contact'),
      application_source: 'online',
      submitted_by: null,
      status: 'pending'
    }

    const { data, error } = await db
      .from('agent_applications')
      .insert(applicationData)
      .select()
      .single()

    setSubmitting(false)

    if (error) {
      alert(error.message)
      return
    }

    setApplication(data)
    alert('Your application has been submitted successfully.')
  }

  if (loading) {
    return <div className="agent-application">Loading application...</div>
  }

  if (!user) {
    return <div className="agent-application">Please sign in to continue.</div>
  }

  if (application) {
    return (
      <main className="agent-application">
        <h1>Field Agent Application</h1>
        <p>Your application has been received.</p>

        <section>
          <h3>Application status</h3>
          <strong>{application.status.toUpperCase()}</strong>
          <p>
            {application.status === 'pending' &&
              'Your application is waiting for admin review.'}

            {application.status === 'approved' &&
              'Your application has been approved. Follow the invitation instructions sent to your email.'}

            {application.status === 'rejected' &&
              'Your application was not approved. Please review any feedback below.'}
          </p>

          {application.admin_notes && (
            <div>
              <h3>Admin feedback</h3>
              <p>{application.admin_notes}</p>
            </div>
          )}
        </section>
      </main>
    )
  }

  return (
    <main className="agent-application">
      <h1>Become a FarmRaise Field Agent</h1>
      <p>
        Complete this application to be considered for a Field Agent position.
        Our team will review your information.
      </p>

      <form onSubmit={submitApplication}>
        <h3>Personal information</h3>

        <label>Full name</label>
        <input name="applicant_name" required />

        <label>Email address</label>
        <input value={user.email || ''} disabled />

        <label>Phone number</label>
        <input name="applicant_phone" type="tel" required />

        <label>District</label>
        <input name="applicant_district" required />

        <label>Chiefdom</label>
        <input name="applicant_chiefdom" required />

        <h3>Education and experience</h3>

        <label>Highest qualification</label>
        <input name="qualification" required />

        <label>Institution</label>
        <input name="institution" />

        <label>Years of experience</label>
        <input
          name="years_experience"
          type="number"
          min="0"
          defaultValue="0"
          required
        />

        <label>Area of specialization</label>
        <input name="specialization" required />

        <label>What crops or agricultural activities have you worked with?</label>
        <textarea name="crops_experience" rows="3" required />

        <label>Describe your relevant experience</label>
        <textarea name="experience_summary" rows="5" required />

        <h3>Reference</h3>

        <label>Reference person's name</label>
        <input name="reference_name" required />

        <label>Reference person's phone or email</label>
        <input name="reference_contact" required />

        <button type="submit" disabled={submitting}>
          {submitting ? 'Submitting...' : 'Submit application'}
        </button>
      </form>
    </main>
  )
}
