// Sauvegarde en ligne des membres (FACULTATIVE) : les bilans ne quittent l'appareil que si la personne l'a activée elle-même.
// - une ligne par membre dans la table « member_backups » (règles d'accès : chacun ne voit que la sienne) ;
// - synchronisation « lire, fusionner, écrire » avec contrôle de version (aucun écrasement silencieux entre deux appareils) ;
// - ne part JAMAIS : code PIN, clé de discussion, tickets, brouillons, adresse, jetons de session.
import { useSyncExternalStore } from 'react';
import { authServer } from './gotrue';
import { purgeMyImages } from './communityApi';
import { endSession, getAccessToken, getSession, subscribeSession } from './session';
import { getState, normalizeStore, replaceAll, subscribeStore, update, type Settings, type Store } from './store';

// ---------------------------------------------------------------------------
// Contenu envoyé
// ---------------------------------------------------------------------------
const SYNCED_SETTINGS = ['name', 'theme', 'country', 'timezone', 'quickMode', 'chronicle_auto', 'includeNotes', 'includeGoals', 'includePain', 'includeHistory', 'pdfSensitive', 'fontScale', 'accent'] as const;

export interface CloudData {
  app: 'tock-tock'; format: 1;
  categories: Store['categories']; indicators: Store['indicators']; checkins: Store['checkins']; goals: Store['goals'];
  chronicles: Store['chronicles']; victories: Store['victories']; read: string[]; exlog: Store['exlog'];
  settings: Partial<Settings>;
}

export function buildCloudData(s: Store): CloudData {
  const settings: Record<string, unknown> = {};
  for (const k of SYNCED_SETTINGS) settings[k] = s.settings[k];
  return {
    app: 'tock-tock', format: 1, categories: s.categories, indicators: s.indicators, checkins: s.checkins, goals: s.goals,
    chronicles: s.chronicles, victories: s.victories, read: s.read, exlog: s.exlog, settings: settings as Partial<Settings>,
  };
}

/** Texte JSON stable (clés triées) : deux contenus identiques donnent toujours la même empreinte, quel que soit l'ordre des clés. */
export function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
}
export function fingerprint(v: unknown): string {
  const str = stable(v);
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0xdeadbeef;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0;
    h2 ^= h2 >>> 13;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}${str.length.toString(16)}`;
}

function pickSettings(c: Partial<Settings> | undefined): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const k of SYNCED_SETTINGS) if (c && c[k] !== undefined) out[k] = c[k];
  return out as Partial<Settings>;
}

/** Applique la sauvegarde en ligne à l'état local. `adopt` : le cloud fait foi ; `merge` : union (bilan le plus récent gagne, sinon la version locale). */
export function applyCloud(local: Store, cloud: CloudData, mode: 'adopt' | 'merge'): Store {
  const keepLocalDevice = { ...local };
  if (mode === 'adopt') {
    return normalizeStore({ ...keepLocalDevice, categories: cloud.categories, indicators: cloud.indicators, checkins: cloud.checkins, goals: cloud.goals, chronicles: cloud.chronicles, victories: cloud.victories, read: cloud.read, exlog: cloud.exlog, settings: { ...local.settings, ...pickSettings(cloud.settings) } });
  }
  const byId = <T extends { id: string }>(a: T[], b: T[]): T[] => { const m = new Map<string, T>(); for (const x of b) m.set(x.id, x); for (const x of a) m.set(x.id, x); return [...m.values()]; };
  const checkins: Store['checkins'] = { ...cloud.checkins };
  for (const [d, c] of Object.entries(local.checkins)) { const o = checkins[d]; if (!o || (c.updated_at ?? '') >= (o.updated_at ?? '')) checkins[d] = c; }
  const exKey = (e: { date: string; id: string }) => `${e.date}|${e.id}`;
  const ex = new Map<string, Store['exlog'][number]>(); for (const e of cloud.exlog ?? []) ex.set(exKey(e), e); for (const e of local.exlog) ex.set(exKey(e), e);
  return normalizeStore({
    ...keepLocalDevice,
    categories: byId(local.categories, cloud.categories ?? []), indicators: byId(local.indicators, cloud.indicators ?? []),
    checkins, goals: byId(local.goals, cloud.goals ?? []), chronicles: { ...(cloud.chronicles ?? {}), ...local.chronicles },
    victories: byId(local.victories, cloud.victories ?? []), read: [...new Set([...(cloud.read ?? []), ...local.read])], exlog: [...ex.values()],
    settings: { ...pickSettings(cloud.settings), ...local.settings },
  });
}

// ---------------------------------------------------------------------------
// État de la synchronisation (affiché dans « Mon espace > Sauvegarde »)
// ---------------------------------------------------------------------------
export type CloudState = 'off' | 'idle' | 'syncing' | 'ok' | 'error' | 'offline';
export interface CloudStatus { state: CloudState; at: string | null; message: string | null }
const META_KEY = 'tocktock.cloud.v1';
interface Meta { uid: string; hash: string | null; at: string | null }
function loadMeta(uid: string): Meta {
  try { const m = JSON.parse(localStorage.getItem(META_KEY) ?? 'null') as Meta | null; if (m && m.uid === uid) return m; } catch { /* absent */ }
  return { uid, hash: null, at: null };
}
function saveMeta(m: Meta | null): void { try { if (m) localStorage.setItem(META_KEY, JSON.stringify(m)); else localStorage.removeItem(META_KEY); } catch { /* facultatif */ } }

let status: CloudStatus = { state: 'off', at: null, message: null };
const subs = new Set<() => void>();
function setStatus(next: Partial<CloudStatus>): void { status = { ...status, ...next }; subs.forEach((f) => f()); }
export const getCloudStatus = (): CloudStatus => status;
export const subscribeCloud = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useCloudStatus = (): CloudStatus => useSyncExternalStore(subscribeCloud, getCloudStatus);

// ---------------------------------------------------------------------------
// Requêtes
// ---------------------------------------------------------------------------
class CloudError extends Error { constructor(public kind: 'auth' | 'network' | 'missing' | 'denied' | 'size' | 'conflict' | 'server' | 'images', message: string) { super(message); } }

async function rest(path: string, init: { method?: string; json?: unknown; prefer?: string } = {}, retried = false): Promise<Response> {
  if (!authServer) throw new CloudError('auth', 'Aucun serveur relié.');
  const token = await getAccessToken(undefined, retried);
  if (!token) throw new CloudError(getSession() ? 'network' : 'auth', getSession() ? 'Session non renouvelée pour le moment.' : 'Non connecté.');
  let res: Response;
  try {
    res = await fetch(`${authServer.url.replace(/\/$/, '')}/rest/v1/${path}`, {
      method: init.method ?? 'GET', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { apikey: authServer.key, Authorization: `Bearer ${token}`, Accept: 'application/json', ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(init.prefer ? { Prefer: init.prefer } : {}) },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
    });
  } catch { throw new CloudError('network', 'Hors ligne.'); }
  if (res.status === 401 && !retried) return rest(path, init, true); // jeton refusé : un renouvellement forcé, une seule fois
  if (res.ok) return res;
  if (res.status === 401) throw new CloudError('auth', 'Session refusée par le serveur.');
  if (res.status === 404) throw new CloudError('missing', 'Table absente.');
  if (res.status === 409) throw new CloudError('conflict', 'Doublon.');
  if (res.status === 403) throw new CloudError('denied', 'Accès refusé.');
  if (res.status === 413 || res.status === 400) { const t = await res.text().catch(() => ''); throw new CloudError(/size|check/i.test(t) ? 'size' : 'server', `Erreur ${res.status}`); }
  throw new CloudError('server', `Erreur ${res.status}`);
}

interface Row { data: CloudData; updated_at: string; checkins_count: number }
async function fetchRow(uid: string): Promise<Row | null> {
  const res = await rest(`member_backups?select=data,updated_at,checkins_count&user_id=eq.${encodeURIComponent(uid)}&limit=1`);
  const rows = (await res.json()) as Row[];
  return rows[0] ?? null;
}

function explain(e: unknown): { state: CloudState; message: string } {
  const k = e instanceof CloudError ? e.kind : 'server';
  if (k === 'images') return { state: 'error', message: (e as Error).message };
  if (k === 'network') return { state: 'offline', message: 'Hors ligne : la sauvegarde reprendra toute seule dès que la connexion revient.' };
  if (k === 'auth') return { state: 'error', message: 'Session terminée : reconnecte-toi avec un nouveau code pour reprendre la sauvegarde.' };
  if (k === 'missing') return { state: 'error', message: 'La base de sauvegarde n\'est pas installée sur le serveur (la personne qui gère le service doit exécuter le fichier supabase-membres.sql).' };
  if (k === 'denied') return { state: 'error', message: 'Le serveur refuse l\'accès à la sauvegarde (droits de la base à vérifier par la personne qui gère le service).' };
  if (k === 'size') return { state: 'error', message: 'La sauvegarde est trop volumineuse pour être envoyée (8 Mo maximum).' };
  return { state: 'error', message: 'Le serveur n\'a pas pu enregistrer la sauvegarde. Elle sera retentée automatiquement.' };
}

// ---------------------------------------------------------------------------
// Cycle de synchronisation : lire, fusionner, écrire (avec contrôle de version)
// ---------------------------------------------------------------------------
type Mode = 'auto' | 'adopt' | 'overwrite';
let running: Promise<void> | null = null;
let again: Mode | null = null;
let lastPull = 0;

async function cycle(mode: Mode): Promise<'done' | 'conflict'> {
  const sess = getSession();
  const st0 = getState();
  if (!authServer || !sess || !st0.settings.cloud_sync) { setStatus({ state: 'off', message: null }); return 'done'; }
  setStatus({ state: 'syncing', message: null });
  const meta = loadMeta(sess.user_id);
  const row = await fetchRow(sess.user_id);
  lastPull = Date.now();
  let local = getState();
  const localHash = fingerprint(buildCloudData(local));
  let result = local;
  if (row && mode !== 'overwrite') {
    const cloudHash = fingerprint(row.data);
    if (mode === 'adopt' || cloudHash !== meta.hash) {
      const localChanged = mode !== 'adopt' && (meta.hash === null || localHash !== meta.hash);
      try { result = applyCloud(local, row.data, localChanged ? 'merge' : 'adopt'); } catch { throw new CloudError('server', 'Sauvegarde en ligne illisible.'); }
      if (fingerprint(buildCloudData(result)) !== localHash) replaceAll(result);
      local = getState();
    }
  }
  const finalData = buildCloudData(result);
  const finalHash = fingerprint(finalData);
  const needPush = !row || mode === 'overwrite' || finalHash !== fingerprint(row.data);
  if (needPush) {
    const body = { data: finalData, checkins_count: Object.keys(finalData.checkins).length };
    if (row) {
      const res = await rest(`member_backups?user_id=eq.${encodeURIComponent(sess.user_id)}&updated_at=eq.${encodeURIComponent(row.updated_at)}`, { method: 'PATCH', json: body, prefer: 'return=representation' });
      const changed = (await res.json()) as unknown[];
      if (!changed.length) return 'conflict'; // un autre appareil a écrit entre-temps : on recommence
    } else {
      try { await rest('member_backups', { method: 'POST', json: { user_id: sess.user_id, ...body }, prefer: 'return=minimal' }); }
      catch (e) { if (e instanceof CloudError && e.kind === 'conflict') return 'conflict'; throw e; } // ligne créée entre-temps (doublon)
    }
  }
  saveMeta({ uid: sess.user_id, hash: finalHash, at: new Date().toISOString() });
  setStatus({ state: 'ok', at: new Date().toISOString(), message: null });
  return 'done';
}

export function syncNow(mode: Mode = 'auto'): Promise<void> {
  if (running) { again = mode === 'auto' ? (again ?? 'auto') : mode; return running; }
  running = (async () => {
    let next: Mode | null = mode;
    let tries = 0;
    while (next && tries < 4) {
      const m: Mode = next; next = null; again = null; tries++;
      try {
        const r = await cycle(m);
        if (r === 'conflict') next = 'auto'; // après un conflit on repart en mode normal, jamais en « écraser »
        else if (again) next = again;
      } catch (e) {
        const ex = explain(e);
        setStatus(ex);
        if (e instanceof CloudError && e.kind === 'auth' && !getSession()) setStatus({ state: 'off', message: null });
        return;
      }
    }
    if (next) setStatus({ state: 'error', message: 'Deux appareils écrivent en même temps : la sauvegarde sera retentée.' });
  })().finally(() => { running = null; });
  return running;
}

// ---------------------------------------------------------------------------
// Actions de la personne
// ---------------------------------------------------------------------------
export async function cloudSummary(): Promise<{ exists: boolean; count: number; updatedAt: string | null }> {
  const s = getSession();
  if (!s) throw new CloudError('auth', 'Non connecté.');
  const res = await rest(`member_backups?select=updated_at,checkins_count&user_id=eq.${encodeURIComponent(s.user_id)}&limit=1`);
  const rows = (await res.json()) as { updated_at: string; checkins_count: number }[];
  return rows[0] ? { exists: true, count: rows[0].checkins_count, updatedAt: rows[0].updated_at } : { exists: false, count: 0, updatedAt: null };
}
export const describeCloudError = (e: unknown): string => explain(e).message;

/** Active la sauvegarde en ligne (consentement daté) puis lance la première synchronisation. `choice` : que faire si le cloud et cet appareil ont déjà des données. */
export async function enableCloud(choice: 'merge' | 'cloud' | 'local' = 'merge'): Promise<void> {
  update((n) => { n.settings.cloud_sync = true; n.settings.cloud_consent_at = new Date().toISOString(); });
  saveMeta(getSession() ? { uid: getSession()!.user_id, hash: null, at: null } : null);
  await syncNow(choice === 'cloud' ? 'adopt' : choice === 'local' ? 'overwrite' : 'auto');
}
/** Arrête la sauvegarde. Les données déjà en ligne restent jusqu'à ce que la personne les supprime. */
export function disableCloud(): void {
  update((n) => { n.settings.cloud_sync = false; });
  setStatus({ state: 'off', message: null });
}
/** Supprime la sauvegarde en ligne (ligne de la table) et arrête la synchronisation. Les données locales ne sont pas touchées. */
export async function deleteCloudData(): Promise<void> {
  const s = getSession();
  if (s) await rest(`member_backups?user_id=eq.${encodeURIComponent(s.user_id)}`, { method: 'DELETE', prefer: 'return=minimal' });
  saveMeta(null);
  update((n) => { n.settings.cloud_sync = false; n.settings.cloud_consent_at = null; });
  setStatus({ state: 'off', at: null, message: null });
}
/** Supprime le compte (et sa sauvegarde en ligne) côté serveur, puis déconnecte. Les bilans restent sur cet appareil. */
export async function deleteAccount(): Promise<void> {
  // Les images de la discussion sont des fichiers : on les efface AVANT le compte (ensuite plus personne ne pourrait le faire).
  try { await purgeMyImages(); } catch { throw new CloudError('images', 'Les images de la discussion n\'ont pas pu être effacées : réessaie dans un moment, ton compte n\'a pas été supprimé.'); }
  await rest('rpc/delete_my_account', { method: 'POST', json: {}, prefer: 'return=minimal' });
  saveMeta(null);
  update((n) => { n.settings.cloud_sync = false; n.settings.cloud_consent_at = null; });
  endSession();
  setStatus({ state: 'off', at: null, message: null });
}

// ---------------------------------------------------------------------------
// Démarrage : sauvegarde automatique après chaque modification (4 s de calme), au retour sur l'onglet et au retour du réseau
// ---------------------------------------------------------------------------
let started = false;
export function startCloudSync(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const active = () => !!authServer && !!getSession() && getState().settings.cloud_sync;
  const schedule = (ms: number) => { if (!active()) return; if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; void maybeSync(); }, ms); };
  async function maybeSync() {
    const s = getSession(); if (!s || !active()) return;
    const meta = loadMeta(s.user_id);
    const same = meta.hash !== null && fingerprint(buildCloudData(getState())) === meta.hash;
    if (same && Date.now() - lastPull < 100000) return; // rien de changé ici, et une lecture récente : pas de requête inutile
    await syncNow('auto');
  }
  subscribeStore(() => schedule(4000));
  subscribeSession(() => { if (active()) schedule(500); else setStatus({ state: 'off', message: null }); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(300); });
  window.addEventListener('online', () => schedule(500));
  setInterval(() => { if (document.visibilityState === 'visible') schedule(100); }, 120000);
  setTimeout(() => { void maybeSync(); }, 800); // synchro de démarrage : son propre minuteur, pour qu'une écriture locale au chargement ne la repousse pas
}
