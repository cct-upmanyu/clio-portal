import { useState } from 'react'
import OtpInput, { OTP_LENGTH } from '../auth/OtpInput'
import { inputClass, inputErrorClass, labelClass, linkClass } from '../auth/styles'
import Spinner from '../ui/Spinner'
import { PasskeyIcon } from '../ui/icons'
import { useGetMfaFactorsQuery, useMfaStepUpMutation, useStepUpPasskeyOptionsMutation } from '../../redux/api/authApi'
import { codeErrorMessage, useStepUpFailureHandler } from '../../hooks/useStepUpErrors'
import { PasskeyPromptError, methodsFrom, passkeysSupported, signWithPasskey } from '../../utils/passkeys'
import { toast } from '../../utils/toast'

// Shared key, so a dialog's footer button can show this step's loading state
export const STEP_UP_CACHE_KEY = 'mfa-step-up'

const BACKUP_CODE_LENGTH = 8

const SWITCH_LABELS = {
  passkey: 'Use your passkey instead',
  code: 'Use your authenticator app instead',
  backup: 'Lost your phone? Use a backup code',
}

// "Confirm it's you" with a passkey, a current authenticator code or a backup code (POST /auth/mfa/step-up).
// Only the methods the user has set up are offered, passkey first.
// Rendered as <form id={formId}> so the dialog footer can submit it with <Button type="submit" form={formId}>.
function ConfirmIdentityStep({ formId, intro, passkeyIntro, notice, onConfirmed, onClose }) {
  const { data: factorsData } = useGetMfaFactorsQuery()
  const [mfaStepUp, { isLoading }] = useMfaStepUpMutation({ fixedCacheKey: STEP_UP_CACHE_KEY })
  const [stepUpPasskeyOptions] = useStepUpPasskeyOptionsMutation()
  const handleFailure = useStepUpFailureHandler(onClose)

  // 'passkey' | 'code' | 'backup'; null until the user picks, meaning the default below
  const [chosenMode, setChosenMode] = useState(null)
  const [code, setCode] = useState('')
  const [backupCode, setBackupCode] = useState('')
  const [error, setError] = useState(notice || '')
  const [attempt, setAttempt] = useState(0)
  const [passkeyBusy, setPasskeyBusy] = useState(false)

  const methods = methodsFrom(factorsData?.data)
  const available = [
    ...(methods.includes('passkey') && passkeysSupported() ? ['passkey'] : []),
    ...(methods.includes('totp') ? ['code'] : []),
    'backup',
  ]
  const mode = available.includes(chosenMode) ? chosenMode : available[0]
  const busy = isLoading || passkeyBusy

  const confirmed = (data) => {
    if (data.usedRecoveryCode) {
      toast.info('Backup code used', { description: `You have ${data.recoveryCodesRemaining} backup ${data.recoveryCodesRemaining === 1 ? 'code' : 'codes'} left.` })
    }
    onConfirmed(data)
  }

  const failed = (err) => {
    if (err instanceof PasskeyPromptError) return setError(err.message)
    if (handleFailure(err)) return
    setError(codeErrorMessage(err))
    setCode('')
    setAttempt((n) => n + 1)
  }

  // From the click on Continue or "Use passkey": Safari only opens the passkey prompt in response to a click
  const confirmWithPasskey = async () => {
    setPasskeyBusy(true)
    try {
      const { data: { options } } = await stepUpPasskeyOptions().unwrap()
      const passkey = await signWithPasskey(options)
      const { data } = await mfaStepUp({ passkey }).unwrap()
      confirmed(data)
    } catch (err) {
      failed(err)
    } finally {
      setPasskeyBusy(false)
    }
  }

  const submit = async (appCode = code) => {
    if (busy) return
    setError('')
    if (mode === 'passkey') return confirmWithPasskey()

    let body
    if (mode === 'backup') {
      if (backupCode.replace(/[^A-Za-z0-9]/g, '').length !== BACKUP_CODE_LENGTH) return setError('Enter one of your 8-character backup codes, like ABCD-1234')
      body = { recoveryCode: backupCode }
    } else {
      if (appCode.length !== OTP_LENGTH) return setError('Enter the 6-digit code from your current authenticator app')
      body = { code: appCode }
    }

    try {
      const { data } = await mfaStepUp(body).unwrap()
      confirmed(data)
    } catch (err) {
      failed(err)
    }
  }

  const switchMode = (next) => {
    setChosenMode(next)
    setError('')
  }

  return (
    <form id={formId} onSubmit={(e) => { e.preventDefault(); submit() }} noValidate className="flex flex-col gap-4">
      <p className="text-sm leading-normal text-body">
        {mode === 'backup'
          ? 'Enter one of your backup codes. It can only be used once.'
          : mode === 'passkey'
            ? passkeyIntro || 'To protect your account, confirm it\'s you with your passkey: Face ID, Touch ID, Windows Hello or your screen lock.'
            : intro || 'To protect your account, enter a code from an authenticator app you already use.'}
      </p>
      <div className="flex flex-col gap-2">
        {mode === 'passkey' ? (
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-brand bg-white text-sm font-semibold text-brand hover:bg-brand-soft disabled:cursor-wait disabled:opacity-70"
          >
            {passkeyBusy ? <Spinner /> : <PasskeyIcon className="size-[18px]" />}
            {passkeyBusy ? 'Waiting for your passkey…' : 'Use passkey'}
          </button>
        ) : mode === 'backup' ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${formId}-backup`} className={labelClass}>Backup code</label>
            <input
              id={`${formId}-backup`}
              value={backupCode}
              onChange={(e) => setBackupCode(e.target.value)}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              placeholder="ABCD-1234"
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? `${formId}-error` : undefined}
              className={`${error ? inputErrorClass : inputClass} font-mono uppercase tracking-wider`}
            />
          </div>
        ) : (
          <OtpInput
            key={attempt}
            label="Code from your current app"
            autoFocus
            invalid={Boolean(error)}
            disabled={busy}
            describedBy={error ? `${formId}-error` : undefined}
            onChange={setCode}
            onComplete={submit}
          />
        )}
        {error && <span id={`${formId}-error`} role="alert" className="text-[13px] text-danger">{error}</span>}
      </div>
      <div className="flex flex-col items-start gap-1.5">
        {available.filter((option) => option !== mode).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => switchMode(option)}
            className={`${linkClass} cursor-pointer text-[13px]`}
          >
            {SWITCH_LABELS[option]}
          </button>
        ))}
      </div>
    </form>
  )
}

export default ConfirmIdentityStep
