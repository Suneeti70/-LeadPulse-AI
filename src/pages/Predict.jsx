
import { useState } from 'react'
import { Gauge, Loader2 } from 'lucide-react'
import { Badge } from '../components/ui.jsx'
import { api } from '../api.js'

const initialForm = {
  age: 35,
  job: 'management',
  marital: 'married',
  education: 'tertiary',
  default: 'no',
  balance: 1500,
  housing: 'yes',
  loan: 'no',
  contact: 'cellular',
  day: 15,
  month: 'may',
  campaign: 1,
  pdays: -1,
  previous: 0,
  poutcome: 'unknown'
}

export default function Predict() {
  const [form, setForm] = useState(initialForm)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const update = (key, value) => {
    setForm(previous => ({ ...previous, [key]: value }))
  }

  const predict = async (event) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    setResult(null)

    try {
      const data = await api('/api/predict', {
        method: 'POST',
        body: {
          ...form,
          age: Number(form.age),
          balance: Number(form.balance),
          day: Number(form.day),
          campaign: Number(form.campaign),
          pdays: Number(form.pdays),
          previous: Number(form.previous),
        },
      })
      setResult(data)
    } catch (err) {
      setError(err.message || 'Cannot connect to Flask. Check that it is running on port 5000.')
    } finally {
      setLoading(false)
    }
  }

  const fields = [
    { key: 'age', label: 'Age', type: 'number' },
    { key: 'job', label: 'Job', options: ['admin.', 'blue-collar', 'entrepreneur', 'housemaid', 'management', 'retired', 'self-employed', 'services', 'student', 'technician', 'unemployed', 'unknown'] },
    { key: 'marital', label: 'Marital status', options: ['married', 'single', 'divorced'] },
    { key: 'education', label: 'Education', options: ['primary', 'secondary', 'tertiary', 'unknown'] },
    { key: 'default', label: 'Credit default', options: ['no', 'yes'] },
    { key: 'balance', label: 'Account balance', type: 'number' },
    { key: 'housing', label: 'Housing loan', options: ['no', 'yes'] },
    { key: 'loan', label: 'Personal loan', options: ['no', 'yes'] },
    { key: 'contact', label: 'Contact method', options: ['cellular', 'telephone', 'unknown'] },
    { key: 'day', label: 'Contact day', type: 'number' },
    { key: 'month', label: 'Contact month', options: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] },
    { key: 'campaign', label: 'Contacts in this campaign', type: 'number' },
    { key: 'pdays', label: 'Days since previous contact (-1 = never)', type: 'number' },
    { key: 'previous', label: 'Previous contacts', type: 'number' },
    { key: 'poutcome', label: 'Previous campaign result', options: ['unknown', 'failure', 'other', 'success'] }
  ]

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Predict Lead Score</h1>
        <p className="text-sm text-muted mt-1">
          Enter bank-marketing customer details to test the trained ML model.
        </p>
      </div>

      <form onSubmit={predict} className="card p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {fields.map(field => (
            <label key={field.key} className="block text-sm">
              <span className="block mb-1 text-muted">{field.label}</span>
              {field.options ? (
                <select
                  className="input w-full"
                  value={form[field.key]}
                  onChange={e => update(field.key, e.target.value)}
                >
                  {field.options.map(option => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              ) : (
                <input
                  className="input w-full"
                  type={field.type}
                  required
                  value={form[field.key]}
                  onChange={e => update(field.key, e.target.value)}
                />
              )}
            </label>
          ))}
        </div>

        <button className="btn btn-primary" type="submit" disabled={loading}>
          {loading ? <Loader2 size={15} className="animate-spin" /> : <Gauge size={15} />}
          {loading ? 'Predicting...' : 'Predict Score'}
        </button>
      </form>

      {error && (
        <div className="card p-4 text-sm text-red-600">{error}</div>
      )}

      {result && (
        <div className="card p-5 space-y-3">
          <h2 className="font-semibold">Prediction Result</h2>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-4xl font-semibold">{result.intent_score}</span>
            <span className="text-muted">/ 100</span>
            <Badge category={result.category} />
          </div>
          <p className="text-sm">
            Predicted subscription: <strong>{result.predicted_subscription}</strong>
          </p>
          <p className="text-sm text-muted">
            Model probability: {(result.probability * 100).toFixed(1)}%
          </p>
          <p className="text-xs text-muted">
            This is a bank-marketing prototype prediction, not a validated
            real-estate lead score.
          </p>
        </div>
      )}
    </div>
  )
}
