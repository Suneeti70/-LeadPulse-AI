// Single source of truth for lead constants and the ML model feature structure.
export const SOURCES = ['Website', 'Property Listings', 'Paid Ads', 'Referral', 'Campaigns']
export const STATUSES = ['New', 'Contacted', 'Interested', 'Converted', 'Not Interested']

export const FEATURE_DEFAULTS = {
  age: 35, job: 'management', marital: 'married', education: 'tertiary',
  default: 'no', balance: 1500, housing: 'yes', loan: 'no', contact: 'cellular',
  day: 15, month: 'may', campaign: 1, pdays: -1, previous: 0, poutcome: 'unknown',
}

export const FEATURE_FIELDS = [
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
  { key: 'poutcome', label: 'Previous campaign result', options: ['unknown', 'failure', 'other', 'success'] },
]

const NUMERIC = ['age', 'balance', 'day', 'campaign', 'pdays', 'previous']

export function toModelPayload(features) {
  const out = { ...features }
  NUMERIC.forEach((key) => { out[key] = Number(features[key]) })
  return out
}
