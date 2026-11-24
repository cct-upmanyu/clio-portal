import { useEffect, useId, useRef, useState } from 'react'
import Button from '../ui/Button'
import Modal from '../ui/Modal'
import { EditIcon } from '../ui/icons'
import { inputClass, inputErrorClass, labelClass } from '../auth/styles'
import { MATTER_STAGES, MATTER_STATUSES, stageColor } from '../../utils/matterStages'

const fromMatter = (matter) => ({
  name: matter.rawName || '',
  openedOn: matter.openedOn ? String(matter.openedOn).slice(0, 10) : '',
  stage: matter.rawStage || '',
  status: matter.status || 'Open',
})

const SERVER_FIELDS = { name: 'name', openedOn: 'openedOn', stage: 'stage', status: 'status' }

function Field({ id, label, error, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="text-[13px] text-danger">{error}</p>}
    </div>
  )
}

// Edits a matter's name, opened date, stage and status. Only the fields that changed are sent.
// onSave(changes) resolves { saved: true } or { fieldErrors } from the server.
function EditMatterDialog({ open, matter, onSave, onClose }) {
  const id = useId()
  const [form, setForm] = useState(() => (matter ? fromMatter(matter) : fromMatter({})))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  // Filled only when the dialog opens, so a list refresh while it's open doesn't wipe what's typed
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open && !wasOpen.current && matter) {
      setForm(fromMatter(matter))
      setErrors({})
    }
    wasOpen.current = open
  }, [open, matter])

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))
  const fieldProps = (key) => ({
    id: `${id}-${key}`,
    value: form[key],
    onChange: set(key),
    'aria-invalid': Boolean(errors[key]) || undefined,
    'aria-describedby': errors[key] ? `${id}-${key}-error` : undefined,
    className: errors[key] ? inputErrorClass : inputClass,
  })

  // A stage CRM has that isn't in our list yet stays selectable
  const stageOptions = form.stage && !MATTER_STAGES.some((s) => s.label === form.stage)
    ? [{ label: form.stage }, ...MATTER_STAGES]
    : MATTER_STAGES

  const handleSubmit = async (e) => {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) {
      setErrors({ name: 'Enter a matter name' })
      return
    }
    const before = fromMatter(matter)
    const changes = {}
    if (name !== before.name) changes.name = name
    if (form.openedOn !== before.openedOn) changes.openedOn = form.openedOn || null
    if (form.stage !== before.stage) changes.stage = form.stage || null
    if (form.status !== before.status) changes.status = form.status
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    setSaving(true)
    try {
      const result = await onSave(changes)
      if (result.saved) onClose()
      else if (result.fieldErrors) {
        setErrors(Object.fromEntries(Object.entries(result.fieldErrors).filter(([key]) => SERVER_FIELDS[key]).map(([key, msg]) => [SERVER_FIELDS[key], msg])))
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      title="Edit matter details"
      description={matter ? `${matter.number} · ${matter.name}` : undefined}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form={`${id}-form`} icon={EditIcon} loading={saving}>Save changes</Button>
        </>
      )}
    >
      <form id={`${id}-form`} noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field id={`${id}-name`} label="Matter name" error={errors.name}>
          <input type="text" maxLength={255} autoComplete="off" {...fieldProps('name')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-openedOn`} label="Opened" error={errors.openedOn}>
            <input type="date" {...fieldProps('openedOn')} />
          </Field>
          <Field id={`${id}-status`} label="Status" error={errors.status}>
            <select {...fieldProps('status')}>
              {MATTER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        </div>
        <Field id={`${id}-stage`} label="Stage" error={errors.stage}>
          <div className="relative">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-2.5 -translate-y-1/2 rounded-full"
              style={{ backgroundColor: form.stage ? stageColor(form.stage) : 'transparent' }}
            />
            <select {...fieldProps('stage')} className={`${fieldProps('stage').className} pl-8`}>
              <option value="">No stage</option>
              {stageOptions.map((s) => <option key={s.label} value={s.label}>{s.label}</option>)}
            </select>
          </div>
        </Field>
        <p className="text-[13px] text-muted">Zoho CRM usually keeps the stage up to date. A change in CRM later replaces what's set here.</p>
      </form>
    </Modal>
  )
}

export default EditMatterDialog
