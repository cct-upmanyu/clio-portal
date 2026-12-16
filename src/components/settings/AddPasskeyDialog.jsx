import { useState } from 'react'
import Button from '../ui/Button'
import Modal from '../ui/Modal'
import BackupCodesPanel, { SavedCodesCheckbox } from '../auth/BackupCodesPanel'
import { inputClass, labelClass } from '../auth/styles'
import ConfirmIdentityStep, { STEP_UP_CACHE_KEY } from './ConfirmIdentityStep'
import ConfirmPasswordStep from './ConfirmPasswordStep'
import { useMfaStepUpMutation, useStartAddPasskeyMutation, useVerifyNewPasskeyMutation } from '../../redux/api/authApi'
import { codeErrorMessage, useStepUpFailureHandler } from '../../hooks/useStepUpErrors'
import { PasskeyPromptError, createPasskey } from '../../utils/passkeys'
import { toast } from '../../utils/toast'

const STEPS = {
  confirm: { n: 1, title: 'Confirm it\'s you' },
  create: { n: 2, title: 'Create your passkey' },
  codes: { n: 3, title: 'Save your backup codes' },
}

const CONFIRM_FORM_ID = 'add-passkey-confirm'
const CREATE_FORM_ID = 'add-passkey-create'

// Adding a passkey: confirm it's you → name it and create it on this device.
// enabling: turning two-step verification on for the first time, so confirm with the password
// instead, and finish by showing the new backup codes.
function AddPasskeyDialog({ open, onClose, enabling = false, email }) {
  const [, stepUpState] = useMfaStepUpMutation({ fixedCacheKey: STEP_UP_CACHE_KEY })
  const [startAddPasskey] = useStartAddPasskeyMutation()
  const [verifyNewPasskey] = useVerifyNewPasskeyMutation()
  const handleFailure = useStepUpFailureHandler(onClose)

  const [step, setStep] = useState('confirm')
  const [notice, setNotice] = useState('')
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [recoveryCodes, setRecoveryCodes] = useState(null)
  const [saved, setSaved] = useState(false)
  const busy = stepUpState.isLoading || creating

  const goTo = (next) => {
    setStep(next)
    setError('')
  }

  const handleError = (err) => {
    if (err instanceof PasskeyPromptError) return setError(err.message)
    if (handleFailure(err)) return
    if (err?.data?.code === 'STEP_UP_REQUIRED') {
      // Confirmation expired (5 min) or used up: start again from step 1
      setNotice(err.data.message || 'Please confirm it\'s you again to continue.')
      goTo('confirm')
      return
    }
    setError(codeErrorMessage(err))
  }

  // From the click on "Create passkey": Safari only opens the passkey prompt in response to a click
  const create = async () => {
    if (busy) return
    setError('')
    setCreating(true)
    try {
      const { data: { options } } = await startAddPasskey().unwrap()
      const response = await createPasskey(options)
      const { data } = await verifyNewPasskey({ response, label: label.trim() || undefined }).unwrap()
      if (data.recoveryCodes?.length) {
        setRecoveryCodes(data.recoveryCodes)
        goTo('codes')
        return
      }
      toast.success('Passkey added', { description: `"${data.label || 'Passkey'}" can now be used to sign in.` })
      onClose()
    } catch (err) {
      handleError(err)
    } finally {
      setCreating(false)
    }
  }

  const footer = {
    confirm: (
      <>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" form={CONFIRM_FORM_ID} loading={busy}>{busy ? 'Checking…' : 'Continue'}</Button>
      </>
    ),
    create: (
      <>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" form={CREATE_FORM_ID} loading={creating}>
          {creating ? 'Waiting for your device…' : enabling ? 'Create passkey and turn on' : 'Create passkey'}
        </Button>
      </>
    ),
    codes: (
      <Button
        disabled={!saved}
        onClick={() => {
          toast.success('Two-step verification is on', { description: 'You\'ll confirm with your passkey each time you sign in.' })
          onClose()
        }}
      >
        Done
      </Button>
    ),
  }[step]

  const totalSteps = recoveryCodes || enabling ? 3 : 2

  return (
    <Modal
      open={open}
      onClose={onClose}
      // Once backup codes are on screen, only "Done" closes it so they aren't lost by accident
      dismissible={!busy && step !== 'codes'}
      title={step === 'confirm' && enabling ? 'Confirm your password' : STEPS[step].title}
      description={`${enabling ? 'Turn on two-step verification' : 'Add passkey'} · Step ${STEPS[step].n} of ${totalSteps}`}
      footer={footer}
    >
      {step === 'confirm' && (enabling ? (
        <ConfirmPasswordStep key={notice} formId={CONFIRM_FORM_ID} notice={notice} onConfirmed={() => goTo('create')} onClose={onClose} />
      ) : (
        <ConfirmIdentityStep key={notice} formId={CONFIRM_FORM_ID} notice={notice} onConfirmed={() => goTo('create')} onClose={onClose} />
      ))}

      {step === 'create' && (
        <form id={CREATE_FORM_ID} onSubmit={(e) => { e.preventDefault(); create() }} noValidate className="flex flex-col gap-4">
          <p className="text-sm leading-normal text-body">
            Your device will ask you to confirm with Face ID, Touch ID, Windows Hello or your screen lock. The passkey stays on
            your device (or your iCloud / Google account) and is never shared with us.
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="passkey-label" className={labelClass}>Device name <span className="font-normal text-muted">(optional)</span></label>
            <input
              id="passkey-label"
              value={label}
              onChange={(e) => { setLabel(e.target.value); setError('') }}
              autoFocus
              maxLength={100}
              placeholder="e.g. Work laptop"
              aria-describedby={error ? 'add-passkey-error' : 'passkey-label-hint'}
              className={inputClass}
            />
            {error
              ? <span id="add-passkey-error" role="alert" className="text-[13px] text-danger">{error}</span>
              : <span id="passkey-label-hint" className="text-xs text-muted">Helps you tell your passkeys apart.</span>}
          </div>
        </form>
      )}

      {step === 'codes' && recoveryCodes && (
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-normal text-body">
            If you ever lose your passkey, sign in with one of these codes instead. Each code works once.
          </p>
          <BackupCodesPanel codes={recoveryCodes} email={email} />
          <SavedCodesCheckbox checked={saved} onChange={setSaved} />
        </div>
      )}
    </Modal>
  )
}

export default AddPasskeyDialog
