// Discussion entre membres : appels au serveur (fonctions « chat_… » de supabase-chat.sql) et au stockage des images.
// Aucune clé secrète ici : seule la clé publique et le jeton de la personne connectée sont envoyés ; ce sont les règles du serveur qui protègent.
import { accountStatus, authServer } from './gotrue';
import { ACCOUNT_GONE, endSession, getAccessToken, getSession } from './session';
import { CHAT_ERRORS } from './chatTerms';

export type ChatErrorKind = 'chat' | 'network' | 'not_installed' | 'auth' | 'server' | 'upload';
export class ChatError extends Error {
  constructor(public kind: ChatErrorKind, public code: string, message: string) { super(message); }
}

export const chatAvailableOnline = (): boolean => !!authServer;

export interface ChatMe {
  terms_version: string; has_profile: boolean; pseudo: string | null; needs_terms: boolean; accepted_at: string | null; images_from: string | null;
  banned: boolean; banned_until: string | null; ban_reason: string | null; is_mod: boolean;
}
export interface Channel { id: number; slug: string; name: string; description: string }
export interface Msg { id: number; author: string; mine: boolean; is_mod: boolean; body: string | null; image_path: string | null; created_at: string; hidden: boolean }
export interface DmItem { id: number; other: string; other_is_mod: boolean; state: 'pending' | 'accepted' | 'declined'; requested_by_me: boolean; blocked_by_me: boolean; last_at: string; preview: string | null; unread: number }
export interface ModReport {
  id: number; created_at: string; reason: string; detail: string | null; where_kind: 'salon' | 'prive'; where_label: string; reported: string; message_id: number | null;
  reporters: number; snapshot_body: string | null; snapshot_image: string | null; message_exists: boolean; message_hidden: boolean; reported_banned: boolean;
}

const base = (): string => (authServer ? authServer.url.replace(/\/$/, '') : '');
const BUCKET = 'chat-images';

async function authHeaders(force: boolean): Promise<Record<string, string>> {
  if (!authServer) throw new ChatError('auth', 'no_server', 'Aucun serveur relié.');
  const token = await getAccessToken(undefined, force);
  if (!token) throw new ChatError(getSession() ? 'network' : 'auth', 'no_token', getSession() ? 'Session non renouvelée pour le moment.' : CHAT_ERRORS.not_connected);
  return { apikey: authServer.key, Authorization: `Bearer ${token}` };
}

/** Phrase lisible pour une erreur du chat (à afficher à la personne). */
export function chatMessage(e: unknown): string {
  if (e instanceof ChatError) {
    if (e.kind === 'chat') return CHAT_ERRORS[e.code] ?? 'Cette action n\'a pas pu être faite.';
    if (e.kind === 'network') return 'Impossible de joindre le serveur : vérifie ta connexion.';
    if (e.kind === 'not_installed') return 'La discussion n\'est pas encore installée sur le serveur : la personne qui gère le service doit exécuter le fichier supabase-chat.sql.';
    if (e.kind === 'auth') return e.code === 'session_gone' ? ACCOUNT_GONE : 'Ta session est terminée : reconnecte-toi avec un nouveau code.';
    if (e.kind === 'upload') return e.message;
    return `Le serveur a rencontré un problème : réessaie dans un moment.${e.message.startsWith('HTTP ') ? ` (Détail technique : ${e.message})` : ''}`;
  }
  return 'Une erreur est survenue : réessaie.';
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}, retried = false): Promise<T> {
  const headers = await authHeaders(retried);
  let res: Response;
  try {
    res = await fetch(`${base()}/rest/v1/rpc/${fn}`, {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(args),
    });
  } catch { throw new ChatError('network', 'network', 'Hors ligne.'); }
  if (res.status === 401 && !retried) return rpc<T>(fn, args, true);
  if (res.ok) { const t = await res.text(); return (t ? JSON.parse(t) : null) as T; }
  let body: { message?: string; code?: string } = {};
  try { body = await res.json(); } catch { /* corps vide */ }
  const m = /^chat:(\w+)/.exec(body.message ?? '');
  if (m && m[1] === 'session_gone') return gone();
  if (m) return Promise.reject(new ChatError('chat', m[1], body.message ?? ''));
  // Clé étrangère refusée : le plus souvent le compte a été supprimé alors que le jeton restait valable. On vérifie auprès du serveur avant de déconnecter.
  if (body.code === '23503' && authServer && (await accountStatus(authServer, headers.Authorization.replace(/^Bearer /, ''))) === 'gone') return gone();
  if (res.status === 404 || body.code === 'PGRST202') throw new ChatError('not_installed', 'not_installed', 'Fonction absente.');
  if (res.status === 401) throw new ChatError('auth', 'auth', 'Session refusée.');
  const detail = [`HTTP ${res.status}`, body.code, body.message].filter(Boolean).join(' · ').slice(0, 220);
  throw new ChatError('server', String(res.status), detail);
}

/** Le compte n'existe plus : on met fin à la session (l'appli affiche alors l'écran de connexion avec l'explication). */
function gone(): never {
  endSession(ACCOUNT_GONE);
  throw new ChatError('auth', 'session_gone', ACCOUNT_GONE);
}

// --- Compte de chat ---------------------------------------------------------
export const me = () => rpc<ChatMe>('chat_me');
export const acceptTerms = (version: string, pseudo?: string) => rpc<ChatMe>('chat_accept_terms', { p_version: version, p_confirm: true, p_pseudo: pseudo ?? null });
export const channels = () => rpc<Channel[]>('chat_channels');

// --- Salons -----------------------------------------------------------------
export interface Page { after?: number; before?: number; limit?: number }
export const messages = (channel: number, p: Page = {}) => rpc<Msg[]>('chat_messages', { p_channel: channel, p_after: p.after ?? 0, p_before: p.before ?? null, p_limit: p.limit ?? 50 });
export const post = (channel: number, body: string, image?: string | null) => rpc<number>('chat_post', { p_channel: channel, p_body: body, p_image: image ?? null });
export const deleteMessage = async (id: number): Promise<void> => {
  const path = await rpc<string | null>('chat_delete_message', { p_id: id });
  if (path) await removeImages([path]).catch(() => undefined); // le message est déjà supprimé ; le fichier reste au pire inaccessible
};
export const report = (id: number, reason: string, detail?: string) => rpc<{ hidden: boolean }>('chat_report', { p_message: id, p_reason: reason, p_detail: detail?.trim() || null });

// --- Messages privés --------------------------------------------------------
export const dmStart = (pseudo: string, body: string) => rpc<number>('chat_dm_start', { p_pseudo: pseudo, p_body: body });
export const dmList = () => rpc<DmItem[]>('chat_dm_list');
export const dmMessages = (conv: number, p: Page = {}) => rpc<Msg[]>('chat_dm_messages', { p_conv: conv, p_after: p.after ?? 0, p_before: p.before ?? null, p_limit: p.limit ?? 50 });
export const dmPost = (conv: number, body: string, image?: string | null) => rpc<number>('chat_dm_post', { p_conv: conv, p_body: body, p_image: image ?? null });
export const dmRespond = (conv: number, accept: boolean) => rpc<null>('chat_dm_respond', { p_conv: conv, p_accept: accept });

// --- Blocage ----------------------------------------------------------------
export const block = (pseudo: string) => rpc<null>('chat_block', { p_pseudo: pseudo });
export const unblock = (pseudo: string) => rpc<null>('chat_unblock', { p_pseudo: pseudo });
export const blocked = () => rpc<{ pseudo: string }[]>('chat_blocked').then((r) => r.map((x) => x.pseudo));

// --- Modération -------------------------------------------------------------
export const modQueue = () => rpc<ModReport[]>('chat_mod_queue');
export const modAct = async (id: number, action: 'dismiss' | 'delete' | 'ban', days?: number): Promise<{ filesLeft: number }> => {
  const paths = (await rpc<string[]>('chat_mod_act', { p_report: id, p_action: action, p_ban_days: days ?? null })) ?? [];
  if (!paths.length) return { filesLeft: 0 };
  try { await removeImages(paths); await rpc('chat_mod_trash_done', { p_paths: paths }); return { filesLeft: 0 }; } catch { return { filesLeft: paths.length }; }
};
export const modTrash = () => rpc<string[]>('chat_mod_trash');
export const modTrashRun = async (): Promise<number> => {
  const paths = (await modTrash()) ?? [];
  if (!paths.length) return 0;
  await removeImages(paths); await rpc('chat_mod_trash_done', { p_paths: paths });
  return paths.length;
};
export const modUnban = (pseudo: string) => rpc<null>('chat_mod_unban', { p_pseudo: pseudo });

// --- Quitter ----------------------------------------------------------------
/** Efface pseudo, messages, conversations, puis les fichiers images de la personne. */
export async function leaveChat(): Promise<void> {
  const paths = (await rpc<string[]>('chat_leave')) ?? [];
  await purgeMyImages(paths);
}

// ---------------------------------------------------------------------------
// Stockage des images (dossier privé « chat-images »)
// ---------------------------------------------------------------------------
async function storage(path: string, init: RequestInit & { json?: unknown } = {}, retried = false): Promise<Response> {
  const headers = await authHeaders(retried);
  let res: Response;
  try {
    res = await fetch(`${base()}/storage/v1/${path}`, {
      ...init, credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { ...headers, ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...((init.headers as Record<string, string>) ?? {}) },
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
  } catch { throw new ChatError('network', 'network', 'Hors ligne.'); }
  if (res.status === 401 && !retried) return storage(path, init, true);
  return res;
}

const randomId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID().toLowerCase();
  const b = new Uint8Array(16); crypto.getRandomValues(b); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/** Envoie une image (déjà recompressée en JPEG) dans le dossier de la personne ; renvoie le chemin à joindre au message. */
export async function uploadImage(blob: Blob): Promise<string> {
  const s = getSession();
  if (!s) throw new ChatError('auth', 'auth', CHAT_ERRORS.not_connected);
  const path = `${s.user_id}/${randomId()}.jpg`;
  const res = await storage(`object/${BUCKET}/${path}`, { method: 'POST', body: blob, headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false', 'cache-control': 'max-age=3600' } });
  if (res.ok) return path;
  if (res.status === 413) throw new ChatError('upload', 'too_big', 'L\'image est trop lourde.');
  if (res.status === 404) throw new ChatError('not_installed', 'not_installed', 'Dossier absent.');
  if (res.status === 400 || res.status === 403) throw new ChatError('upload', 'refused', 'L\'envoi de l\'image a été refusé : les images ne sont possibles que quelques minutes après l\'acceptation des règles, et le nombre de fichiers est limité.');
  throw new ChatError('server', String(res.status), `Erreur ${res.status}`);
}

/** Télécharge une image (avec les droits de la personne) ; le navigateur l'affiche ensuite via une adresse locale « blob: ». */
export async function fetchImage(path: string): Promise<Blob> {
  const res = await storage(`object/authenticated/${BUCKET}/${path}`);
  if (!res.ok) throw new ChatError('server', String(res.status), 'Image indisponible.');
  const blob = await res.blob();
  if (!/^image\/(jpeg|png|webp)/.test(blob.type)) throw new ChatError('server', 'type', 'Type de fichier inattendu.');
  return blob;
}

export async function removeImages(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const res = await storage(`object/${BUCKET}`, { method: 'DELETE', json: { prefixes: paths } });
  if (!res.ok && res.status !== 404) throw new ChatError('server', String(res.status), 'Suppression impossible.');
}

/** Efface toutes les images de la personne (liste de son dossier + chemins connus). Ignore un dossier inexistant (chat non installé). */
export async function purgeMyImages(extra: string[] = []): Promise<void> {
  const s = getSession();
  if (!s || !authServer) return;
  let names: string[] = [];
  const res = await storage(`object/list/${BUCKET}`, { method: 'POST', json: { prefix: s.user_id, limit: 1000, offset: 0 } });
  if (res.ok) { const rows = (await res.json()) as { name: string }[]; names = rows.map((r) => `${s.user_id}/${r.name}`); }
  else if (res.status >= 500) throw new ChatError('server', String(res.status), 'Stockage indisponible.');
  const all = [...new Set([...extra, ...names])];
  for (let i = 0; i < all.length; i += 100) await removeImages(all.slice(i, i + 100));
}

// ---------------------------------------------------------------------------
// Affichage des images : cache d'adresses « blob: » limité, libérées quand elles sortent du cache.
// ---------------------------------------------------------------------------
const cache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();
const CACHE_MAX = 60;
export async function imageUrl(path: string): Promise<string> {
  const hit = cache.get(path);
  if (hit) { cache.delete(path); cache.set(path, hit); return hit; }
  const pending = inflight.get(path);
  if (pending) return pending;
  const p = fetchImage(path).then((b) => {
    const url = URL.createObjectURL(b);
    cache.set(path, url);
    while (cache.size > CACHE_MAX) { const [k, v] = cache.entries().next().value as [string, string]; URL.revokeObjectURL(v); cache.delete(k); }
    return url;
  }).finally(() => inflight.delete(path));
  inflight.set(path, p);
  return p;
}
/** À appeler quand on quitte la discussion ou la session : libère toutes les images gardées en mémoire. */
export function clearImageCache(): void { for (const v of cache.values()) URL.revokeObjectURL(v); cache.clear(); }
