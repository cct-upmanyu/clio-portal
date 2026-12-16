import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout, { AuthHeading } from '../../components/auth/AuthLayout'
import OtpInput, { OTP_LENGTH } from '../../components/auth/OtpInput'
import Spinner from '../../components/ui/Spinner'
import { ChevronLeftIcon, PasskeyIcon, ShieldIcon } from '../../components/ui/icons'
import { inputClass, inputErrorClass, labelClass, linkClass, primaryButtonClass } from '../../components/auth/styles'
import {
  useGetMfaStatusQuery, useStartPasskeyChallengeMutation, useVerifyMfaMutation, useVerifyPasskeyChallengeMutation,
} from '../../redux/api/authApi'
import { MFA_NAVIGATING_CODES, useFinishSignIn, useMfaErrorHandler } from '../../hooks/useSignInFlow'
import { methodsFrom, passkeysSupported, signWithPasskey } from '../../utils/passkeys'
import { toast } from '../../utils/toast'

const LOW_BACKUP_CODES = 3

const SWITCH_LABELS = {
  passkey: 'Use your passkey instead',
  code: 'Use your authenticator app instead',
  backup: 'Use a backup code instead',
}

// Second sign-in step: a passkey, a code from an authenticator app, or a backup code.
// Opens on the passkey when the user has one (and this browser supports passkeys).
function MfaVerify() {
  const navigate = useNavigate()
  const location = useLocation()
  const finishSignIn = useFinishSignIn()
  const handleMfaError = useMfaErrorHandler()
  const status = useGetMfaStatusQuery(undefined, { refetchOnMountOrArgChange: true })
  const [verifyMfa, { isLoading: verifyingCode }] = useVerifyMfaMutation()
  const [startPasskeyChallenge] = useStartPasskeyChallengeMutation()
  const [verifyPasskeyChallenge] = useVerifyPasskeyChallengeMutation()

  // 'passkey' | 'code' | 'backup'; null until the user picks, meaning the default below
  const [chosenMode, setChosenMode] = useState(null)
  const [code, setCode] = useState('')
  const [backupCode, setBackupCode] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [passkeyBusy, setPasskeyBusy] = useState(false)

  useEffect(() => {
    if (status.error) {
      handleMfaError(status.error)
      if (!MFA_NAVIGATING_CODES.includes(status.error.data?.code)) navigate('/login', { replace: true })
    } else if (status.data?.data?.mfaSetupRequired) {
      navigate('/login/mfa/setup', { replace: true, state: location.state })
    }
  }, [status.error, status.data, handleMfaError, navigate, location.state])

  const methods = methodsFrom(status.data?.data)
  const available = [
    ...(methods.includes('passkey') && passkeysSupported() ? ['passkey'] : []),
    ...(methods.includes('totp') ? ['code'] : []),
    'backup',
  ]
  const mode = available.includes(chosenMode) ? chosenMode : available[0]
  const busy = verifyingCode || passkeyBusy

  const signedIn = (data) => {
    if (data.usedRecoveryCode && data.recoveryCodesRemaining <= LOW_BACKUP_CODES) {
      toast.warning(`Only ${data.recoveryCodesRemaining} backup ${data.recoveryCodesRemaining === 1 ? 'code' : 'codes'} left`, {
        description: 'Generate new backup codes from your account settings.',
      })
    }
    finishSignIn(data)
  }

  const submit = async (body) => {
    if (busy) return
    setError('')
    try {
      const { data } = await verifyMfa(body).unwrap()
      signedIn(data)
    } catch (err) {
      setError(handleMfaError(err))
      setCode('')
      setAttempt((n) => n + 1)
    }
  }

  // Runs from the button's click: Safari only opens the passkey prompt in response to a tap or click
  const confirmWithPasskey = async () => {
    if (busy) return
    setError('')
    setPasskeyBusy(true)
    try {
      const { data: { options } } = await startPasskeyChallenge().unwrap()
      const response = await signWithPasskey(options)
      const { data } = await verifyPasskeyChallenge({ response }).unwrap()
      signedIn(data)
    } catch (err) {
      setError(handleMfaError(err))
    } finally {
      setPasskeyBusy(false)
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (mode === 'passkey') return confirmWithPasskey()
    if (mode === 'backup') {
      if (backupCode.replace(/[^A-Za-z0-9]/g, '').length !== 8) return setError('Enter one of your 8-character backup codes, like ABCD-1234')
      return submit({ recoveryCode: backupCode })
    }
    if (code.length !== OTP_LENGTH) return setError('Enter the 6-digit code from your authenticator app')
    return submit({ code })
  }

  const switchMode = (next) => {
    setChosenMode(next)
    setError('')
  }

  if (!status.data) {
    return (
      <AuthLayout>
        <div className="flex justify-center py-10 text-brand"><Spinner className="size-6" /></div>
      </AuthLayout>
    )
  }

  const lostAccess = methods.includes('passkey') && methods.includes('totp')
    ? 'your passkey, authenticator app and backup codes'
    : methods.includes('passkey') ? 'your passkey and backup codes' : 'your authenticator app and backup codes'

  return (
    <AuthLayout footer={`Lost access to ${lostAccess}? Contact your attorney's office to reset two-step verification.`}>
      <Link to="/login" className={`${linkClass} inline-flex items-center gap-1.5 self-start`}>
        <ChevronLeftIcon className="size-4" />
        Back to sign in
      </Link>

      <div className="flex size-12 items-center justify-center rounded-xl bg-brand-soft text-brand max-sm:hidden">
        {mode === 'passkey' ? <PasskeyIcon className="size-6" /> : <ShieldIcon className="size-6" />}
      </div>

      <AuthHeading title="Two-step verification">
        {mode === 'passkey'
          ? 'Confirm it\'s you with your passkey: Face ID, Touch ID, Windows Hello or your phone\'s screen lock.'
          : mode === 'backup'
            ? 'Enter one of the backup codes you saved when you set up two-step verification.'
            : 'Open your authenticator app and enter the 6-digit code for the Client Portal.'}
      </AuthHeading>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {mode !== 'passkey' && (
          <div className="flex flex-col gap-2">
            {mode === 'backup' ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="backup-code" className={labelClass}>Backup code</label>
                <input
                  id="backup-code"
                  value={backupCode}
                  onChange={(e) => setBackupCode(e.target.value)}
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="ABCD-1234"
                  aria-invalid={Boolean(error) || undefined}
                  aria-describedby={error ? 'mfa-error' : undefined}
                  className={`${error ? inputErrorClass : inputClass} font-mono uppercase tracking-wider`}
                />
              </div>
            ) : (
              <OtpInput
                key={attempt}
                label="Authentication code"
                autoFocus
                invalid={Boolean(error)}
                disabled={busy}
                describedBy={error ? 'mfa-error' : undefined}
                onChange={setCode}
                onComplete={(value) => submit({ code: value })}
              />
            )}
            {error && <span id="mfa-error" role="alert" className="text-[13px] text-danger">{error}</span>}
          </div>
        )}

        <button type="submit" disabled={busy} className={`${primaryButtonClass} mt-1`}>
          {busy ? <Spinner /> : mode === 'passkey' && <PasskeyIcon className="size-[18px]" />}
          {mode === 'passkey'
            ? passkeyBusy ? 'Waiting for your passkey…' : 'Use passkey'
            : busy ? 'Verifying…' : 'Verify'}
        </button>
        {mode === 'passkey' && error && <span id="mfa-error" role="alert" className="text-[13px] text-danger">{error}</span>}
      </form>

      <div className="flex flex-col items-center gap-2">
        {available.filter((option) => option !== mode).map((option) => (
          <button key={option} type="button" onClick={() => switchMode(option)} className={`${linkClass} cursor-pointer`}>
            {SWITCH_LABELS[option]}
          </button>
        ))}
      </div>
    </AuthLayout>
  )
}

export default MfaVerify
