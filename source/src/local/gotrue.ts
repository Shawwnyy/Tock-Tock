// Client minimal du serveur d'authentification (GoTrue / Supabase Auth) pour la version locale : deux appels HTTP, pas de bibliothèque.
//  POST {url}/auth/v1/otp     -> le SERVEUR envoie le code par e-mail ou par SMS
//  POST {url}/auth/v1/verify  -> le SERVEUR vérifie le code
// Ce fichier ne génère, ne devine ni ne compare jamais de code. Il renvoie la SESSION (jetons) fournie par le serveur ; la garder, la renouveler
// et la révoquer est le rôle de session.ts. Aucun mot de passe n'existe.
import { authErrorMessage, maskEmail, maskPhone, type CredentialKind } from '../lib/credentials';
import type { AuthResult } from '../components/OtpFlow';

export interface AuthServer { url: string; key: string }

// Remplacé à la fabrication par scripts/build-standalone.mjs (variables TOCK_AUTH_URL / TOCK_AUTH_KEY) ; absent = hors ligne.
declare const __TOCK_AUTH__: AuthServer | null | undefined;
export const authServer: AuthServer | null = typeof __TOCK_AUTH__ !== 'undefined' && __TOCK_AUTH__ ? __TOCK_AUTH__ : null;

type Fetch = typeof fetch;

type CallResult = { ok: true; body?: Record<string, unknown> } | { ok: false; message: string };
async function call(srv: AuthServer, path: string, body: unknown, f: Fetch, step: 'send' | 'verify'): Promise<CallResult> {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 15000) : null;
  try {
    const res = await f(`${srv.url.replace(/\/$/, '')}/auth/v1/${path}`, {
      // Les clés « sb_publishable_… » ne sont pas des JWT : on ne les envoie que dans `apikey`. Seule l'ancienne clé « anon » (JWT) va aussi dans Authorization.
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: srv.key, ...(srv.key.split('.').length === 3 ? { Authorization: `Bearer ${srv.key}` } : {}) },
      body: JSON.stringify(body), signal: ctl?.signal, credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (res.ok) {
      let b: Record<string, unknown> | undefined;
      try { b = (await res.json()) as Record<string, unknown>; } catch { /* corps vide : normal pour l'envoi du code */ }
      return { ok: true, body: b };
    }
    let detail: Record<string, unknown> = {};
    try { detail = (await res.json()) as Record<string, unknown>; } catch { /* corps vide ou non JSON */ }
    return { ok: false, message: authErrorMessage({ status: res.status, error_code: String(detail.error_code ?? ''), code: detail.code as never, msg: String(detail.msg ?? detail.message ?? detail.error_description ?? '') }, step) };
  } catch (e) {
    const aborted = (e as { name?: string })?.name === 'AbortError';
    return { ok: false, message: authErrorMessage({ error_code: aborted ? 'timeout' : 'network', message: String((e as Error)?.message ?? e) }, step) };
  } finally { if (timer) clearTimeout(timer); }
}

export const sendCode = async (srv: AuthServer, kind: CredentialKind, value: string, f: Fetch = fetch): Promise<AuthResult> =>
  toAuth(await call(srv, 'otp', kind === 'email' ? { email: value, create_user: true } : { phone: value, create_user: true, channel: 'sms' }, f, 'send'));

export const verifyCode = async (srv: AuthServer, kind: CredentialKind, value: string, token: string, f: Fetch = fetch): Promise<AuthResult> =>
  toAuth(await call(srv, 'verify', kind === 'email' ? { type: 'email', email: value, token } : { type: 'sms', phone: value, token }, f, 'verify'));

const toAuth = (r: CallResult): AuthResult => (r.ok ? { ok: true } : r);

// ---------------------------------------------------------------------------
// Session réelle : jetons fournis par le serveur après un code valide.
// ---------------------------------------------------------------------------
export interface SessionData { access_token: string; refresh_token: string; /** secondes depuis 1970 */ expires_at: number; user_id: string }

export function sessionFromBody(b: Record<string, unknown> | undefined | null, nowSec = Math.floor(Date.now() / 1000)): SessionData | null {
  const at = b?.access_token, rt = b?.refresh_token, uid = (b?.user as { id?: unknown } | undefined)?.id;
  if (typeof at !== 'string' || !at || typeof rt !== 'string' || !rt || typeof uid !== 'string' || !uid) return null;
  const exp = typeof b?.expires_at === 'number' ? b.expires_at : nowSec + (Number(b?.expires_in) > 0 ? Number(b?.expires_in) : 3600);
  return { access_token: at, refresh_token: rt, expires_at: exp, user_id: uid };
}

export type SessionResult = { ok: true; session: SessionData } | { ok: false; message: string };

/** Vérifie le code ET renvoie la session. Si le serveur ne renvoie pas de session, c'est une erreur : on ne se dit pas « connecté » sans preuve. */
export async function verifyCodeSession(srv: AuthServer, kind: CredentialKind, value: string, token: string, f: Fetch = fetch): Promise<SessionResult> {
  const r = await call(srv, 'verify', kind === 'email' ? { type: 'email', email: value, token } : { type: 'sms', phone: value, token }, f, 'verify');
  if (!r.ok) return r;
  const session = sessionFromBody(r.body);
  return session ? { ok: true, session } : { ok: false, message: 'Le code est bon, mais le serveur n\'a pas ouvert de session. Réessaie avec un nouveau code.' };
}

/** Renouvelle la session. `fatal` = le jeton de renouvellement est refusé (session terminée) ; sinon (réseau, panne) on garde la session et on réessaiera. */
export async function refreshSession(srv: AuthServer, refreshToken: string, f: Fetch = fetch): Promise<{ ok: true; session: SessionData } | { ok: false; fatal: boolean }> {
  try {
    const res = await f(`${srv.url.replace(/\/$/, '')}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: srv.key }, body: JSON.stringify({ refresh_token: refreshToken }), credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (res.ok) { const session = sessionFromBody((await res.json()) as Record<string, unknown>); return session ? { ok: true, session } : { ok: false, fatal: false }; }
    return { ok: false, fatal: res.status === 400 || res.status === 401 || res.status === 403 };
  } catch { return { ok: false, fatal: false }; }
}

/** Le compte du jeton existe-t-il encore sur le serveur ? « gone » seulement si le serveur le dit clairement (compte supprimé, jeton resté valide) ;
 *  « unknown » pour tout le reste (hors ligne, panne, jeton expiré) : dans le doute on ne déconnecte personne. */
export async function accountStatus(srv: AuthServer, accessToken: string, f: Fetch = fetch): Promise<'ok' | 'gone' | 'unknown'> {
  try {
    const res = await f(`${srv.url.replace(/\/$/, '')}/auth/v1/user`, { method: 'GET', headers: { apikey: srv.key, Authorization: `Bearer ${accessToken}` }, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (res.ok) return 'ok';
    if (res.status === 403 || res.status === 404) {
      let b: { error_code?: string; msg?: string; message?: string } = {};
      try { b = (await res.json()) as typeof b; } catch { /* corps vide */ }
      if (/user_not_found|sub claim in jwt does not exist|user not found/i.test(`${b.error_code ?? ''} ${b.msg ?? b.message ?? ''}`)) return 'gone';
    }
    return 'unknown';
  } catch { return 'unknown'; }
}

/** Révoque CETTE session sur le serveur (les autres appareils restent connectés). Échec sans importance : la session locale est déjà effacée. */
export async function signOutServer(srv: AuthServer, accessToken: string, f: Fetch = fetch): Promise<void> {
  try {
    await f(`${srv.url.replace(/\/$/, '')}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: srv.key, Authorization: `Bearer ${accessToken}` }, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch { /* hors ligne : la session locale est effacée quand même */ }
}

/** Ce que Supabase ajoute à l'adresse quand on clique sur le lien d'un e-mail : « #access_token=… » (succès) ou « #error=… » (lien expiré, déjà utilisé). */
export type AuthHash = { kind: 'token'; token: string; refresh: string | null; expiresAt: number | null } | { kind: 'error'; code: string } | null;
export function parseAuthHash(hash: string): AuthHash {
  if (!/^#(access_token|error)=/.test(hash)) return null;
  const p = new URLSearchParams(hash.slice(1));
  const token = p.get('access_token');
  if (token) {
    const abs = Number(p.get('expires_at')); const rel = Number(p.get('expires_in'));
    const expiresAt = Number.isFinite(abs) && abs > 0 ? abs : Number.isFinite(rel) && rel > 0 ? Math.floor(Date.now() / 1000) + rel : null;
    return { kind: 'token', token, refresh: p.get('refresh_token'), expiresAt };
  }
  return { kind: 'error', code: (p.get('error_code') ?? p.get('error') ?? '').toLowerCase() };
}

export type LinkResult = { ok: true; kind: CredentialKind; masked: string; userId: string } | { ok: false; message: string };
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
    const u = (await res.json()) as { id?: string; email?: string; phone?: string };
    if (!u.id) return { ok: false, message: 'La confirmation par lien n\'a pas pu aboutir. Demande un nouveau code.' };
    if (u.email) return { ok: true, kind: 'email', masked: maskEmail(u.email), userId: u.id };
    if (u.phone) return { ok: true, kind: 'phone', masked: maskPhone(u.phone.startsWith('+') ? u.phone : `+${u.phone}`), userId: u.id };
    return { ok: false, message: 'La confirmation par lien n\'a pas pu aboutir. Demande un nouveau code.' };
  } catch (e) {
    const aborted = (e as { name?: string })?.name === 'AbortError';
    return { ok: false, message: authErrorMessage({ error_code: aborted ? 'timeout' : 'network', message: String((e as Error)?.message ?? e) }, 'verify') };
  } finally { if (timer) clearTimeout(timer); }
}

export const LINK_ERROR_MESSAGE = (code: string): string => (code === 'otp_expired' || code === 'access_denied' || code === '' ? LINK_EXPIRED : 'La confirmation par lien n\'a pas abouti. Demande un nouveau code.');
