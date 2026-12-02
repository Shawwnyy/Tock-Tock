// Retour d'un lien de connexion reçu par e-mail : « …/#access_token=… ». À appeler UNE fois, avant l'affichage.
// 1) l'adresse est nettoyée aussitôt (le jeton ne reste ni dans la barre d'adresse, ni dans l'historique) ;
// 2) le SERVEUR dit à qui appartient le jeton ; 3) on ne garde que l'identifiant masqué, jamais le jeton.
import { LINK_ERROR_MESSAGE, authServer, confirmLinkToken, parseAuthHash } from './gotrue';
import { update } from './store';

export type AuthReturn = { ok: true; masked: string } | { ok: false; message: string } | null;
let current: AuthReturn = null;
const subs = new Set<() => void>();
const set = (v: AuthReturn) => { current = v; subs.forEach((f) => f()); };

export const subscribeAuthReturn = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const getAuthReturn = (): AuthReturn => current;
export const dismissAuthReturn = () => set(null);

export function consumeAuthReturn(): void {
  if (typeof window === 'undefined') return;
  const parsed = parseAuthHash(window.location.hash);
  if (!parsed) return;
  try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch { window.location.hash = ''; }
  if (parsed.kind === 'error') { set({ ok: false, message: LINK_ERROR_MESSAGE(parsed.code) }); return; }
  if (!authServer) { set({ ok: false, message: 'Aucun serveur d\'authentification n\'est relié à ce fichier.' }); return; }
  void confirmLinkToken(authServer, parsed.token).then((r) => {
    if (!r.ok) { set({ ok: false, message: r.message }); return; }
    update((n) => { n.settings.account = { kind: r.kind, masked: r.masked, verified_at: new Date().toISOString() }; });
    set({ ok: true, masked: r.masked });
  });
}
