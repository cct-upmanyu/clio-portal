import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser'

// Whether this browser can create or use passkeys at all; the passkey options are hidden when it can't
export const passkeysSupported = () => {
  try {
    return browserSupportsWebAuthn()
  } catch {
    return false
  }
}

// The 2FA methods the server says this user has, e.g. ['passkey', 'totp']. An older server sends none:
// then it's the authenticator app, exactly as before passkeys.
export const methodsFrom = (data) => (Array.isArray(data?.methods) ? data.methods : ['totp'])

// 'totp' (authenticator app) or 'passkey'; factors saved before passkeys have no type
export const factorType = (factor) => factor?.type || 'totp'

export const factorName = (factor) => factor?.label || (factorType(factor) === 'passkey' ? 'Passkey' : 'Authenticator app')

// The browser's passkey prompt failed or was closed. Nothing reached the server, so no attempt was used.
// reason: 'cancelled' | 'already_registered' | 'wrong_site' | 'failed'
export class PasskeyPromptError extends Error {
  constructor(reason, message) {
    super(message)
    this.name = 'PasskeyPromptError'
    this.reason = reason
  }
}

const promptError = (err) => {
  if (err?.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
    return new PasskeyPromptError('already_registered', 'This device already has a passkey for your account.')
  }
  // Closed, timed out, or no matching passkey on this device: browsers report all of these the same way
  if (err?.name === 'NotAllowedError' || err?.name === 'AbortError' || err?.code === 'ERROR_CEREMONY_ABORTED') {
    return new PasskeyPromptError('cancelled', 'The passkey request was cancelled or timed out. Please try again.')
  }
  if (err?.code === 'ERROR_INVALID_DOMAIN' || err?.code === 'ERROR_INVALID_RP_ID') {
    return new PasskeyPromptError('wrong_site', "Passkeys can't be used on this web address. Open the portal from its usual address.")
  }
  return new PasskeyPromptError('failed', "Your device couldn't complete the passkey request. Please try again.")
}

// Opens the browser's "create a passkey" prompt with options from a /passkey/options route
export async function createPasskey(options) {
  try {
    return await startRegistration({ optionsJSON: options })
  } catch (err) {
    throw promptError(err)
  }
}

// Opens the browser's "use your passkey" prompt with options from a /passkey/options route
export async function signWithPasskey(options) {
  try {
    return await startAuthentication({ optionsJSON: options })
  } catch (err) {
    throw promptError(err)
  }
}
