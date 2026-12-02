// Retour d'un lien de connexion reçu par e-mail : « …/#access_token=… ». À appeler UNE fois, avant l'affichage.
// 1) l'adresse est nettoyée aussitôt (le jeton ne reste ni dans la barre d'adresse, ni dans l'historique) ;
// 2) le SERVEUR dit à qui appartient le jeton ; 3) la session est ouverte (jetons gardés par session.ts) et l'identifiant masqué affiché.
import { LINK_ERROR_MESSAGE, authServer, confirmLinkToken, parseAuthHash } from './gotrue';
import { setNotice } from './notice';
import { setSession } from './session';
import { update } from './store';

export function consumeAuthReturn(): void {
  if (typeof window === 'undefined') return;
  const parsed = parseAuthHash(window.location.hash);
  if (!parsed) return;
  try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch { window.location.hash = ''; }
  if (parsed.kind === 'error') { setNotice({ ok: false, text: LINK_ERROR_MESSAGE(parsed.code) }); return; }
  if (!authServer) { setNotice({ ok: false, text: 'Aucun serveur d\'authentification n\'est relié à ce fichier.' }); return; }
  void confirmLinkToken(authServer, parsed.token).then((r) => {
    if (!r.ok) { setNotice({ ok: false, text: r.message }); return; }
    if (!parsed.refresh) { setNotice({ ok: false, text: 'Le lien est valide, mais il ne permet pas d\'ouvrir une session. Demande un code à 6 chiffres.' }); return; }
    setSession({ access_token: parsed.token, refresh_token: parsed.refresh, expires_at: parsed.expiresAt ?? Math.floor(Date.now() / 1000) + 3600, user_id: r.userId });
    update((n) => { n.settings.account = { kind: r.kind, masked: r.masked, verified_at: new Date().toISOString() }; });
    setNotice({ ok: true, text: `Connexion confirmée. Ton adresse ${r.masked} est confirmée.` });
  });
}
