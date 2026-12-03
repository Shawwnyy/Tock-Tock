// Session réelle (membre connecté) : jetons fournis par le serveur après un code valide.
// - stockés dans le navigateur de la personne seulement (localStorage), envoyés uniquement au serveur d'authentification ;
// - renouvelés automatiquement avant expiration ; effacés à la déconnexion (et révoqués côté serveur) ;
// - si le serveur refuse le renouvellement (session terminée, révoquée), on se déconnecte proprement et on le dit.
import { useSyncExternalStore } from 'react';
import { accountStatus, authServer, refreshSession, signOutServer, type SessionData } from './gotrue';
import { setNotice } from './notice';
import { getState, update } from './store';

const KEY = 'tocktock.session.v1';

function valid(s: unknown): s is SessionData {
  const o = s as SessionData | null;
  return !!o && typeof o.access_token === 'string' && typeof o.refresh_token === 'string' && typeof o.expires_at === 'number' && typeof o.user_id === 'string';
}
function load(): SessionData | null {
  try { const raw = localStorage.getItem(KEY); const s = raw ? JSON.parse(raw) : null; return valid(s) ? s : null; } catch { return null; }
}

let session: SessionData | null = load();
const subs = new Set<() => void>();

export const getSession = (): SessionData | null => session;
export const subscribeSession = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useSession = (): SessionData | null => useSyncExternalStore(subscribeSession, getSession);

export function setSession(s: SessionData | null): void {
  session = s;
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* stockage indisponible : la session ne survivra pas au rechargement */ }
  subs.forEach((f) => f());
}

/** Sans serveur d'authentification relié (fichier hors ligne), il n'y a ni membre ni visiteur : tout est ouvert. */
export const gatingOn = (): boolean => !!authServer;
export const isMemberNow = (): boolean => !gatingOn() || !!session;
/** Dans un composant : vrai pour un membre connecté (ou si le contrôle d'accès est désactivé). */
export function useMember(): boolean {
  const s = useSession();
  return !gatingOn() || !!s;
}

let inflight: Promise<string | null> | null = null;
/** Jeton d'accès valide (renouvelé si besoin), ou null (visiteur, hors ligne, session terminée). */
export async function getAccessToken(f: typeof fetch = fetch, force = false): Promise<string | null> {
  const s = session;
  if (!s || !authServer) return null;
  if (!force && s.expires_at - 60 > Date.now() / 1000) return s.access_token;
  if (!inflight) {
    inflight = (async () => {
      const r = await refreshSession(authServer!, s.refresh_token, f);
      if (r.ok) { setSession(r.session); return r.session.access_token; }
      if (r.fatal) { endSession('Ta session a pris fin : reconnecte-toi avec un nouveau code. Tes bilans sont toujours sur cet appareil.'); }
      return null;
    })().finally(() => { inflight = null; });
  }
  return inflight;
}

export const ACCOUNT_GONE = 'Ton compte n\'existe plus sur le serveur (il a été supprimé). Reconnecte-toi avec un nouveau code : un nouveau compte sera créé. Tes bilans sont toujours sur cet appareil.';
let verifiedAt = 0;
/** Vérifie (au plus une fois toutes les 5 minutes) que le compte connecté existe encore. Faux = session terminée et personne prévenue ; vrai = tout va bien ou on ne sait pas (hors ligne…). */
export async function verifyAccount(force = false, f: typeof fetch = fetch): Promise<boolean> {
  const s = session;
  if (!s || !authServer) return true;
  if (!force && Date.now() - verifiedAt < 5 * 60_000) return true;
  const token = await getAccessToken(f);
  if (!token) return !!session; // session terminée pendant le renouvellement : déjà signalée
  const st = await accountStatus(authServer, token, f);
  if (st === 'gone') { endSession(ACCOUNT_GONE); return false; }
  if (st === 'ok') verifiedAt = Date.now();
  return true;
}

/** Session terminée côté serveur : on efface tout ce qui rend « membre » et on prévient. */
export function endSession(message?: string): void {
  setSession(null);
  update((n) => { n.settings.account = null; });
  if (message) setNotice({ ok: false, text: message });
}

/** Déconnexion voulue par la personne. Les bilans restent sur l'appareil ; les autres appareils restent connectés. */
export async function signOut(): Promise<void> {
  const s = session;
  endSession();
  if (s && authServer) await signOutServer(authServer, s.access_token);
}

/** Au démarrage : une identité « confirmée » sans session (ancienne version) ne donne aucun accès membre. */
export function initSession(): void {
  if (authServer && !session && getState().settings.account) update((n) => { n.settings.account = null; });
}
