import { useState } from 'react'
import Button from '../ui/Button'
import Modal from '../ui/Modal'
import OtpInput, { OTP_LENGTH } from '../auth/OtpInput'
import { linkClass } from '../auth/styles'
import { useRemoveFactorMutation, useRemoveFactorPasskeyOptionsMutation } from '../../redux/api/authApi'
import { codeErrorMessage, useStepUpFailureHandler } from '../../hooks/useStepUpErrors'
import { PasskeyPromptError, factorName, factorType, passkeysSupported, signWithPasskey } from '../../utils/passkeys'
import { toast } from '../../utils/toast'

const FORM_ID = 'remove-authenticator'

// Confirmed with one of the user's OTHER factors, which proves the one that stays works: a code from
// another authenticator app, or another passkey. Backup codes aren't accepted here.
// otherFactors: the user's factors except this one.
function RemoveAuthenticatorDialog({ factor, otherFactors = [], onClose }) {
  const [removeFactor, { isLoading }] = useRemoveFactorMutation()
  const [removeFactorPasskeyOptions] = useRemoveFactorPasskeyOptionsMutation()
  const handleFailure = useStepUpFailureHandler(onClose)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [passkeyBusy, setPasskeyBusy] = useState(false)
  const [chosenMode, setChosenMode] = useState(null)

  const name = factorName(factor)
  const hasOtherPasskey = otherFactors.some((other) => factorType(other) === 'passkey')
  const available = [
    ...(hasOtherPasskey && passkeysSupported() ? ['passkey'] : []),
    ...(otherFactors.some((other) => factorType(other) === 'totp') ? ['code'] : []),
  ]
  // null: nothing this browser can confirm with (only other passkeys, and no passkey support here)
  const mode = available.includes(chosenMode) ? chosenMode : available[0] ?? null
  const busy = isLoading || passkeyBusy

  const removed = () => {
    toast.success(`${factorType(factor) === 'passkey' ? 'Passkey' : 'Authenticator'} removed`, {
      description: `"${name}" can no longer be used to sign in.`,
    })
    onClose()
  }

  const failed = (err) => {
    if (err instanceof PasskeyPromptError) return setError(err.message)
    if (handleFailure(err)) return
    setError(codeErrorMessage(err))
    setCode('')
    setAttempt((n) => n + 1)
  }

  // From the click on Remove: Safari only opens the passkey prompt in response to a click
  const removeWithPasskey = async () => {
    setPasskeyBusy(true)
    try {
      const { data: { options } } = await removeFactorPasskeyOptions({ factorId: factor.id }).unwrap()
      const passkey = await signWithPasskey(options)
      await removeFactor({ factorId: factor.id, passkey }).unwrap()
      removed()
    } catch (err) {
      failed(err)
    } finally {
      setPasskeyBusy(false)
    }
  }

  const submit = async (value = code) => {
    if (busy || !mode) return
    setError('')
    if (mode === 'passkey') return removeWithPasskey()
    if (value.length !== OTP_LENGTH) return setError('Enter the 6-digit code from another authenticator app you\'ve set up')
    try {
      await removeFactor({ factorId: factor.id, code: value }).unwrap()
      removed()
    } catch (err) {
      failed(err)
    }
  }

  const switchMode = (next) => {
    setChosenMode(next)
    setError('')
  }

  return (
    <Modal
      open
      onClose={onClose}
      dismissible={!busy}
      title={`Remove "${name}"?`}
      description="It will no longer be able to sign in to your account."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="danger" type="submit" form={FORM_ID} loading={busy} disabled={!mode}>
            {busy ? 'Removing…' : mode === 'passkey' ? 'Confirm with passkey and remove' : 'Remove'}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={(e) => { e.preventDefault(); submit() }} noValidate className="flex flex-col gap-4">
        {mode === null ? (
          <p className="text-sm leading-normal text-body">
            To remove this, confirm with one of your other passkeys. This browser can't use passkeys, so open your
            settings on a device that can, such as your phone.
          </p>
        ) : mode === 'passkey' ? (
          <p className="text-sm leading-normal text-body">
            To confirm, use one of your <strong className="font-semibold">other</strong> passkeys. Your device will ask
            for Face ID, Touch ID, Windows Hello or your screen lock.
          </p>
        ) : (
          <>
            <p className="text-sm leading-normal text-body">
              To confirm, enter the current code from any other authenticator app you've set up.
            </p>
            <OtpInput
              key={attempt}
              label="Code from another device"
              autoFocus
              invalid={Boolean(error)}
              disabled={busy}
              describedBy={error ? 'remove-mfa-error' : undefined}
              onChange={setCode}
              onComplete={submit}
            />
          </>
        )}
        {error && <span id="remove-mfa-error" role="alert" className="text-[13px] text-danger">{error}</span>}
        {available.length > 1 && (
          <button
            type="button"
            onClick={() => switchMode(mode === 'passkey' ? 'code' : 'passkey')}
            className={`${linkClass} cursor-pointer self-start text-[13px]`}
          >
            {mode === 'passkey' ? 'Use a code from another authenticator app instead' : 'Use another passkey instead'}
          </button>
        )}
      </form>
    </Modal>
  )
}

export default RemoveAuthenticatorDialog
