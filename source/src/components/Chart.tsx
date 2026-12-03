import { useEffect, useRef, useState } from 'react';
import type { DayPoint } from '../../supabase/functions/_shared/stats.ts';

/** Largeur réelle du cadre : le dessin est fait à la taille de l'écran, donc les textes restent lisibles sur téléphone (plus de dessin réduit après coup). */
function useBoxWidth(min = 300, max = 760) {
  const ref = useRef<HTMLElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const f = () => setW(Math.max(min, Math.min(max, Math.round(el.clientWidth || 640))));
    f();
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }
    const ro = new ResizeObserver(f);
    ro.observe(el);
    return () => ro.disconnect();
  }, [min, max]);
  return [ref, w] as const;
}

interface Props {
  points: { label: string; value: number | null }[];
  height?: number;
  title: string;
}

/** Courbe SVG : les valeurs absentes (null) créent des TROUS dans la courbe, jamais des zéros. */
export function LineChart({ points, height = 180, title }: Props) {
  const [boxRef, W] = useBoxWidth();
  const H = height, L = 30, R = 8, T = 10, B = 22;
  const n = Math.max(points.length, 1);
  const x = (i: number) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (1 - v / 10) * (H - T - B);
  const segments: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [];
  points.forEach((p, i) => {
    if (p.value === null) {
      if (cur.length) segments.push(cur);
      cur = [];
    } else cur.push({ x: x(i), y: y(p.value) });
  });
  if (cur.length) segments.push(cur);
  const hasData = points.some((p) => p.value !== null);
  const summary = hasData
    ? `${points.filter((p) => p.value !== null).length} jour(s) avec données sur ${points.length}.`
    : 'Aucune donnée sur cette période.';
  const step = Math.ceil(points.length / (W < 480 ? 4 : 6));
  return (
    <figure className="chart" ref={boxRef}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`}>
        {[0, 5, 10].map((g) => (
          <g key={g}>
            <line x1={L} x2={W - R} y1={y(g)} y2={y(g)} className="grid" />
            <text x={L - 6} y={y(g) + 4} textAnchor="end" className="axis">{g}</text>
          </g>
        ))}
        {segments.map((s, i) =>
          s.length === 1 ? (
            <circle key={i} cx={s[0].x} cy={s[0].y} r={3.5} className="dot" />
          ) : (
            <polyline key={i} points={s.map((p) => `${p.x},${p.y}`).join(' ')} className="line" fill="none" />
          ),
        )}
        {points.map((p, i) => (p.value !== null ? <circle key={i} cx={x(i)} cy={y(p.value)} r={2.5} className="dot" /> : null))}
        {points.map((p, i) => (i % step === 0 ? <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="axis">{p.label}</text> : null))}
      </svg>
      <figcaption className="muted">{summary} Les jours sans bilan sont des vides, pas des zéros.</figcaption>
    </figure>
  );
}

/** « 2026-11-04 » -> « 04/11 » : jour puis mois, comme on l'écrit en français. */
export const dayMonth = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export const seriesToPoints = (series: DayPoint[], pick: (p: DayPoint) => number | null) =>
  series.map((p) => ({ label: dayMonth(p.date), value: pick(p) }));
