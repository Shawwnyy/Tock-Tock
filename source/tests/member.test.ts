// Espace membre : session (jetons), renouvellement, déconnexion, et sauvegarde en ligne (ce qui part, fusion, empreinte).
import { describe, expect, test } from 'bun:test';
import { refreshSession, sessionFromBody, signOutServer, verifyCodeSession } from '../src/local/gotrue.ts';
import { applyCloud, buildCloudData, fingerprint, stable } from '../src/local/cloud.ts';
import { getState } from '../src/local/store.ts';

const srv = { url: 'https://abcd.supabase.co/', key: 'sb_publishable_test' };
type Call = { url: string; init: RequestInit };
function fakeFetch(status: number, body: unknown, calls: Call[] = []): typeof fetch {
  return (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }); }) as unknown as typeof fetch;
}
const down = (async () => { throw new TypeError('network'); }) as unknown as typeof fetch;
const goodBody = { access_token: 'at.jwt.sig', refresh_token: 'rt1', expires_in: 3600, expires_at: 2000000000, user: { id: 'u-1', email: 'leo@example.com' } };

describe('session reçue après un code valide', () => {
  test('lue depuis la réponse du serveur : jetons, expiration, identifiant', () => {
    expect(sessionFromBody(goodBody)).toEqual({ access_token: 'at.jwt.sig', refresh_token: 'rt1', expires_at: 2000000000, user_id: 'u-1' });
  });
  test('sans expires_at : calculée depuis expires_in ; sans rien : 1 heure par défaut', () => {
    expect(sessionFromBody({ ...goodBody, expires_at: undefined, expires_in: 600 }, 1000)?.expires_at).toBe(1600);
    expect(sessionFromBody({ ...goodBody, expires_at: undefined, expires_in: undefined }, 1000)?.expires_at).toBe(4600);
  });
  test('incomplète (pas de jeton de renouvellement, pas d\'identifiant) : refusée, jamais devinée', () => {
    expect(sessionFromBody({ ...goodBody, refresh_token: '' })).toBeNull();
    expect(sessionFromBody({ ...goodBody, user: {} })).toBeNull();
    expect(sessionFromBody({})).toBeNull();
    expect(sessionFromBody(null)).toBeNull();
  });
  test('vérification du code : route, corps, clé publique seule dans apikey, session renvoyée', async () => {
    const calls: Call[] = [];
    const r = await verifyCodeSession(srv, 'email', 'leo@example.com', '123456', fakeFetch(200, goodBody, calls));
    expect(r).toEqual({ ok: true, session: expect.objectContaining({ user_id: 'u-1' }) });
    expect(calls[0].url).toBe('https://abcd.supabase.co/auth/v1/verify');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ type: 'email', email: 'leo@example.com', token: '123456' });
    const h = calls[0].init.headers as Record<string, string>;
    expect(h.apikey).toBe('sb_publishable_test');
    expect(h.Authorization).toBeUndefined();
    expect(calls[0].init.credentials).toBe('omit');
  });
  test('code bon mais aucune session renvoyée : erreur, on ne se dit pas connecté', async () => {
    const r = await verifyCodeSession(srv, 'email', 'a@b.fr', '123456', fakeFetch(200, { user: { id: 'u' } }));
    expect(r).toEqual({ ok: false, message: expect.stringContaining('pas ouvert de session') });
  });
  test('mauvais code : message clair, aucune session', async () => {
    const r = await verifyCodeSession(srv, 'email', 'a@b.fr', '000000', fakeFetch(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' }));
    expect(r.ok).toBe(false);
  });
});

describe('renouvellement et déconnexion', () => {
  test('renouvellement réussi : nouvelle session', async () => {
    const calls: Call[] = [];
    const r = await refreshSession(srv, 'rt1', fakeFetch(200, { ...goodBody, access_token: 'at2.jwt.sig', refresh_token: 'rt2' }, calls));
    expect(r).toEqual({ ok: true, session: expect.objectContaining({ access_token: 'at2.jwt.sig', refresh_token: 'rt2' }) });
    expect(calls[0].url).toBe('https://abcd.supabase.co/auth/v1/token?grant_type=refresh_token');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ refresh_token: 'rt1' });
  });
  test('jeton de renouvellement refusé (400/401/403) : fatal, la session est terminée', async () => {
    for (const st of [400, 401, 403]) expect(await refreshSession(srv, 'x', fakeFetch(st, { error_code: 'refresh_token_not_found' }))).toEqual({ ok: false, fatal: true });
  });
  test('panne du serveur (500) ou réseau coupé : PAS fatal, la session est gardée et on réessaiera', async () => {
    expect(await refreshSession(srv, 'x', fakeFetch(500, {}))).toEqual({ ok: false, fatal: false });
    expect(await refreshSession(srv, 'x', fakeFetch(503, {}))).toEqual({ ok: false, fatal: false });
    expect(await refreshSession(srv, 'x', down)).toEqual({ ok: false, fatal: false });
  });
  test('réponse 200 sans session exploitable : non fatale', async () => {
    expect(await refreshSession(srv, 'x', fakeFetch(200, { hello: 1 }))).toEqual({ ok: false, fatal: false });
  });
  test('déconnexion : révoque cette session seulement ; ne plante jamais hors ligne', async () => {
    const calls: Call[] = [];
    await signOutServer(srv, 'at.jwt.sig', fakeFetch(204, null, calls));
    expect(calls[0].url).toBe('https://abcd.supabase.co/auth/v1/logout?scope=local');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer at.jwt.sig');
    await expect(signOutServer(srv, 'x', down)).resolves.toBeUndefined();
  });
});

describe('sauvegarde en ligne : ce qui part', () => {
  test('jamais le code PIN, la clé de discussion, les messages d\'aide ni les brouillons', () => {
    const s = structuredClone(getState());
    s.settings.pinHash = 'SECRET-PIN-HASH'; s.settings.pinSalt = 'SECRET-SALT';
    s.tickets = [{ id: 't1', subject: 'TICKET-PRIVE', body: 'TICKET-PRIVE', created_at: '2026-12-01' } as never];
    s.drafts = { x: 'BROUILLON-PRIVE' } as never;
    (s.chat as unknown as Record<string, unknown>).secret = 'CLE-DISCUSSION';
    const json = JSON.stringify(buildCloudData(s));
    for (const forbidden of ['SECRET-PIN-HASH', 'SECRET-SALT', 'TICKET-PRIVE', 'BROUILLON-PRIVE', 'CLE-DISCUSSION', 'pinHash', 'pinSalt', '"chat"', '"tickets"', '"drafts"']) expect(json).not.toContain(forbidden);
  });
  test('seuls les réglages d\'affichage listés sont envoyés (pas de compte, pas de consentement)', () => {
    const s = structuredClone(getState());
    s.settings.account = { kind: 'email', masked: 'l••@x.fr', verified_at: '2026-12-01T00:00:00Z' } as never;
    const cloud = buildCloudData(s);
    expect(Object.keys(cloud.settings)).not.toContain('account');
    expect(Object.keys(cloud.settings)).not.toContain('cloud_sync');
    expect(Object.keys(cloud.settings)).not.toContain('cloud_consent_at');
    expect(cloud.app).toBe('tock-tock');
  });
  test('empreinte : indépendante de l\'ordre des clés, sensible au moindre changement', () => {
    expect(stable({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe(stable({ a: [1, { c: 3, d: 2 }], b: 1 }));
    expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 }));
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
    expect(fingerprint({ a: [1, 2] })).not.toBe(fingerprint({ a: [2, 1] }));
    expect(fingerprint({ a: undefined, b: 1 })).toBe(fingerprint({ b: 1 }));
  });
});

describe('sauvegarde en ligne : fusion de deux appareils', () => {
  // « mood » est rangé dans le texte de l'événement pour pouvoir reconnaître la version gagnante
  const ck = (date: string, at: string, mood: number) => ({ id: `c-${date}`, checkin_date: date, updated_at: at, created_at: at, answers: [], tags: [], events: String(mood), note: '', pain: null }) as never;
  const mood = (c: unknown) => Number((c as { events: string }).events);
  const base = () => structuredClone(getState());
  test('fusion : union des jours ; pour un même jour, le bilan le plus récent gagne', () => {
    const local = base(); local.checkins = { '2026-12-01': ck('2026-12-01', '2026-12-01T10:00:00Z', 3), '2026-12-02': ck('2026-12-02', '2026-12-02T08:00:00Z', 9) };
    const cloud = buildCloudData(base()); cloud.checkins = { '2026-12-01': ck('2026-12-01', '2026-12-01T20:00:00Z', 8), '2026-11-30': ck('2026-11-30', '2026-11-30T20:00:00Z', 5) };
    const m = applyCloud(local, cloud, 'merge');
    expect(Object.keys(m.checkins).sort()).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
    expect(mood(m.checkins['2026-12-01'])).toBe(8);
    expect(mood(m.checkins['2026-12-02'])).toBe(9);
  });
  test('fusion : à date égale la version locale gagne ; rien n\'est perdu des deux côtés', () => {
    const local = base(); local.checkins = { '2026-12-01': ck('2026-12-01', '2026-12-01T10:00:00Z', 4) };
    const cloud = buildCloudData(base()); cloud.checkins = { '2026-12-01': ck('2026-12-01', '2026-12-01T10:00:00Z', 6) };
    expect(mood(applyCloud(local, cloud, 'merge').checkins['2026-12-01'])).toBe(4);
  });
  test('adoption : le cloud fait foi pour les données, l\'appareil garde son code PIN et sa discussion', () => {
    const local = base(); local.settings.pinHash = 'H'; local.checkins = { '2026-12-01': ck('2026-12-01', '2026-12-01T10:00:00Z', 1) };
    const cloud = buildCloudData(base()); cloud.checkins = { '2026-12-02': ck('2026-12-02', '2026-12-02T10:00:00Z', 7) };
    const a = applyCloud(local, cloud, 'adopt');
    expect(Object.keys(a.checkins)).toEqual(['2026-12-02']);
    expect(a.settings.pinHash).toBe('H');
    expect(a.chat).toEqual(local.chat);
  });
  test('sauvegarde illisible : refusée, l\'état local n\'est pas modifié', () => {
    const local = base();
    const bad = buildCloudData(base()); (bad as unknown as { checkins: unknown }).checkins = { '2026-12-01': { answers: 'pas un tableau' } };
    expect(() => applyCloud(local, bad, 'merge')).toThrow();
    expect(() => applyCloud(local, bad, 'adopt')).toThrow();
  });
  test('fusion : le code PIN local n\'est jamais touché', () => {
    const local = base(); local.settings.pinHash = 'H'; local.settings.pinSalt = 'S';
    const m = applyCloud(local, buildCloudData(base()), 'merge');
    expect(m.settings.pinHash).toBe('H'); expect(m.settings.pinSalt).toBe('S');
  });
});
