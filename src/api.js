export async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) }
  const hasBody = options.body !== undefined && options.body !== null
  if (hasBody && typeof options.body !== 'string' && !(options.body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json'
    options = { ...options, body: JSON.stringify(options.body) }
  }

  const response = await fetch(path, {
    credentials: 'include',
    ...options,
    headers,
  })

  const text = await response.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    throw new Error(text || 'The server returned an invalid response. Check that Flask is running.')
  }

  if (!response.ok) {
    throw new Error((data && data.error) || 'Request failed.')
  }
  return data
}

export function leadId(value) {
  return String(value).replace(/^db-/, '')
}

export function formatLead(lead) {
  if (!lead) return null
  return {
    ...lead,
    id: `db-${lead.id}`,
    dbId: lead.id,
    score: Number(lead.score) || 0,
    lastActivity: lead.last_activity || lead.lastActivity || '',
    notes: lead.notes || '',
  }
}
