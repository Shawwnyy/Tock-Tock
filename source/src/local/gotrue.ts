// Client minimal du serveur d'authentification (GoTrue / Supabase Auth) pour la version locale : deux appels HTTP, pas de bibliothèque.
//  POST {url}/auth/v1/otp     -> le SERVEUR envoie le code par e-mail ou par SMS
//  POST {url}/auth/v1/verify  -> le SERVEUR vérifie le code
// Ce fichier ne génère, ne devine ni ne compare jamais de code. Le jeton de session renvoyé est IGNORÉ et jamais stocké.
import { authErrorMessage, maskEmail, maskPhone, type CredentialKind } from '../lib/credentials';
import type { AuthResult } from '../components/OtpFlow';

export interface AuthServer { url: string; key: string }

// Remplacé à la fabrication par scripts/build-standalone.mjs (variables TOCK_AUTH_URL / TOCK_AUTH_KEY) ; absent = hors ligne.
declare const __TOCK_AUTH__: AuthServer | null | undefined;
export const authServer: AuthServer | null = typeof __TOCK_AUTH__ !== 'undefined' && __TOCK_AUTH__ ? __TOCK_AUTH__ : null;

type Fetch = typeof fetch;

async function call(srv: AuthServer, path: string, body: unknown, f: Fetch, step: 'send' | 'verify'): Promise<AuthResult> {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 15000) : null;
  try {
    const res = await f(`${srv.url.replace(/\/$/, '')}/auth/v1/${path}`, {
      // Les clés « sb_publishable_… » ne sont pas des JWT : on ne les envoie que dans `apikey`. Seule l'ancienne clé « anon » (JWT) va aussi dans Authorization.
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: srv.key, ...(srv.key.split('.').length === 3 ? { Authorization: `Bearer ${srv.key}` } : {}) },
      body: JSON.stringify(body), signal: ctl?.signal, credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (res.ok) return { ok: true };
    let detail: Record<string, unknown> = {};
    try { detail = (await res.json()) as Record<string, unknown>; } catch { /* corps vide ou non JSON */ }
    return { ok: false, message: authErrorMessage({ status: res.status, error_code: String(detail.error_code ?? ''), code: detail.code as never, msg: String(detail.msg ?? detail.message ?? detail.error_description ?? '') }, step) };
  } catch (e) {
    const aborted = (e as { name?: string })?.name === 'AbortError';
    return { ok: false, message: authErrorMessage({ error_code: aborted ? 'timeout' : 'network', message: String((e as Error)?.message ?? e) }, step) };
  } finally { if (timer) clearTimeout(timer); }
}

export const sendCode = (srv: AuthServer, kind: CredentialKind, value: string, f: Fetch = fetch): Promise<AuthResult> =>
  call(srv, 'otp', kind === 'email' ? { email: value, create_user: true } : { phone: value, create_user: true, channel: 'sms' }, f, 'send');

export const verifyCode = (srv: AuthServer, kind: CredentialKind, value: string, token: string, f: Fetch = fetch): Promise<AuthResult> =>
  call(srv, 'verify', kind === 'email' ? { type: 'email', email: value, token } : { type: 'sms', phone: value, token }, f, 'verify');

/** Ce que Supabase ajoute à l'adresse quand on clique sur le lien d'un e-mail : « #access_token=… » (succès) ou « #error=… » (lien expiré, déjà utilisé). */
export type AuthHash = { kind: 'token'; token: string } | { kind: 'error'; code: string } | null;
export function parseAuthHash(hash: string): AuthHash {
  if (!/^#(access_token|error)=/.test(hash)) return null;
  const p = new URLSearchParams(hash.slice(1));
  const token = p.get('access_token');
  if (token) return { kind: 'token', token };
  return { kind: 'error', code: (p.get('error_code') ?? p.get('error') ?? '').toLowerCase() };
}

export type LinkResult = { ok: true; kind: CredentialKind; masked: string } | { ok: false; message: string };
const LINK_EXPIRED = 'Ce lien a expiré ou a déjà été utilisé. Demande un nouveau code et utilise-le tout de suite.';

/** Demande au SERVEUR qui est la personne derrière le jeton du lien. Le jeton n'est ni conservé ni renvoyé : on ne garde que l'identifiant masqué. */
export async function confirmLinkToken(srv: AuthServer, token: string, f: Fetch = fetch): Promise<LinkResult> {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 15000) : null;
  try {
    const res = await f(`${srv.url.replace(/\/$/, '')}/auth/v1/user`, {
      method: 'GET', headers: { apikey: srv.key, Authorization: `Bearer ${token}` }, signal: ctl?.signal, credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (res.status === 401 || res.status === 403) return { ok: false, message: LINK_EXPIRED };
    if (!res.ok) return { ok: false, message: authErrorMessage({ status: res.status }, 'verify') };
    const u = (await res.json()) as { email?: string; phone?: string };
    if (u.email) return { ok: true, kind: 'email', masked: maskEmail(u.email) };
    if (u.phone) return { ok: true, kind: 'phone', masked: maskPhone(u.phone.startsWith('+') ? u.phone : `+${u.phone}`) };
    return { ok: false, message: 'La confirmation par lien n\'a pas pu aboutir. Demande un nouveau code.' };
  } catch (e) {
    const aborted = (e as { name?: string })?.name === 'AbortError';
    return { ok: false, message: authErrorMessage({ error_code: aborted ? 'timeout' : 'network', message: String((e as Error)?.message ?? e) }, 'verify') };
  } finally { if (timer) clearTimeout(timer); }
}

export const LINK_ERROR_MESSAGE = (code: string): string => (code === 'otp_expired' || code === 'access_denied' || code === '' ? LINK_EXPIRED : 'La confirmation par lien n\'a pas abouti. Demande un nouveau code.');
