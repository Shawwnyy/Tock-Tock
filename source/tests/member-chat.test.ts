// Discussion : cohérence entre l'appli et le fichier SQL, conditions d'utilisation, vérification des images.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { CHAT_CHECKS, CHAT_ERRORS, CHAT_TERMS, CHAT_TERMS_VERSION, IMAGE_CONFIRM, IMAGE_DELAY_MINUTES, MAX_MESSAGE, PSEUDO_RE, REPORT_REASONS, validPseudo } from '../src/local/chatTerms.ts';
import { fitSize, MAX_PIXELS, sniffImage } from '../src/local/imageTools.ts';

const sql = readFileSync(new URL('../supabase/migrations/20261203000000_member_chat.sql', import.meta.url), 'utf8');
const rootSql = readFileSync(new URL('../../supabase-chat.sql', import.meta.url), 'utf8');

describe('cohérence appli / SQL', () => {
  test('la version des conditions est la même dans l\'appli et dans le SQL', () => {
    const m = /chat_terms_version\(\)[\s\S]*?select '([^']+)'::text/.exec(sql);
    expect(m?.[1]).toBe(CHAT_TERMS_VERSION);
  });
  test('le fichier SQL à la racine est identique à celui des migrations', () => { expect(rootSql).toBe(sql); });
  test('chaque erreur « chat:… » du SQL a une phrase en français', () => {
    const codes = [...new Set([...sql.matchAll(/raise exception 'chat:(\w+)'/g)].map((m) => m[1]))];
    expect(codes.length).toBeGreaterThan(25);
    const missing = codes.filter((c) => !CHAT_ERRORS[c]);
    expect(missing).toEqual([]);
  });
  test('les motifs de signalement sont les mêmes', () => {
    const m = /reason\s+text not null check \(reason in \(([^)]+)\)\)/.exec(sql);
    const ids = [...(m?.[1] ?? '').matchAll(/'(\w+)'/g)].map((x) => x[1]);
    expect(REPORT_REASONS.map((r) => r.id).sort()).toEqual(ids.sort());
    const m2 = /p_reason not in \(([^)]+)\)/.exec(sql);
    expect([...(m2?.[1] ?? '').matchAll(/'(\w+)'/g)].map((x) => x[1]).sort()).toEqual(ids.sort());
  });
  test('le format du pseudo est le même (appli et SQL)', () => {
    expect(sql).toContain(PSEUDO_RE.source.replace(/\\\./g, '.'));
    for (const ok of ['Alice', 'a_b', 'Jean-Paul', 'x.y.z', 'abc', 'A1b2']) expect(validPseudo(ok)).toBe(true);
    for (const bad of ['ab', 'a b', '12345', 'Élodie', 'x'.repeat(21), 'a@b.fr', '-abc', '.abc', '']) expect(validPseudo(bad)).toBe(false);
  });
  test('les limites sont les mêmes (message, délai des images)', () => {
    expect(sql).toContain(`char_length(body) <= ${MAX_MESSAGE}`);
    expect(sql).toContain(`interval '${IMAGE_DELAY_MINUTES} minutes'`);
    expect(sql).toContain('chat_terms_version()');
  });
  test('aucune table du chat n\'est ouverte directement : pas de « grant select/insert » ni de policy sur public.chat_*', () => {
    expect(/grant\s+(select|insert|update|delete|all)[^;]*public\.chat_/i.test(sql)).toBe(false);
    expect(/create policy[^;]*on public\.chat_/i.test(sql)).toBe(false);
  });
  test('le dossier d\'images est privé et limité au JPEG', () => {
    expect(sql).toMatch(/values \('chat-images', 'chat-images', false, \d+, array\['image\/jpeg'\]\)/);
  });
});

describe('conditions d\'utilisation', () => {
  const all = CHAT_TERMS.flatMap((s) => [s.title, ...s.items]).join(' ').toLowerCase();
  test('sections complètes, identifiants uniques', () => {
    expect(new Set(CHAT_TERMS.map((s) => s.id)).size).toBe(CHAT_TERMS.length);
    expect(CHAT_TERMS.every((s) => s.title && s.items.length > 0 && s.items.every((i) => i.length > 20))).toBe(true);
  });
  test('interdit explicitement la haine, le racisme, le sexisme et les contenus sexuels ou violents, pour les messages ET les images', () => {
    for (const w of ['racistes', 'sexistes', 'homophobes', 'transphobes', 'harcèlement', 'sexuels', 'violence', 'dans les messages comme dans les images', 'mineure']) expect(all.includes(w)).toBe(true);
    expect(all).toContain('aucune image haineuse');
  });
  test('dit les limites : pas de chiffrement de bout en bout, pas d\'analyse automatique des images, modération non immédiate', () => {
    expect(all).toContain('pas chiffré de bout en bout');
    expect(all).toContain('aucune image n\'est analysée automatiquement');
    expect(all).toContain('pas 24 h sur 24');
  });
  test('donne les numéros d\'urgence et de signalement', () => { for (const w of ['3114', '112', '3018', 'internet-signalement.gouv.fr']) expect(all).toContain(w); });
  test('cases à cocher : lecture, âge, engagement contre la haine, limites comprises', () => {
    expect(CHAT_CHECKS.map((c) => c.id)).toEqual(['lu', 'age', 'haine', 'limites']);
    expect(CHAT_CHECKS.find((c) => c.id === 'haine')!.label).toMatch(/haine.*racisme.*sexisme/);
  });
  test('chaque envoi d\'image demande de confirmer la charte', () => { expect(IMAGE_CONFIRM).toMatch(/ni haine, ni racisme, ni sexisme/); });
});

// Fabrique de petits fichiers valides (en-têtes seulement)
const jpeg = (w: number, h: number, pre: number[][] = []) => Uint8Array.from([0xff, 0xd8, ...pre.flat(), 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const png = (w: number, h: number) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, w >>> 24, (w >> 16) & 255, (w >> 8) & 255, w & 255, h >>> 24, (h >> 16) & 255, (h >> 8) & 255, h & 255, 8, 2, 0, 0, 0]);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const webpX = (w: number, h: number) => Uint8Array.from([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii('VP8X'), 10, 0, 0, 0, 0, 0, 0, 0, (w - 1) & 255, ((w - 1) >> 8) & 255, ((w - 1) >> 16) & 255, (h - 1) & 255, ((h - 1) >> 8) & 255, ((h - 1) >> 16) & 255]);

describe('vérification des images', () => {
  test('JPEG : type et dimensions lus', () => { expect(sniffImage(jpeg(800, 600))).toEqual({ type: 'jpeg', width: 800, height: 600 }); });
  test('JPEG avec un gros bloc de métadonnées (EXIF) avant les dimensions', () => {
    const app1 = [0xff, 0xe1, 0x00, 0x0a, ...ascii('Exif'), 0, 0, 1, 2];
    expect(sniffImage(jpeg(1234, 987, [app1]))).toEqual({ type: 'jpeg', width: 1234, height: 987 });
  });
  test('PNG et WebP', () => {
    expect(sniffImage(png(1920, 1080))).toEqual({ type: 'png', width: 1920, height: 1080 });
    expect(sniffImage(webpX(4000, 3000))).toEqual({ type: 'webp', width: 4000, height: 3000 });
  });
  test('refuse ce qui n\'est pas une image acceptée, même avec une belle extension', () => {
    expect(sniffImage(Uint8Array.from(ascii('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')))).toBeNull();
    expect(sniffImage(Uint8Array.from(ascii('GIF89a......................................')))).toBeNull();
    expect(sniffImage(Uint8Array.from(ascii('%PDF-1.7 ................................')))).toBeNull();
    expect(sniffImage(Uint8Array.from(ascii('<html><body>pas une image</body></html>....')))).toBeNull();
    expect(sniffImage(new Uint8Array(0))).toBeNull();
  });
  test('refuse les fichiers tronqués ou aux dimensions nulles', () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff]))).toBeNull();
    expect(sniffImage(jpeg(0, 0))).toBeNull();
    expect(sniffImage(png(0, 10))).toBeNull();
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x01]))).toBeNull();
  });
  test('les dimensions démesurées sont lisibles (donc refusables avant le décodage)', () => {
    const big = sniffImage(png(30000, 30000))!;
    expect(big.width * big.height).toBeGreaterThan(MAX_PIXELS);
  });
  test('réduction : jamais d\'agrandissement, ratio conservé', () => {
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitSize(3200, 1600)).toEqual({ width: 1600, height: 800 });
    expect(fitSize(1000, 4000)).toEqual({ width: 400, height: 1600 });
    expect(fitSize(1, 1)).toEqual({ width: 1, height: 1 });
  });
});
