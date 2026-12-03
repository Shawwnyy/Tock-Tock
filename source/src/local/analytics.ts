// Calculs des statistiques avancées et des observations : fonctions pures, sans réseau, testées.
// Règles : jamais de zéro inventé (un jour sans réponse reste « null »), toujours le nombre de jours derrière une moyenne,
// et des formulations d'observation (« va souvent avec »), jamais de cause ni de diagnostic.
import { addDays, answerToTen, computeCheckinStats, formatScore, fromEpochDay, toEpochDay } from '../../supabase/functions/_shared/stats.ts';
import type { LocalCheckin, Store } from './store';

export interface DayRow {
  date: string;
  has: boolean;
  general: number | null;
  /** Moyenne par catégorie, clé = nom de la catégorie. */
  cats: Record<string, number | null>;
  /** Valeur sur 10 par indicateur, clé = identifiant de l'indicateur. */
  ind: Record<string, number | null>;
  tags: string[];
  pain: number | null;
  zone: string | null;
}

export const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;
export const WEEKDAYS_SHORT = ['L', 'M', 'M', 'J', 'V', 'S', 'D'] as const;

/** 0 = lundi … 6 = dimanche (le 1er janvier 1970 était un jeudi). */
export function weekdayIndex(date: string): number {
  return (((toEpochDay(date) + 3) % 7) + 7) % 7;
}

export function mean(xs: (number | null | undefined)[]): number | null {
  const v = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function countKnown(xs: (number | null | undefined)[]): number {
  return xs.filter((x) => typeof x === 'number' && Number.isFinite(x)).length;
}

export function buildRows(checkins: Record<string, LocalCheckin>, from: string, to: string): DayRow[] {
  const out: DayRow[] = [];
  for (let e = toEpochDay(from); e <= toEpochDay(to); e++) {
    const date = fromEpochDay(e);
    const c = checkins[date];
    if (!c) { out.push({ date, has: false, general: null, cats: {}, ind: {}, tags: [], pain: null, zone: null }); continue; }
    const st = computeCheckinStats(c.answers);
    const cats: Record<string, number | null> = {};
    for (const k of st.categories) cats[k.name] = k.average;
    const ind: Record<string, number | null> = {};
    for (const a of c.answers) {
      const id = a.snapshot.indicator_id;
      if (id) ind[id] = answerToTen(a);
    }
    out.push({ date, has: true, general: st.general, cats, ind, tags: c.tags ?? [], pain: typeof c.pain_score === 'number' ? c.pain_score : null, zone: c.pain_zone ?? null });
  }
  return out;
}

/** Moyenne mobile sur `window` jours (le jour et les précédents) ; null s'il y a moins de `minCount` valeurs : on ne lisse pas du vide. */
export function movingAverage(values: (number | null)[], window = 7, minCount = 3): (number | null)[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1);
    return countKnown(slice) >= minCount ? mean(slice) : null;
  });
}

export interface Corr { r: number; n: number }
/** Corrélation de Pearson sur les jours où les DEUX valeurs existent ; null si trop peu de jours ou valeurs constantes. */
export function pearson(xs: (number | null)[], ys: (number | null)[], minN = 10): Corr | null {
  const a: number[] = [], b: number[] = [];
  const len = Math.min(xs.length, ys.length);
  for (let i = 0; i < len; i++) { const x = xs[i], y = ys[i]; if (typeof x === 'number' && typeof y === 'number') { a.push(x); b.push(y); } }
  const n = a.length;
  if (n < minN) return null;
  const ma = a.reduce((p, q) => p + q, 0) / n, mb = b.reduce((p, q) => p + q, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const da = a[i] - ma, db = b[i] - mb; sab += da * db; saa += da * da; sbb += db * db; }
  if (saa < 1e-9 || sbb < 1e-9) return null;
  return { r: sab / Math.sqrt(saa * sbb), n };
}

export interface WeekdayStat { avg: number | null; n: number }
export function weekdayStats(rows: DayRow[]): WeekdayStat[] {
  const buckets: number[][] = Array.from({ length: 7 }, () => []);
  for (const r of rows) if (r.general !== null) buckets[weekdayIndex(r.date)].push(r.general);
  return buckets.map((b) => ({ avg: mean(b), n: b.length }));
}

export const BANDS = [{ label: '0 à 2', lo: 0, hi: 2 }, { label: '2 à 4', lo: 2, hi: 4 }, { label: '4 à 6', lo: 4, hi: 6 }, { label: '6 à 8', lo: 6, hi: 8 }, { label: '8 à 10', lo: 8, hi: 10.0001 }] as const;
/** Combien de jours dans chaque tranche de moyenne (0 à 2, 2 à 4…). Une moyenne de 2,0 pile compte dans « 2 à 4 ». */
export function distribution(rows: DayRow[]): { label: string; n: number }[] {
  return BANDS.map((b) => ({ label: b.label, n: rows.filter((r) => r.general !== null && r.general >= b.lo && r.general < b.hi).length }));
}

export interface TagEffect { tag: string; withAvg: number; withoutAvg: number; nWith: number; nWithout: number; delta: number }
/** Moyenne générale les jours AVEC une étiquette et les jours SANS, seulement si chaque côté a au moins `minEach` jours. */
export function tagEffects(rows: DayRow[], minEach = 3): TagEffect[] {
  const known = rows.filter((r) => r.has && r.general !== null);
  const tags = [...new Set(known.flatMap((r) => r.tags))];
  const out: TagEffect[] = [];
  for (const tag of tags) {
    const w = known.filter((r) => r.tags.includes(tag)).map((r) => r.general as number);
    const wo = known.filter((r) => !r.tags.includes(tag)).map((r) => r.general as number);
    if (w.length < minEach || wo.length < minEach) continue;
    const a = mean(w) as number, b = mean(wo) as number;
    out.push({ tag, withAvg: a, withoutAvg: b, nWith: w.length, nWithout: wo.length, delta: a - b });
  }
  return out.sort((x, y) => y.delta - x.delta);
}

export interface Link { a: string; b: string; r: number; n: number }
/** Paires d'indicateurs qui évoluent ensemble (|r| élevé), classées. À lire comme « va souvent avec », jamais comme une cause. */
export function indicatorLinks(rows: DayRow[], inds: { id: string; name: string }[], minN = 12): Link[] {
  const series = inds.map((i) => ({ i, v: rows.map((r) => r.ind[i.id] ?? null) }));
  const out: Link[] = [];
  for (let x = 0; x < series.length; x++) for (let y = x + 1; y < series.length; y++) {
    const c = pearson(series[x].v, series[y].v, minN);
    if (c) out.push({ a: series[x].i.name, b: series[y].i.name, r: c.r, n: c.n });
  }
  return out.sort((p, q) => Math.abs(q.r) - Math.abs(p.r));
}

/** Compare les `days` derniers jours aux `days` précédents (moyennes des jours avec données). */
export function trendDelta(rows: DayRow[], days = 14): { recent: number; previous: number; nRecent: number; nPrev: number; delta: number } | null {
  const last = rows.slice(-days).map((r) => r.general), prev = rows.slice(-2 * days, -days).map((r) => r.general);
  const a = mean(last), b = mean(prev);
  if (a === null || b === null) return null;
  return { recent: a, previous: b, nRecent: countKnown(last), nPrev: countKnown(prev), delta: a - b };
}

/** Début de semaine (lundi) d'une date. */
export function mondayOf(date: string): string { return addDays(date, -weekdayIndex(date)); }

export interface HeatCell { date: string; col: number; row: number; value: number | null; has: boolean }
/** Grille façon calendrier annuel : 53 colonnes (semaines) × 7 lignes (lundi → dimanche), jusqu'à aujourd'hui. */
export function heatGrid(checkins: Record<string, LocalCheckin>, today: string, weeks = 53): HeatCell[] {
  const start = addDays(mondayOf(today), -(weeks - 1) * 7);
  const rows = buildRows(checkins, start, today);
  return rows.map((r, i) => ({ date: r.date, col: Math.floor(i / 7), row: i % 7, value: r.general, has: r.has }));
}

export function signed(d: number, digits = 1): string {
  const t = formatScore(Math.abs(d), digits);
  return d > 0.049 ? `+${t}` : d < -0.049 ? `−${t}` : '±0';
}

export interface Insight { id: string; icon: string; text: string; detail: string }

/** Observations automatiques, prudentes : chacune dit sur combien de jours elle repose, aucune ne conclut. */
export function insights(s: Store, today: string): Insight[] {
  const from = addDays(today, -89);
  const rows = buildRows(s.checkins, from, today);
  const out: Insight[] = [];
  const n = (k: number, w: string) => `${k} ${w}${k > 1 && !w.endsWith('s') ? 's' : ''}`; // « fois » est invariable

  const t = trendDelta(rows, 14);
  if (t && t.nRecent >= 6 && t.nPrev >= 6 && Math.abs(t.delta) >= 0.4) {
    out.push({ id: 'trend', icon: t.delta > 0 ? '📈' : '📉', text: `Sur les 14 derniers jours, ta moyenne générale est ${t.delta > 0 ? 'plus haute' : 'plus basse'} que sur les 14 précédents (${signed(t.delta)}).`, detail: `${formatScore(t.recent)} sur ${n(t.nRecent, 'jour')} contre ${formatScore(t.previous)} sur ${n(t.nPrev, 'jour')}.` });
  }

  const wd = weekdayStats(rows).map((w, i) => ({ ...w, i })).filter((w) => w.avg !== null && w.n >= 3);
  if (wd.length >= 4) {
    const hi = wd.reduce((p, q) => ((q.avg as number) > (p.avg as number) ? q : p)), lo = wd.reduce((p, q) => ((q.avg as number) < (p.avg as number) ? q : p));
    if ((hi.avg as number) - (lo.avg as number) >= 0.7) {
      out.push({ id: 'weekday', icon: '🗓️', text: `Ta moyenne est en général plus haute le ${WEEKDAYS[hi.i]} (${formatScore(hi.avg)}) et plus basse le ${WEEKDAYS[lo.i]} (${formatScore(lo.avg)}).`, detail: `Sur ${n(hi.n, 'bilan')} le ${WEEKDAYS[hi.i]} et ${n(lo.n, 'bilan')} le ${WEEKDAYS[lo.i]}, sur 90 jours.` });
    }
  }

  const tags = tagEffects(rows, 3);
  const up = tags.find((x) => x.delta >= 0.6), down = [...tags].reverse().find((x) => x.delta <= -0.6);
  if (up) out.push({ id: 'tag-up', icon: '🌿', text: `Les jours avec « ${up.tag} », ta moyenne est plus haute (${signed(up.delta)}).`, detail: `${formatScore(up.withAvg)} sur ${n(up.nWith, 'jour')} avec, ${formatScore(up.withoutAvg)} sur ${n(up.nWithout, 'jour')} sans.` });
  if (down) out.push({ id: 'tag-down', icon: '🌧️', text: `Les jours avec « ${down.tag} », ta moyenne est plus basse (${signed(down.delta)}).`, detail: `${formatScore(down.withAvg)} sur ${n(down.nWith, 'jour')} avec, ${formatScore(down.withoutAvg)} sur ${n(down.nWithout, 'jour')} sans.` });

  const inds = s.indicators.filter((i) => i.active && i.include_in_average && i.response_type === 'scale').map((i) => ({ id: i.id, name: i.name }));
  const link = indicatorLinks(rows, inds, 12).find((l) => Math.abs(l.r) >= 0.6);
  if (link) {
    out.push({ id: 'link', icon: '🔗', text: link.r > 0 ? `« ${link.a} » et « ${link.b} » évoluent souvent ensemble dans tes bilans.` : `Quand « ${link.a} » monte, « ${link.b} » a tendance à baisser dans tes bilans.`, detail: `Corrélation de ${formatScore(link.r, 2)} sur ${n(link.n, 'jour')}. Une corrélation décrit ce qui va ensemble, pas ce qui cause quoi.` });
  }

  const done = rows.slice(-30).filter((r) => r.has).length;
  if (done >= 1) out.push({ id: 'regularity', icon: '✅', text: `Tu as fait ${n(done, 'bilan')} sur les 30 derniers jours.`, detail: 'Chaque bilan compte ; une pause n\'efface rien de ce qui a été fait.' });

  const pains = rows.filter((r) => r.pain !== null);
  if (pains.length >= 5) {
    const zones = new Map<string, number>();
    for (const r of pains) if (r.zone) zones.set(r.zone, (zones.get(r.zone) ?? 0) + 1);
    const top = [...zones.entries()].sort((a, b) => b[1] - a[1])[0];
    out.push({ id: 'pain', icon: '🩹', text: `Douleur notée ${n(pains.length, 'fois')} sur 90 jours, en moyenne ${formatScore(mean(pains.map((r) => r.pain)))}/10${top ? ` ; zone la plus citée : ${top[0]} (${top[1]})` : ''}.`, detail: 'Ces chiffres peuvent aider à en parler à un professionnel de santé ; ils ne remplacent pas son avis.' });
  }
  return out;
}

export interface Badge { id: string; icon: string; name: string; desc: string; earned: boolean; have: number; need: number }

export function longestPause(dates: string[]): number {
  const sorted = [...dates].sort();
  let best = 0;
  for (let i = 1; i < sorted.length; i++) best = Math.max(best, toEpochDay(sorted[i]) - toEpochDay(sorted[i - 1]) - 1);
  return best;
}

/** Repères de régularité : jamais de classement ni de pression, et une pause n'en retire aucun. */
export function badges(s: Store, bestStreak: number): Badge[] {
  const total = Object.keys(s.checkins).length;
  const b = (id: string, icon: string, name: string, desc: string, have: number, need: number): Badge => ({ id, icon, name, desc, have: Math.min(have, need), need, earned: have >= need });
  const full = Object.values(s.checkins).some((c) => {
    const active = s.indicators.filter((i) => i.active && i.response_type === 'scale').length;
    return active > 0 && c.answers.filter((a) => a.value_num !== null && a.value_num !== undefined).length >= active;
  });
  const doneGoals = s.goals.filter((g) => g.status === 'done').length;
  const stepsDone = s.goals.reduce((n, g) => n + g.steps.filter((x) => x.done).length, 0);
  return [
    b('first', '🌱', 'Premier bilan', 'Tu as noté ta première journée.', total, 1),
    b('s3', '🔥', '3 jours de suite', 'Trois bilans à la suite.', bestStreak, 3),
    b('s7', '🔥', 'Une semaine de suite', 'Sept jours d\'affilée.', bestStreak, 7),
    b('s14', '🔥', 'Deux semaines de suite', 'Quatorze jours d\'affilée.', bestStreak, 14),
    b('s30', '🏅', 'Un mois de suite', 'Trente jours d\'affilée.', bestStreak, 30),
    b('s100', '🏆', '100 jours de suite', 'Cent jours d\'affilée.', bestStreak, 100),
    b('t10', '📒', '10 bilans', 'Dix journées notées, pas forcément de suite.', total, 10),
    b('t50', '📚', '50 bilans', 'Cinquante journées notées.', total, 50),
    b('t100', '🗃️', '100 bilans', 'Cent journées notées.', total, 100),
    b('t365', '🌳', '365 bilans', 'Une année de journées notées.', total, 365),
    b('full', '🎯', 'Bilan complet', 'Toutes les questions répondues un même jour.', full ? 1 : 0, 1),
    b('ex1', '🧘', 'Premier exercice', 'Un exercice de bien-être terminé.', s.exlog.length, 1),
    b('ex10', '🧘', '10 exercices', 'Dix exercices terminés.', s.exlog.length, 10),
    b('goal', '⭐', 'Objectif atteint', 'Un objectif mené jusqu\'au bout.', doneGoals, 1),
    b('steps10', '🪜', '10 petites étapes', 'Dix étapes d\'objectifs cochées.', stepsDone, 10),
    b('vic', '🎉', 'Petite victoire', 'Une petite victoire notée.', s.victories.length, 1),
    b('vic10', '🎉', '10 petites victoires', 'Dix petites victoires notées.', s.victories.length, 10),
    b('read', '📖', 'Curieux·se', 'Trois articles de la bibliothèque lus.', s.read.length, 3),
    b('back', '🔁', 'De retour', 'Tu es revenu·e après une pause d\'au moins une semaine : une pause n\'efface rien.', longestPause(Object.keys(s.checkins)), 7),
  ];
}

export interface Recap {
  from: string; to: string; done: number; avg: number | null; prevAvg: number | null; delta: number | null;
  best: { date: string; value: number } | null; topTag: string | null; exercises: number; victories: number; steps: number;
  days: { date: string; value: number | null }[];
}

/** Récap des 7 derniers jours comparés aux 7 précédents. */
export function weekRecap(s: Store, today: string): Recap {
  const from = addDays(today, -6);
  const rows = buildRows(s.checkins, addDays(today, -13), today);
  const cur = rows.slice(-7), prev = rows.slice(0, 7);
  const avg = mean(cur.map((r) => r.general)), prevAvg = mean(prev.map((r) => r.general));
  const known = cur.filter((r) => r.general !== null);
  const best = known.length ? known.reduce((p, q) => ((q.general as number) > (p.general as number) ? q : p)) : null;
  const tagCount = new Map<string, number>();
  for (const r of cur) for (const t of r.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const top = [...tagCount.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    from, to: today, done: cur.filter((r) => r.has).length, avg, prevAvg, delta: avg !== null && prevAvg !== null ? avg - prevAvg : null,
    best: best ? { date: best.date, value: best.general as number } : null, topTag: top ? top[0] : null,
    exercises: s.exlog.filter((e) => e.date >= from && e.date <= today).length,
    victories: s.victories.filter((v) => v.date >= from && v.date <= today).length,
    steps: s.goals.reduce((n, g) => n + g.steps.filter((x) => x.done && x.done_at && x.done_at.slice(0, 10) >= from && x.done_at.slice(0, 10) <= today).length, 0),
    days: cur.map((r) => ({ date: r.date, value: r.general })),
  };
}
