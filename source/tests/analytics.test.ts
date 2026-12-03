// Statistiques avancées : exactitude des calculs, absence de zéros inventés, prudence des observations.
import { describe, expect, test } from 'bun:test';
import { badges, buildRows, distribution, heatGrid, indicatorLinks, insights, longestPause, mean, mondayOf, movingAverage, pearson, signed, tagEffects, trendDelta, weekdayIndex, weekdayStats, weekRecap } from '../src/local/analytics.ts';
import { seed, type LocalCheckin, type Store } from '../src/local/store.ts';
import { addDays } from '../supabase/functions/_shared/stats.ts';

const base = (): Store => seed(); // état neuf à chaque test : l'état global est partagé avec les autres fichiers de tests
function ck(s: Store, date: string, vals: Record<string, number | null>, tags: string[] = [], extra: Partial<LocalCheckin> = {}): LocalCheckin {
  const answers = Object.entries(vals).map(([key, v]) => {
    const i = s.indicators.find((x) => x.template_key === key)!;
    const cat = s.categories.find((c) => c.id === i.category_id)!;
    return { snapshot: { indicator_id: i.id, name: i.name, category_id: cat.id, category_name: cat.name, response_type: 'scale' as const, scale_min: 0, scale_max: 10, choices: null, include_in_average: true }, value_num: v, value_text: null, value_choice: null };
  });
  return { checkin_date: date, answers, tags, updated_at: `${date}T20:00:00Z`, ...extra } as LocalCheckin;
}
const T = '2026-12-02'; // un mercredi

describe('dates', () => {
  test('jour de la semaine : lundi = 0', () => {
    expect(weekdayIndex('2026-11-30')).toBe(0); // lundi
    expect(weekdayIndex('2026-12-02')).toBe(2); // mercredi
    expect(weekdayIndex('2026-12-06')).toBe(6); // dimanche
    expect(weekdayIndex('1970-01-01')).toBe(3); // jeudi
    expect(mondayOf('2026-12-06')).toBe('2026-11-30');
    expect(mondayOf('2026-11-30')).toBe('2026-11-30');
  });
});

describe('moyennes sans zéro inventé', () => {
  test('mean ignore null et ne compte jamais un manque comme 0', () => {
    expect(mean([4, null, 8, undefined])).toBe(6);
    expect(mean([null, null])).toBeNull();
    expect(mean([])).toBeNull();
  });
  test('buildRows : un jour sans bilan reste vide, un jour sans réponse numérique a une moyenne null', () => {
    const s = base();
    s.checkins['2026-12-01'] = ck(s, '2026-12-01', { mood: 6, joy: 8 });
    s.checkins['2026-12-02'] = ck(s, '2026-12-02', {}, ['Sport']);
    const rows = buildRows(s.checkins, '2026-11-30', '2026-12-02');
    expect(rows.map((r) => r.has)).toEqual([false, true, true]);
    expect(rows[0].general).toBeNull();
    expect(rows[1].general).toBe(7);
    expect(rows[2].general).toBeNull();
    expect(rows[2].tags).toEqual(['Sport']);
  });
  test('moyenne mobile : pas de lissage sans assez de données', () => {
    const v: (number | null)[] = [5, null, null, null, 7, 9, 8, null, null, null, null, null, null, null];
    const m = movingAverage(v, 7, 3);
    expect(m[0]).toBeNull(); expect(m[4]).toBeNull();
    expect(m[5]).toBeCloseTo((5 + 7 + 9) / 3, 9);
    expect(m[6]).toBeCloseTo((5 + 7 + 9 + 8) / 4, 9);
    expect(m[13]).toBeNull(); // la fenêtre ne contient plus que le vide
  });
});

describe('corrélation', () => {
  test('Pearson : parfaite, inverse, indépendante, constante', () => {
    const x = Array.from({ length: 12 }, (_, i) => i);
    expect(pearson(x, x.map((v) => 2 * v + 1))?.r).toBeCloseTo(1, 9);
    expect(pearson(x, x.map((v) => -v))?.r).toBeCloseTo(-1, 9);
    expect(pearson(x, x.map(() => 5))).toBeNull();
    expect(pearson(x.slice(0, 5), x.slice(0, 5), 10)).toBeNull();
  });
  test('Pearson : seuls les jours où les deux valeurs existent comptent', () => {
    const x = [1, 2, 3, null, 5, 6, 7, 8, 9, 10, 11, 12], y = [2, 4, 6, 99, 10, 12, 14, 16, 18, 20, null, 24];
    const c = pearson(x, y, 10)!;
    expect(c.n).toBe(10);
    expect(c.r).toBeCloseTo(1, 9);
  });
});

describe('jours de la semaine, répartition, étiquettes', () => {
  test('moyenne par jour de la semaine avec le nombre de jours', () => {
    const s = base();
    for (const d of ['2026-11-30', '2026-12-07']) s.checkins[d] = ck(s, d, { mood: 4 }); // lundis
    s.checkins['2026-12-05'] = ck(s, '2026-12-05', { mood: 9 }); // samedi
    const w = weekdayStats(buildRows(s.checkins, '2026-11-30', '2026-12-07'));
    expect(w[0]).toEqual({ avg: 4, n: 2 });
    expect(w[5]).toEqual({ avg: 9, n: 1 });
    expect(w[1]).toEqual({ avg: null, n: 0 });
  });
  test('répartition : bornes incluses à gauche, 10 compris dans la dernière tranche', () => {
    const s = base();
    [0, 2, 3.9, 4, 7.99, 8, 10].forEach((v, i) => { const d = addDays('2026-11-01', i); s.checkins[d] = ck(s, d, { mood: v }); });
    const dist = distribution(buildRows(s.checkins, '2026-11-01', '2026-11-07'));
    expect(dist.map((x) => x.n)).toEqual([1, 2, 1, 1, 2]);
    expect(dist.reduce((a, b) => a + b.n, 0)).toBe(7);
  });
  test('effet d\'une étiquette : exige au moins 3 jours de chaque côté', () => {
    const s = base();
    for (let i = 0; i < 10; i++) { const d = addDays('2026-11-01', i); s.checkins[d] = ck(s, d, { mood: i < 4 ? 8 : 5 }, i < 4 ? ['Sport'] : []); }
    const eff = tagEffects(buildRows(s.checkins, '2026-11-01', '2026-11-10'), 3);
    expect(eff).toHaveLength(1);
    expect(eff[0]).toMatchObject({ tag: 'Sport', nWith: 4, nWithout: 6, withAvg: 8, withoutAvg: 5, delta: 3 });
    expect(tagEffects(buildRows(s.checkins, '2026-11-01', '2026-11-10'), 5)).toHaveLength(0);
  });
  test('liens entre indicateurs : sommeil ↔ énergie ressortent, un indicateur constant est ignoré', () => {
    const s = base();
    for (let i = 0; i < 20; i++) { const d = addDays('2026-11-01', i); const v = (i * 7) % 10; s.checkins[d] = ck(s, d, { sleep: v, energy: Math.min(10, v + 1), joy: 5 }); }
    const rows = buildRows(s.checkins, '2026-11-01', '2026-11-20');
    const ids = ['sleep', 'energy', 'joy'].map((k) => { const i = s.indicators.find((x) => x.template_key === k)!; return { id: i.id, name: i.name }; });
    const l = indicatorLinks(rows, ids, 12);
    expect(l).toHaveLength(1);
    expect(l[0].r).toBeGreaterThan(0.95);
    expect(l[0].n).toBe(20);
  });
});

describe('tendance et observations prudentes', () => {
  test('tendance : null sans données des deux périodes', () => {
    const s = base();
    s.checkins['2026-12-02'] = ck(s, '2026-12-02', { mood: 5 });
    expect(trendDelta(buildRows(s.checkins, '2026-11-04', T), 14)).toBeNull();
  });
  test('observations : rien n\'est affiché sans assez de jours, et toujours le nombre de jours derrière', () => {
    const s = base();
    for (let i = 0; i < 3; i++) { const d = addDays(T, -i); s.checkins[d] = ck(s, d, { mood: 5 }, ['Sport']); }
    const out = insights(s, T);
    expect(out.map((x) => x.id)).toEqual(['regularity']);
    expect(out[0].text).toContain('3 bilans');
  });
  test('observations : tendance à la hausse, étiquette utile ; formulées sans cause ni diagnostic', () => {
    const s = base();
    for (let i = 0; i < 28; i++) { const d = addDays(T, -i); s.checkins[d] = ck(s, d, { mood: i < 14 ? 8 : 5 }, i % 4 === 0 ? ['Sport'] : []); }
    const out = insights(s, T);
    const trend = out.find((x) => x.id === 'trend')!;
    expect(trend.text).toContain('plus haute');
    expect(trend.text).toContain('+3,0');
    expect(trend.detail).toContain('14 jours');
    for (const o of out) expect(o.text + o.detail).not.toMatch(/diagnostic de|tu souffres|dépress|cause de|à cause/i);
    const link = insights(s, T).find((x) => x.id === 'link');
    if (link) expect(link.detail).toContain('pas ce qui cause');
  });
  test('douleur : seulement à partir de 5 jours renseignés', () => {
    const s = base();
    for (let i = 0; i < 4; i++) { const d = addDays(T, -i); s.checkins[d] = ck(s, d, { mood: 5 }, [], { pain_score: 4, pain_zone: 'Dos' } as never); }
    expect(insights(s, T).some((x) => x.id === 'pain')).toBe(false);
    const d = addDays(T, -4); s.checkins[d] = ck(s, d, { mood: 5 }, [], { pain_score: 6, pain_zone: 'Dos' } as never);
    const pain = insights(s, T).find((x) => x.id === 'pain')!;
    expect(pain.text).toContain('5 fois sur'); // exact : « 5 foiss » doit échouer
    expect(pain.text).toContain('4,4/10');
    expect(pain.text).toContain('Dos (5)');
  });
});

describe('carte de chaleur annuelle', () => {
  test('53 semaines × 7 jours, alignée sur le lundi, finit aujourd\'hui', () => {
    const s = base();
    s.checkins[T] = ck(s, T, { mood: 7 });
    const g = heatGrid(s.checkins, T, 53);
    expect(g.length).toBe(53 * 7 - (6 - weekdayIndex(T))); // la dernière semaine s'arrête à aujourd'hui
    expect(g[0].row).toBe(0);
    expect(g[0].col).toBe(0);
    expect(weekdayIndex(g[0].date)).toBe(0);
    expect(g[g.length - 1].date).toBe(T);
    expect(g[g.length - 1].value).toBe(7);
    expect(g.filter((c) => c.has)).toHaveLength(1);
    expect(new Set(g.map((c) => c.date)).size).toBe(g.length);
  });
});

describe('badges et récap', () => {
  test('badges : progression plafonnée, rien ne se perd avec une pause', () => {
    const s = base();
    for (let i = 0; i < 5; i++) { const d = addDays(T, -i); s.checkins[d] = ck(s, d, { mood: 5 }); }
    const b = badges(s, 5);
    const get = (id: string) => b.find((x) => x.id === id)!;
    expect(get('first').earned).toBe(true);
    expect(get('s3').earned).toBe(true);
    expect(get('s7')).toMatchObject({ earned: false, have: 5, need: 7 });
    expect(get('t10')).toMatchObject({ earned: false, have: 5, need: 10 });
    expect(get('s100').have).toBeLessThanOrEqual(100);
    expect(new Set(b.map((x) => x.id)).size).toBe(b.length);
  });
  test('badge « de retour » : pause d\'au moins 7 jours puis reprise', () => {
    expect(longestPause(['2026-11-01', '2026-11-02', '2026-11-12'])).toBe(9);
    expect(longestPause(['2026-11-01'])).toBe(0);
    const s = base();
    s.checkins['2026-11-01'] = ck(s, '2026-11-01', { mood: 5 }); s.checkins['2026-11-12'] = ck(s, '2026-11-12', { mood: 5 });
    expect(badges(s, 1).find((x) => x.id === 'back')!.earned).toBe(true);
  });
  test('récap de la semaine : moyennes, comparaison, meilleur jour, étiquette la plus fréquente', () => {
    const s = base();
    for (let i = 0; i < 7; i++) { const d = addDays(T, -i); s.checkins[d] = ck(s, d, { mood: i === 3 ? 9 : 6 }, i < 4 ? ['Amis'] : ['Repos']); }
    for (let i = 7; i < 14; i++) { const d = addDays(T, -i); s.checkins[d] = ck(s, d, { mood: 4 }); }
    s.exlog = [{ date: addDays(T, -1), id: 'scan' }, { date: addDays(T, -20), id: 'scan' }];
    s.victories = [{ id: 'v', date: T, text: 'x' }];
    const r = weekRecap(s, T);
    expect(r.done).toBe(7);
    expect(r.avg).toBeCloseTo((6 * 6 + 9) / 7, 9);
    expect(r.prevAvg).toBe(4);
    expect(r.delta).toBeCloseTo(r.avg! - 4, 9);
    expect(r.best).toEqual({ date: addDays(T, -3), value: 9 });
    expect(r.topTag).toBe('Amis');
    expect(r.exercises).toBe(1);
    expect(r.victories).toBe(1);
    expect(r.days).toHaveLength(7);
  });
  test('signed : signe typographique, ±0 pour les écarts négligeables', () => {
    expect(signed(0.84)).toBe('+0,8');
    expect(signed(-1.26)).toBe('−1,3');
    expect(signed(0.01)).toBe('±0');
  });
});
