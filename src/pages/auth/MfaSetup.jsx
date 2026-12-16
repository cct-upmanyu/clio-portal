import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout, { AuthHeading } from '../../components/auth/AuthLayout'
import AuthenticatorQr from '../../components/auth/AuthenticatorQr'
import BackupCodesPanel, { SavedCodesCheckbox } from '../../components/auth/BackupCodesPanel'
import OtpInput, { OTP_LENGTH } from '../../components/auth/OtpInput'
import Spinner from '../../components/ui/Spinner'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, KeyIcon, PasskeyIcon, ShieldIcon } from '../../components/ui/icons'
import { inputClass, inputErrorClass, labelClass, linkClass, primaryButtonClass } from '../../components/auth/styles'
import {
  useConfirmMfaSetupMutation, useConfirmPasskeySetupMutation, useGetMfaStatusQuery, useStartMfaSetupMutation, useStartPasskeySetupMutation,
} from '../../redux/api/authApi'
import { MFA_NAVIGATING_CODES, useFinishSignIn, useMfaErrorHandler } from '../../hooks/useSignInFlow'
import { createPasskey, methodsFrom, passkeysSupported } from '../../utils/passkeys'

function BackupCodes({ codes, email, onContinue }) {
  const [saved, setSaved] = useState(false)

  return (
    <AuthLayout>
      <div className="flex size-12 items-center justify-center rounded-xl bg-success-soft text-success max-sm:hidden">
        <KeyIcon className="size-6" />
      </div>

      <AuthHeading title="Save your backup codes">
        If you lose access to your passkey or authenticator app, you can sign in with one of these codes. Each code works once.
      </AuthHeading>

      <BackupCodesPanel codes={codes} email={email} />
      <SavedCodesCheckbox checked={saved} onChange={setSaved} />

      <button type="button" disabled={!saved} onClick={onContinue} className={primaryButtonClass}>
        Continue to the portal
      </button>
    </AuthLayout>
  )
}

function MethodOption({ icon: Icon, title, badge, children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-line bg-white px-4 py-3 text-left hover:border-brand hover:bg-brand-soft/40"
    >
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
          {title}
          {badge && <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">{badge}</span>}
        </span>
        <span className="text-[13px] leading-normal text-muted">{children}</span>
      </span>
      <ChevronRightIcon className="size-4 shrink-0 text-muted" />
    </button>
  )
}

// Shown when MFA is required but the user has nothing set up yet: choose a passkey or an authenticator app,
// set it up, then save the backup codes. Without passkey support (browser or server), straight to the app.
function MfaSetup() {
  const navigate = useNavigate()
  const location = useLocation()
  const finishSignIn = useFinishSignIn()
  const handleMfaError = useMfaErrorHandler()
  const status = useGetMfaStatusQuery(undefined, { refetchOnMountOrArgChange: true })
  const [startSetup, setupResult] = useStartMfaSetupMutation()
  const [confirmSetup, { isLoading: confirming }] = useConfirmMfaSetupMutation()
  const [startPasskeySetup] = useStartPasskeySetupMutation()
  const [confirmPasskeySetup] = useConfirmPasskeySetupMutation()
  const setupRequested = useRef(false)

  // 'passkey' | 'totp' | null (not chosen yet)
  const [method, setMethod] = useState(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [signedIn, setSignedIn] = useState(null)
  const [step, setStep] = useState('scan')
  const [label, setLabel] = useState('')
  const [labelError, setLabelError] = useState('')
  const [passkeyBusy, setPasskeyBusy] = useState(false)

  const passkeyOffered = Boolean(status.data) && methodsFrom(status.data.data).includes('passkey') && passkeysSupported()
  // Nothing to choose between: the authenticator app, as before passkeys
  const chosen = passkeyOffered ? method : 'totp'

  const continueToCode = (e) => {
    e.preventDefault()
    if (!label.trim()) return setLabelError('Give this device a name, like "iPhone"')
    setStep('verify')
  }

  const backToScan = () => {
    setStep('scan')
    setError('')
  }

  const chooseAgain = () => {
    setMethod(null)
    setError('')
    setLabelError('')
  }

  const setup = setupResult.data?.data

  useEffect(() => {
    if (status.error) {
      handleMfaError(status.error)
      if (!MFA_NAVIGATING_CODES.includes(status.error.data?.code)) navigate('/login', { replace: true })
    } else if (status.data && !status.data.data.mfaSetupRequired) {
      navigate('/login/mfa', { replace: true, state: location.state })
    } else if (status.data && chosen === 'totp' && !setupRequested.current) {
      // Once only, and only for the authenticator app: each call creates a new secret and retires the previous one
      setupRequested.current = true
      startSetup().unwrap().catch((err) => {
        handleMfaError(err)
        if (!MFA_NAVIGATING_CODES.includes(err?.data?.code)) navigate('/login', { replace: true })
      })
    }
  }, [status.error, status.data, chosen, startSetup, handleMfaError, navigate, location.state])

  // Signed in: show new backup codes first, if any
  const done = (data) => {
    const { factor: _factor, ...rest } = data
    if (rest.recoveryCodes?.length) setSignedIn(rest)
    else finishSignIn(rest)
  }

  const submit = async (value) => {
    if (confirming) return
    setError('')
    try {
      const { data } = await confirmSetup({ code: value, label: label.trim() }).unwrap()
      done(data)
    } catch (err) {
      setError(handleMfaError(err))
      setCode('')
      setAttempt((n) => n + 1)
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (code.length !== OTP_LENGTH) return setError('Enter the 6-digit code shown in your authenticator app')
    return submit(code)
  }

  // From the button's click: Safari only opens the passkey prompt in response to a tap or click
  const createAndSavePasskey = async (e) => {
    e.preventDefault()
    if (passkeyBusy) return
    setError('')
    setPasskeyBusy(true)
    try {
      const { data: { options } } = await startPasskeySetup().unwrap()
      const response = await createPasskey(options)
      const { data } = await confirmPasskeySetup({ response, label: label.trim() || undefined }).unwrap()
      done(data)
    } catch (err) {
      setError(handleMfaError(err))
    } finally {
      setPasskeyBusy(false)
    }
  }

  if (signedIn) {
    const { recoveryCodes, ...user } = signedIn
    return <BackupCodes codes={recoveryCodes} email={user.email} onContinue={() => finishSignIn(user)} />
  }

  const backToSignIn = (
    <Link to="/login" className={`${linkClass} inline-flex items-center gap-1.5 self-start`}>
      <ChevronLeftIcon className="size-4" />
      Back to sign in
    </Link>
  )

  const chooseAnother = (
    <button type="button" onClick={chooseAgain} className={`${linkClass} inline-flex cursor-pointer items-center gap-1.5 self-start`}>
      <ChevronLeftIcon className="size-4" />
      Choose another method
    </button>
  )

  if (!status.data) {
    return (
      <AuthLayout>
        <div className="flex justify-center py-10 text-brand"><Spinner className="size-6" /></div>
      </AuthLayout>
    )
  }

  if (chosen === null) {
    return (
      <AuthLayout>
        {backToSignIn}

        <div className="flex size-12 items-center justify-center rounded-xl bg-brand-soft text-brand max-sm:hidden">
          <ShieldIcon className="size-6" />
        </div>

        <AuthHeading title="Set up two-step verification">
          Choose how you'll confirm it's you each time you sign in. You can add the other way later in your settings.
        </AuthHeading>

        <div className="flex flex-col gap-3">
          <MethodOption icon={PasskeyIcon} title="Passkey" badge="Recommended" onClick={() => setMethod('passkey')}>
            Use Face ID, Touch ID, Windows Hello or your phone's screen lock. Nothing to type.
          </MethodOption>
          <MethodOption icon={ShieldIcon} title="Authenticator app" onClick={() => setMethod('totp')}>
            Enter a 6-digit code from Google Authenticator, Microsoft Authenticator or a similar app.
          </MethodOption>
        </div>
      </AuthLayout>
    )
  }

  if (chosen === 'passkey') {
    return (
      <AuthLayout>
        {chooseAnother}

        <div className="flex size-12 items-center justify-center rounded-xl bg-brand-soft text-brand max-sm:hidden">
          <PasskeyIcon className="size-6" />
        </div>

        <AuthHeading title="Create a passkey">
          Your device will ask you to confirm with Face ID, Touch ID, Windows Hello or your screen lock. The passkey stays on
          your device (or your iCloud / Google account) and is never shared with us.
        </AuthHeading>

        <form onSubmit={createAndSavePasskey} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="passkey-name" className={labelClass}>Device name <span className="font-normal text-muted">(optional)</span></label>
            <input
              id="passkey-name"
              value={label}
              onChange={(e) => { setLabel(e.target.value); setError('') }}
              maxLength={100}
              placeholder="e.g. iPhone"
              aria-describedby="passkey-name-hint"
              className={inputClass}
            />
            <span id="passkey-name-hint" className="text-xs text-muted">Helps you recognise this passkey later in your settings.</span>
          </div>
          <button type="submit" disabled={passkeyBusy} className={primaryButtonClass}>
            {passkeyBusy ? <Spinner /> : <PasskeyIcon className="size-[18px]" />}
            {passkeyBusy ? 'Waiting for your device…' : 'Create passkey'}
          </button>
          {error && <span role="alert" className="text-[13px] text-danger">{error}</span>}
        </form>
      </AuthLayout>
    )
  }

  if (!setup) {
    return (
      <AuthLayout>
        <div className="flex justify-center py-10 text-brand"><Spinner className="size-6" /></div>
      </AuthLayout>
    )
  }

  if (step === 'scan') {
    return (
      <AuthLayout>
        {passkeyOffered ? chooseAnother : backToSignIn}

        <AuthHeading title="Set up two-step verification">
          Scan this QR code with Google Authenticator, Microsoft Authenticator or any authenticator app.
        </AuthHeading>

        <AuthenticatorQr otpauthUrl={setup.otpauthUrl} secret={setup.secret} />

        <form onSubmit={continueToCode} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="device-name" className={labelClass}>Device name</label>
            <input
              id="device-name"
              value={label}
              onChange={(e) => { setLabel(e.target.value); setLabelError('') }}
              maxLength={100}
              placeholder="e.g. iPhone"
              aria-invalid={Boolean(labelError) || undefined}
              aria-describedby={labelError ? 'device-name-error' : 'device-name-hint'}
              className={labelError ? inputErrorClass : inputClass}
            />
            {labelError
              ? <span id="device-name-error" role="alert" className="text-[13px] text-danger">{labelError}</span>
              : <span id="device-name-hint" className="text-xs text-muted">Helps you recognise this authenticator later in your settings.</span>}
          </div>
          <button type="submit" className={primaryButtonClass}>
            I've scanned the code
          </button>
        </form>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <button type="button" onClick={backToScan} className={`${linkClass} inline-flex cursor-pointer items-center gap-1.5 self-start`}>
        <ChevronLeftIcon className="size-4" />
        Back to QR code
      </button>

      <div className="flex size-12 items-center justify-center rounded-xl bg-brand-soft text-brand max-sm:hidden">
        <ShieldIcon className="size-6" />
      </div>

      <AuthHeading title="Enter the 6-digit code">
        Open your authenticator app and enter the code it shows for {setup.issuer}.
      </AuthHeading>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <OtpInput
            key={attempt}
            label="Authentication code"
            autoFocus
            invalid={Boolean(error)}
            disabled={confirming}
            describedBy={error ? 'setup-error' : undefined}
            onChange={setCode}
            onComplete={submit}
          />
          {error && <span id="setup-error" role="alert" className="text-[13px] text-danger">{error}</span>}
        </div>
        <button type="submit" disabled={confirming} className={`${primaryButtonClass} mt-1`}>
          {confirming ? <Spinner /> : <CheckIcon className="size-[18px]" />}
          {confirming ? 'Verifying…' : 'Verify and turn on'}
        </button>
      </form>
    </AuthLayout>
  )
}

export default MfaSetup
