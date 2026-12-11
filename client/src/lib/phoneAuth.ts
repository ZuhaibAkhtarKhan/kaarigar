import { api, post } from './api';
import type { AppConfig, Me } from './types';

/**
 * Proving a phone number. With Firebase configured, Google sends a real SMS
 * (behind an invisible reCAPTCHA) and we exchange the resulting ID token with
 * our server. In local development (DEV_LOGIN) the server prints the code in its
 * console instead. The Firebase SDK loads only when needed.
 */

export type AuthResult = { token: string; user: Me } | { needsProfile: true; ticket: string; phone: string };

let configP: Promise<AppConfig> | null = null;
export const getConfig = () => (configP ??= api<AppConfig>('/config').catch((e) => { configP = null; throw e; }));

/** +923XXXXXXXXX from 03XX XXXXXXX, 3XX…, 92…, +92… */
export function toE164(raw: string): string | null {
  const m = raw.replace(/[^\d+]/g, '').match(/^(?:\+?92|0)?(3\d{9})$/);
  return m ? `+92${m[1]}` : null;
}

/** Open sign-in (server without Firebase): the number alone signs in. */
export async function openSignIn(rawPhone: string): Promise<AuthResult> {
  const phone = toE164(rawPhone);
  if (!phone) throw new Error('Enter a Pakistani mobile number like 0300 1234567');
  return post<AuthResult>('/auth/open', { phone });
}

type Confirm = (code: string) => Promise<AuthResult>;
let verifier: { clear: () => void } | null = null;

export async function sendCode(rawPhone: string, recaptchaContainerId: string): Promise<{ confirm: Confirm; via: 'sms' | 'dev' }> {
  const phone = toE164(rawPhone);
  if (!phone) throw new Error('Enter a Pakistani mobile number like 0300 1234567');
  const cfg = await getConfig();

  if (cfg.firebase) {
    const [{ initializeApp, getApps }, { getAuth, RecaptchaVerifier, signInWithPhoneNumber, signOut }] = await Promise.all([
      import('firebase/app'), import('firebase/auth'),
    ]);
    const app = getApps()[0] ?? initializeApp(cfg.firebase);
    const auth = getAuth(app);
    auth.languageCode = 'ur';
    verifier?.clear();
    const v = new RecaptchaVerifier(auth, recaptchaContainerId, { size: 'invisible' });
    verifier = v;
    try {
      const confirmation = await signInWithPhoneNumber(auth, phone, v);
      return {
        via: 'sms',
        confirm: async (code) => {
          const cred = await confirmation.confirm(code).catch((e: { code?: string }) => {
            throw new Error(e.code === 'auth/invalid-verification-code' ? 'Wrong code. Please check the SMS.' : e.code === 'auth/code-expired' ? 'Code expired. Please request a new one.' : 'Could not verify the code');
          });
          const idToken = await cred.user.getIdToken();
          const r = await post<AuthResult>('/auth/firebase', { idToken });
          await signOut(auth); // our own session takes over from here
          return r;
        },
      };
    } catch (e) {
      v.clear();
      verifier = null;
      const code = (e as { code?: string }).code ?? '';
      throw new Error(
        code === 'auth/too-many-requests' ? 'Too many attempts. Please wait a while and try again.'
          : code === 'auth/invalid-phone-number' ? 'This phone number is not valid'
            : code === 'auth/quota-exceeded' ? 'SMS limit reached for today. Please try again later.'
              : 'Could not send the SMS. Please try again.',
      );
    }
  }

  if (cfg.devLogin) {
    await post('/auth/dev/send', { phone });
    return { via: 'dev', confirm: (code) => post<AuthResult>('/auth/dev/verify', { phone, code }) };
  }
  throw new Error('Sign-in is not set up on this server yet');
}
