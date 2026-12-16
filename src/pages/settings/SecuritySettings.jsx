import { useState } from 'react'
import Button from '../../components/ui/Button'
import Section from '../../components/ui/Section'
import Spinner from '../../components/ui/Spinner'
import { InfoIcon, KeyIcon, PasskeyIcon, PlusIcon, RefreshIcon, ShieldIcon } from '../../components/ui/icons'
import AddAuthenticatorDialog from '../../components/settings/AddAuthenticatorDialog'
import AddPasskeyDialog from '../../components/settings/AddPasskeyDialog'
import RegenerateBackupCodesDialog from '../../components/settings/RegenerateBackupCodesDialog'
import RemoveAuthenticatorDialog from '../../components/settings/RemoveAuthenticatorDialog'
import { useGetMfaFactorsQuery } from '../../redux/api/authApi'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { formatDate, formatShort } from '../../utils/dates'
import { factorName, factorType, passkeysSupported } from '../../utils/passkeys'

const LOW_BACKUP_CODES = 3

function StatusBadge({ on }) {
  return (
    <span className={`inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-xs font-semibold ${on ? 'bg-success-soft text-success' : 'bg-subtle text-muted'}`}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {on ? 'On' : 'Off'}
    </span>
  )
}

function FactorList({ title, factors, canRemove, onRemove }) {
  if (factors.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">{title}</h3>
      <ul className="flex flex-col divide-y divide-divider rounded-lg border border-line">
        {factors.map((factor) => {
          const passkey = factorType(factor) === 'passkey'
          const Icon = passkey ? PasskeyIcon : ShieldIcon
          return (
            <li key={factor.id} className="flex items-center gap-3 px-4 py-3">
              <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <Icon className="size-[18px]" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-semibold">{factorName(factor)}</span>
                  {passkey && factor.backedUp && (
                    <span className="shrink-0 rounded-full bg-subtle px-2 py-0.5 text-[11px] font-medium text-muted" title="Synced across your devices with iCloud Keychain, Google Password Manager or similar">
                      Synced
                    </span>
                  )}
                </span>
                <span className="text-xs text-muted">
                  {factor.addedAt ? `Added ${formatDate(factor.addedAt)}` : 'Added'}
                  {factor.lastUsedAt && ` · Last used ${formatShort(factor.lastUsedAt)}`}
                </span>
              </span>
              {canRemove && (
                <Button variant="dangerOutline" size="sm" onClick={() => onRemove(factor)} aria-label={`Remove ${factorName(factor)}`}>
                  Remove
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function SecuritySettings() {
  const { data, isLoading } = useGetMfaFactorsQuery()
  const { email } = useCurrentUser()
  // 'enable' | 'add' | 'enablePasskey' | 'addPasskey' | 'codes' | null; a new key per opening so each dialog starts from step 1
  const [dialog, setDialog] = useState(null)
  const [dialogKey, setDialogKey] = useState(0)

  const [removing, setRemoving] = useState(null)

  const mfa = data?.data
  const atLimit = mfa && mfa.factors.length >= mfa.maxFactors
  // At least one authenticator or passkey must stay while two-step verification is on
  const canRemove = mfa && mfa.factors.length > 1
  // This browser can use passkeys, and the server offers them (it sends `methods` only since it does)
  const canUsePasskeys = passkeysSupported() && Array.isArray(mfa?.methods)

  const passkeys = mfa ? mfa.factors.filter((factor) => factorType(factor) === 'passkey') : []
  const apps = mfa ? mfa.factors.filter((factor) => factorType(factor) !== 'passkey') : []

  const openDialog = (name) => {
    setDialogKey((k) => k + 1)
    setDialog(name)
  }
  const closeDialog = () => setDialog(null)

  return (
    <>
      <Section className="gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              Two-step verification
              {mfa && <StatusBadge on={mfa.mfaEnabled} />}
            </h2>
            <p className="max-w-[560px] text-[13px] leading-normal text-muted">
              After your password, you'll confirm it's you with a passkey (Face ID, Touch ID, Windows Hello) or a code from an
              authenticator app. This keeps your matters safe even if someone learns your password.
            </p>
          </div>
          {mfa?.mfaEnabled && (
            <div className="flex flex-wrap gap-2">
              {canUsePasskeys && (
                <Button icon={PasskeyIcon} onClick={() => openDialog('addPasskey')} disabled={atLimit}>Add passkey</Button>
              )}
              <Button variant={canUsePasskeys ? 'secondary' : 'primary'} icon={PlusIcon} onClick={() => openDialog('add')} disabled={atLimit}>
                Add authenticator app
              </Button>
            </div>
          )}
        </div>

        {isLoading || !mfa ? (
          <div className="flex justify-center py-8 text-brand"><Spinner className="size-6" /></div>
        ) : !mfa.mfaEnabled ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-line bg-canvas px-4 py-3">
            <InfoIcon className="size-5 shrink-0 text-brand" />
            <p className="min-w-[240px] flex-1 text-sm leading-normal text-body">
              You don't have two-step verification turned on. Turn it on for extra protection. Once it's on, only your
              attorney's office can turn it off.
            </p>
            <div className="flex flex-wrap gap-2">
              {canUsePasskeys && (
                <Button icon={PasskeyIcon} onClick={() => openDialog('enablePasskey')}>Turn on with a passkey</Button>
              )}
              <Button variant={canUsePasskeys ? 'secondary' : 'primary'} icon={ShieldIcon} onClick={() => openDialog('enable')}>
                {canUsePasskeys ? 'Use an authenticator app' : 'Turn on'}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <FactorList title="Passkeys" factors={passkeys} canRemove={canRemove} onRemove={setRemoving} />
            <FactorList title="Authenticator apps" factors={apps} canRemove={canRemove} onRemove={setRemoving} />
            {atLimit ? (
              <p className="text-xs text-muted">
                You've reached the limit of {mfa.maxFactors} passkeys and authenticator apps. Remove one to add another.
              </p>
            ) : !canRemove && (
              <p className="text-xs text-muted">
                You need at least one passkey or authenticator app. To replace this one, add the new one first, then remove the old one.
              </p>
            )}

            <div className="flex items-center gap-3 rounded-lg border border-line px-4 py-3">
              <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-subtle text-body">
                <KeyIcon className="size-[18px]" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold">Backup codes</span>
                <span className={`text-xs ${mfa.recoveryCodesRemaining <= LOW_BACKUP_CODES ? 'font-medium text-warning' : 'text-muted'}`}>
                  {mfa.recoveryCodesRemaining} {mfa.recoveryCodesRemaining === 1 ? 'code' : 'codes'} left
                </span>
              </span>
              <Button variant="secondary" size="sm" icon={RefreshIcon} onClick={() => openDialog('codes')}>
                Generate new codes
              </Button>
            </div>

            <p className="text-xs leading-normal text-muted">
              Got a new phone or computer? Add a passkey or authenticator app on it, and confirm with one you already have or a backup code.
              If you have none of these, contact your attorney's office to reset two-step verification. Only your attorney's office can turn it off.
            </p>
          </>
        )}
      </Section>

      {removing && (
        <RemoveAuthenticatorDialog
          key={removing.id}
          factor={removing}
          otherFactors={(mfa?.factors || []).filter((factor) => factor.id !== removing.id)}
          onClose={() => setRemoving(null)}
        />
      )}
      {(dialog === 'add' || dialog === 'enable') && (
        <AddAuthenticatorDialog key={dialogKey} open onClose={closeDialog} enabling={dialog === 'enable'} email={email} />
      )}
      {(dialog === 'addPasskey' || dialog === 'enablePasskey') && (
        <AddPasskeyDialog key={dialogKey} open onClose={closeDialog} enabling={dialog === 'enablePasskey'} email={email} />
      )}
      {dialog === 'codes' && (
        <RegenerateBackupCodesDialog key={dialogKey} open onClose={closeDialog} email={email} remaining={mfa?.recoveryCodesRemaining ?? 0} />
      )}
    </>
  )
}

export default SecuritySettings
