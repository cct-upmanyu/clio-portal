// The Deal stages in Zoho CRM, in the CRM's order, with the CRM's colours. The portal stores the stage
// as text, so a stage added in CRM later still shows (grey dot) until it's added here.
export const MATTER_STAGES = [
  { label: 'Hired', color: '#1b7a9c' },
  { label: 'No stage assigned', color: '#f2c230' },
  { label: 'Intake Form Submitted', color: '#a8a8a8' },
  { label: 'Under investigation', color: '#6457f0' },
  { label: 'Probable Cause', color: '#8fd17a' },
  { label: 'Case Filed/Indicted', color: '#c2b04a' },
  { label: 'Directive Filed', color: '#b5ac4f' },
  { label: 'MRP/MTAG', color: '#f2b33d' },
  { label: 'Trial', color: '#5a6577' },
  { label: 'VOLCO', color: '#e86ae0' },
  { label: 'On PTI', color: '#c6ebb5' },
  { label: 'Disposed', color: '#1e7fe0' },
  { label: 'Modify Disposition', color: '#f5b8f0' },
  { label: 'Expunction/Non-Disclosure', color: '#5aacf0' },
  { label: 'Google Review Done', color: '#22a84a' },
  { label: 'Not Guilty', color: '#22a84a' },
  { label: 'Dismissed', color: '#22a84a' },
  { label: 'Withdrew', color: '#d9262e' },
  { label: 'Incompetent', color: '#d9262e' },
  { label: 'Subbed Out', color: '#d9262e' },
]

export const MATTER_STATUSES = ['Open', 'Pending', 'Closed']

const UNKNOWN_COLOR = '#a8a8a8'
const byLabel = Object.fromEntries(MATTER_STAGES.map((s) => [s.label.toLowerCase(), s.color]))

export const stageColor = (stage) => byLabel[String(stage || '').trim().toLowerCase()] || UNKNOWN_COLOR
