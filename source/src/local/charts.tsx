// Graphiques SVG sans dépendance. Règles : une seule teinte (celle de l'appli, via --brand), jamais de zéro inventé
// (un jour sans donnée reste un vide), marques fines, survol ET clavier, et pour chacun une vue « tableau ».
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { formatScore } from '../../supabase/functions/_shared/stats.ts';
import { type HeatCell, WEEKDAYS, WEEKDAYS_SHORT, type WeekdayStat } from './analytics';

const mix = (pct: number) => `color-mix(in srgb, var(--brand) ${pct}%, var(--surface))`;
/** Largeur réelle du conteneur : le SVG est dessiné à cette largeur (échelle 1), donc le texte reste lisible sur un téléphone. */
export function useWidth(min = 260, fallback = 720): [{ current: HTMLDivElement | null }, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { const c = Math.round(el.clientWidth); if (c > 0) setW(Math.max(min, c)); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w];
}
/** Coefficient de corrélation : deux décimales, virgule française (jamais d'arrondi à « 1,0 » pour 0,99). */
export const fmtR = (r: number) => Math.abs(r).toFixed(2).replace('.', ',');
export const fmtDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
export const fmtLong = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const f1 = (v: number | null | undefined) => (v === null || v === undefined ? '—' : formatScore(v));

/** Vue « tableau » : la même information, lisible au lecteur d'écran et sans dépendre de la couleur. */
export function TableView({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="tableview">
      <summary>Voir les valeurs</summary>
      <div className="scroll-x">
        <table>
          <caption className="sr-only">{caption}</caption>
          <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>))}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

// ---------------------------------------------------------------------------
// Export en image (PNG) : on résout les variables CSS, puis SVG -> canvas -> PNG. Rien ne quitte l'appareil.
// ---------------------------------------------------------------------------
export async function svgToPng(svg: SVGSVGElement, caption: string): Promise<Blob> {
  const cs = getComputedStyle(document.documentElement);
  const surface = cs.getPropertyValue('--surface').trim() || '#ffffff', ink = cs.getPropertyValue('--ink').trim() || '#1d2433', muted = cs.getPropertyValue('--muted').trim() || '#5b6475';
  const vb = svg.viewBox.baseVal;
  const w = vb && vb.width ? vb.width : svg.clientWidth || 720, h = vb && vb.height ? vb.height : svg.clientHeight || 240;
  const varRe = /var\((--[\w-]+)(?:,\s*([^)]+))?\)/g;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const pad = 16, head = 34;
  for (const [k, v] of [['x', pad], ['y', head], ['width', w], ['height', h]] as const) clone.setAttribute(k, String(v));
  clone.setAttribute('color', ink);
  for (const k of ['style', 'tabindex', 'role', 'aria-label']) clone.removeAttribute(k);
  // XMLSerializer (et non innerHTML) : produit du XML valide, sans entités HTML comme &nbsp; qui feraient échouer l'image.
  const inner = new XMLSerializer().serializeToString(clone).replace(varRe, (_m, n: string, fb?: string) => cs.getPropertyValue(n).trim() || fb || '#000000');
  const esc = (t: string) => t.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c] as string));
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 2 * pad}" height="${h + head + pad}" viewBox="0 0 ${w + 2 * pad} ${h + head + pad}" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif">`
    + `<rect width="100%" height="100%" fill="${surface}"/><text x="${pad}" y="23" font-size="15" font-weight="600" fill="${ink}">${esc(caption)}</text>`
    + `${inner}<text x="${w + pad}" y="${h + head + pad - 4}" font-size="9" text-anchor="end" fill="${muted}">Tock Tock</text></svg>`;
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, ko) => { img.onload = () => ok(); img.onerror = () => ko(new Error('image')); img.src = url; });
    const scale = 2, canvas = document.createElement('canvas');
    canvas.width = (w + 2 * pad) * scale; canvas.height = (h + head + pad) * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = surface; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error('png'))), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

export function ExportPng({ svgRef, name, caption }: { svgRef: { current: SVGSVGElement | null }; name: string; caption: string }) {
  const [err, setErr] = useState('');
  return (
    <>
      <button type="button" className="linklike" onClick={async () => {
        setErr('');
        try {
          if (!svgRef.current) return;
          const blob = await svgToPng(svgRef.current, caption);
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.png`; document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        } catch { setErr('L\'image n\'a pas pu être créée sur ce navigateur.'); }
      }}>Télécharger en image (PNG)</button>
      {err && <span role="alert" className="muted"> {err}</span>}
    </>
  );
}

// ---------------------------------------------------------------------------
// Courbe (jour par jour + moyenne mobile)
// ---------------------------------------------------------------------------
export function LineChart({ dates, values, smooth, label, svgRef, dotR = 2.5 }: { dates: string[]; values: (number | null)[]; smooth?: (number | null)[]; label: string; svgRef?: { current: SVGSVGElement | null }; dotR?: number }) {
  const [boxRef, W] = useWidth(280, 720);
  const H = W < 480 ? 200 : 240, m = { l: 30, r: 16, t: 14, b: 26 };
  const n = dates.length;
  const [sel, setSel] = useState<number | null>(null);
  const x = (i: number) => m.l + (n <= 1 ? 0 : (i * (W - m.l - m.r)) / (n - 1));
  const y = (v: number) => m.t + (1 - v / 10) * (H - m.t - m.b);
  const primary = smooth ?? values;
  const segs = useMemo(() => {
    const out: number[][] = []; let cur: number[] = [];
    primary.forEach((v, i) => { if (v === null) { if (cur.length) out.push(cur); cur = []; } else cur.push(i); });
    if (cur.length) out.push(cur);
    return out;
  }, [primary]);
  const lastIdx = (() => { for (let i = n - 1; i >= 0; i--) if (primary[i] !== null) return i; return -1; })();
  const known = values.filter((v) => v !== null).length;
  const ticks = n <= 1 ? [0] : (W < 480 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((t) => Math.round(t * (n - 1)));
  const at = (e: { clientX: number; currentTarget: SVGRectElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * (W - m.l - m.r);
    return Math.max(0, Math.min(n - 1, n <= 1 ? 0 : Math.round((px / (W - m.l - m.r)) * (n - 1))));
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'PageUp' ? -7 : e.key === 'PageDown' ? 7 : 0;
    if (step) { e.preventDefault(); setSel((s) => Math.max(0, Math.min(n - 1, (s ?? (lastIdx >= 0 ? lastIdx : n - 1)) + step))); }
    else if (e.key === 'Home') { e.preventDefault(); setSel(0); } else if (e.key === 'End') { e.preventDefault(); setSel(n - 1); } else if (e.key === 'Escape') setSel(null);
  };
  const s = sel !== null && sel < n ? sel : null;
  const info = s === null ? '' : `${fmtLong(dates[s])} : ${values[s] === null ? 'pas de donnée' : `${f1(values[s])}/10`}${smooth ? ` · moyenne mobile ${f1(smooth[s])}` : ''}`;
  return (
    <figure className="chart" style={{ margin: 0 }}>
      <div className="chart-box" ref={boxRef}>
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`${label}. ${known} jour${known > 1 ? 's' : ''} avec données sur ${n}. Flèches gauche et droite pour parcourir les jours.`} onKeyDown={onKey} onBlur={() => setSel(null)} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {[0, 5, 10].map((g) => (<g key={g}><line x1={m.l} x2={W - m.r} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeWidth="1" /><text x={m.l - 6} y={y(g) + 3} fontSize="10" textAnchor="end" fill="var(--muted)">{g}</text></g>))}
          {ticks.map((i) => <text key={i} x={x(i)} y={H - 8} fontSize="10" fill="var(--muted)" textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{fmtDay(dates[i])}</text>)}
          {smooth && n <= 120 && values.map((v, i) => (v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={dotR} fill="var(--brand)" opacity=".35" />))}
          {segs.map((sg, k) => {
            const pts = sg.map((i) => `${x(i)},${y(primary[i] as number)}`);
            return (
              <g key={k}>
                {sg.length > 1 && <path d={`M${x(sg[0])},${y(0)} L${pts.join(' L')} L${x(sg[sg.length - 1])},${y(0)} Z`} fill="var(--brand)" opacity=".1" />}
                {sg.length > 1 && <polyline points={pts.join(' ')} fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
                {sg.length === 1 && !smooth && <circle cx={x(sg[0])} cy={y(primary[sg[0]] as number)} r="4" fill="var(--brand)" stroke="var(--surface)" strokeWidth="2" />}
              </g>
            );
          })}
          {!smooth && values.map((v, i) => (v === null || segs.some((sg) => sg.length === 1 && sg[0] === i) ? null : <circle key={i} cx={x(i)} cy={y(v)} r="4" fill="var(--brand)" stroke="var(--surface)" strokeWidth="2" />))}
          {lastIdx >= 0 && <><circle cx={x(lastIdx)} cy={y(primary[lastIdx] as number)} r="5" fill="var(--brand)" stroke="var(--surface)" strokeWidth="2" /><text x={x(lastIdx) - 8} y={y(primary[lastIdx] as number) - 10} fontSize="12" fontWeight="600" textAnchor="end" fill="currentColor">{f1(primary[lastIdx])}</text></>}
          {s !== null && <><line x1={x(s)} x2={x(s)} y1={m.t} y2={H - m.b} stroke="var(--muted)" strokeWidth="1" />{primary[s] !== null && <circle cx={x(s)} cy={y(primary[s] as number)} r="5" fill="var(--brand)" stroke="var(--surface)" strokeWidth="2" />}</>}
          <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} fill="transparent" onPointerMove={(e) => setSel(at(e))} onPointerDown={(e) => setSel(at(e))} onPointerLeave={() => setSel(null)} />
        </svg>
        {s !== null && <div className="tip" style={{ left: `${Math.max(14, Math.min(86, (x(s) / W) * 100))}%` }} aria-hidden="true"><strong>{fmtLong(dates[s])}</strong><br />{values[s] === null ? 'Pas de donnée' : `Jour : ${f1(values[s])}/10`}{smooth && <><br />Moyenne mobile : {f1(smooth[s])}</>}</div>}
      </div>
      <p className="muted sr-only" aria-live="polite">{info}</p>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Carte de chaleur annuelle
// ---------------------------------------------------------------------------
export function YearHeat({ cells, svgRef }: { cells: HeatCell[]; svgRef?: { current: SVGSVGElement | null } }) {
  const step = 15, size = 12, ml = 22, mt = 18;
  const cols = cells.length ? cells[cells.length - 1].col + 1 : 0;
  const W = ml + cols * step + 2, H = mt + 7 * step + 2;
  const [sel, setSel] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { const el = scrollRef.current; if (el) el.scrollLeft = el.scrollWidth; }, [cols]); // on arrive sur les semaines les plus récentes
  const level = (v: number) => [22, 40, 58, 78, 100][Math.max(0, Math.min(4, Math.floor(v / 2)))];
  const months: { col: number; label: string }[] = [];
  cells.forEach((c, i) => { if (c.row === 0 && (i === 0 || new Date(`${c.date}T12:00:00`).getMonth() !== new Date(`${cells[i - 7]?.date ?? c.date}T12:00:00`).getMonth())) months.push({ col: c.col, label: new Date(`${c.date}T12:00:00`).toLocaleDateString('fr-FR', { month: 'short' }) }); });
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const d = e.key === 'ArrowLeft' ? -7 : e.key === 'ArrowRight' ? 7 : e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (d) { e.preventDefault(); setSel((s) => Math.max(0, Math.min(cells.length - 1, (s ?? cells.length - 1) + d))); } else if (e.key === 'Escape') setSel(null);
  };
  const c = sel !== null ? cells[sel] : null;
  const total = cells.filter((x) => x.has).length;
  return (
    <figure className="chart" style={{ margin: 0 }}>
      <div className="scroll-x" ref={scrollRef}>
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`Calendrier des ${cols} dernières semaines : ${total} jour${total > 1 ? 's' : ''} avec un bilan. Flèches pour parcourir les jours.`} onKeyDown={onKey} onBlur={() => setSel(null)} style={{ width: W, minWidth: W, height: H, display: 'block' }}>
          {months.map((mo) => <text key={mo.col + mo.label} x={ml + mo.col * step} y={11} fontSize="10" fill="var(--muted)">{mo.label}</text>)}
          {[0, 2, 4, 6].map((r) => <text key={r} x={0} y={mt + r * step + 10} fontSize="9" fill="var(--muted)">{WEEKDAYS_SHORT[r]}</text>)}
          {cells.map((cl, i) => {
            const px = ml + cl.col * step, py = mt + cl.row * step;
            const filled = cl.has && cl.value !== null;
            return <rect key={cl.date} x={px} y={py} width={size} height={size} rx="2" fill={filled ? mix(level(cl.value as number)) : 'none'} stroke={filled ? 'none' : cl.has ? 'var(--muted)' : 'var(--line)'} strokeWidth="1" onMouseEnter={() => setSel(i)} onMouseLeave={() => setSel(null)} onClick={() => setSel(i)} />;
          })}
          {c && <rect x={ml + c.col * step - 1.5} y={mt + c.row * step - 1.5} width={size + 3} height={size + 3} rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" />}
        </svg>
      </div>
      <p className="muted" aria-live="polite" style={{ minHeight: '1.4em', margin: '.35rem 0' }}>{c ? `${fmtLong(c.date)} : ${!c.has ? 'pas de bilan' : c.value === null ? 'bilan sans réponse numérique' : `${f1(c.value)}/10`}` : 'Survole ou sélectionne un jour pour voir sa moyenne.'}</p>
      <div className="legend" aria-hidden="true">
        <span className="muted">Plus bas</span>{[22, 40, 58, 78, 100].map((p) => <i key={p} className="sw" style={{ background: mix(p) }} />)}<span className="muted">plus haut</span>
        <i className="sw hollow" /><span className="muted">pas de bilan</span>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Colonnes : moyenne par jour de la semaine
// ---------------------------------------------------------------------------
export function WeekdayBars({ stats, svgRef }: { stats: WeekdayStat[]; svgRef?: { current: SVGSVGElement | null } }) {
  const [boxRef, W] = useWidth(260, 420);
  const H = 210, m = { l: 28, r: 8, t: 22, b: 44 };
  const slot = (W - m.l - m.r) / 7, bw = Math.min(24, slot * 0.5);
  const y = (v: number) => m.t + (1 - v / 10) * (H - m.t - m.b);
  const vals = stats.map((s) => s.avg).filter((v): v is number => v !== null);
  const hi = vals.length ? Math.max(...vals) : null;
  const [sel, setSel] = useState<number | null>(null);
  const s = sel !== null ? stats[sel] : null;
  return (
    <figure className="chart" style={{ margin: 0 }}>
      <div ref={boxRef}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Moyenne générale par jour de la semaine. ${vals.length} jour${vals.length > 1 ? 's' : ''} de la semaine avec données.`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {[0, 5, 10].map((g) => (<g key={g}><line x1={m.l} x2={W - m.r} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeWidth="1" /><text x={m.l - 6} y={y(g) + 3} fontSize="10" textAnchor="end" fill="var(--muted)">{g}</text></g>))}
        {stats.map((st, i) => {
          const cx = m.l + slot * i + slot / 2;
          return (
            <g key={i} tabIndex={0} role="img" aria-label={`${WEEKDAYS[i]} : ${st.avg === null ? 'pas de donnée' : `${f1(st.avg)} sur 10, ${st.n} jour${st.n > 1 ? 's' : ''}`}`} onMouseEnter={() => setSel(i)} onMouseLeave={() => setSel(null)} onFocus={() => setSel(i)} onBlur={() => setSel(null)} style={{ outline: 'none' }}>
              <rect x={cx - slot / 2} y={m.t - 8} width={slot} height={H - m.t - m.b + 8} fill="transparent" />
              {st.avg !== null && (<>
                <path d={`M${cx - bw / 2},${y(0)} V${y(st.avg) + 4} Q${cx - bw / 2},${y(st.avg)} ${cx - bw / 2 + 4},${y(st.avg)} H${cx + bw / 2 - 4} Q${cx + bw / 2},${y(st.avg)} ${cx + bw / 2},${y(st.avg) + 4} V${y(0)} Z`} fill={tie(st.avg, hi) ? 'var(--brand)' : mix(55)} />
                <text x={cx} y={y(st.avg) - 6} fontSize="11" textAnchor="middle" fill="currentColor" fontWeight={tie(st.avg, hi) ? 600 : 400}>{f1(st.avg)}</text>
              </>)}
              <text x={cx} y={H - 24} fontSize="11" textAnchor="middle" fill="currentColor">{WEEKDAYS[i].slice(0, 3)}.</text>
              <text x={cx} y={H - 10} fontSize="9" textAnchor="middle" fill="var(--muted)">{st.n} j.</text>
            </g>
          );
        })}
      </svg>
      </div>
      <p className="muted" aria-live="polite" style={{ minHeight: '1.4em', margin: '.25rem 0' }}>{s && sel !== null ? `${WEEKDAYS[sel][0].toUpperCase()}${WEEKDAYS[sel].slice(1)} : ${s.avg === null ? 'pas de donnée' : `${f1(s.avg)}/10 sur ${s.n} jour${s.n > 1 ? 's' : ''}`}` : 'La colonne la plus foncée est le jour le plus haut.'}</p>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Haltères : deux valeurs par ligne (avant / après, avec / sans)
// ---------------------------------------------------------------------------
export interface DumbRow { label: string; a: number | null; b: number | null; note: string }
export function Dumbbell({ rows, aLabel, bLabel, caption }: { rows: DumbRow[]; aLabel: string; bLabel: string; caption: string }) {
  const [boxRef, W] = useWidth(260, 720);
  const narrow = W < 520, rowH = narrow ? 62 : 46, top = 6, H = top + rows.length * rowH + 22;
  const x = (v: number) => 8 + (v / 10) * (W - 16);
  const usable = rows.filter((r) => r.a !== null || r.b !== null);
  const cut = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);
  return (
    <figure className="chart" style={{ margin: 0 }}>
      <div className="legend" aria-hidden="true"><i className="sw swd" style={{ background: mix(40), marginLeft: 0 }} /><span className="muted">{aLabel}</span><i className="sw swd" style={{ background: 'var(--brand)' }} /><span className="muted">{bLabel}</span></div>
      <div ref={boxRef}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${caption}. ${usable.length} ligne${usable.length > 1 ? 's' : ''}.`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {[0, 5, 10].map((g) => (<g key={g}><line x1={x(g)} x2={x(g)} y1={top} y2={H - 20} stroke="var(--line)" strokeWidth="1" /><text x={x(g)} y={H - 6} fontSize="10" textAnchor={g === 0 ? 'start' : g === 10 ? 'end' : 'middle'} fill="var(--muted)">{g}</text></g>))}
          {rows.map((r, i) => {
            const y0 = top + i * rowH, cy = y0 + rowH - 14;
            return (
              <g key={r.label}>
                <text x={8} y={y0 + 14} fontSize="12" fill="currentColor">{cut(r.label, narrow ? Math.floor((W - 16) / 6.6) : Math.floor((W - 200) / 6.6))}</text>
                <text x={narrow ? 8 : W - 8} y={narrow ? y0 + 30 : y0 + 14} fontSize="11" textAnchor={narrow ? 'start' : 'end'} fill="var(--muted)">{r.note}</text>
                {r.a !== null && r.b !== null && <line x1={x(r.a)} x2={x(r.b)} y1={cy} y2={cy} stroke={mix(35)} strokeWidth="3" strokeLinecap="round" />}
                {r.a !== null && <circle cx={x(r.a)} cy={cy} r="5" fill={mix(40)} stroke="var(--surface)" strokeWidth="2" />}
                {r.b !== null && <circle cx={x(r.b)} cy={cy} r="5" fill="var(--brand)" stroke="var(--surface)" strokeWidth="2" />}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Les 7 derniers jours en colonnes (un jour sans bilan reste vide : « — », jamais une colonne à zéro)
// ---------------------------------------------------------------------------
export function DayBars({ days, label }: { days: { date: string; value: number | null }[]; label: string }) {
  const [boxRef, W] = useWidth(240, 420);
  const H = 130, m = { l: 4, r: 4, t: 18, b: 22 };
  const slot = (W - m.l - m.r) / Math.max(1, days.length), bw = Math.min(24, slot * 0.5);
  const y = (v: number) => m.t + (1 - v / 10) * (H - m.t - m.b);
  const hi = days.some((d) => d.value !== null) ? Math.max(...days.map((d) => d.value ?? -1)) : null;
  return (
    <div ref={boxRef} className="spark-week">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ width: '100%', height: 'auto', display: 'block' }}>
        <line x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} stroke="var(--line)" strokeWidth="1" />
        {days.map((d, i) => {
          const cx = m.l + slot * i + slot / 2;
          return (
            <g key={d.date}>
              {d.value !== null
                ? (<>
                  <path d={`M${cx - bw / 2},${y(0)} V${y(d.value) + 4} Q${cx - bw / 2},${y(d.value)} ${cx - bw / 2 + 4},${y(d.value)} H${cx + bw / 2 - 4} Q${cx + bw / 2},${y(d.value)} ${cx + bw / 2},${y(d.value) + 4} V${y(0)} Z`} fill={tie(d.value, hi) ? 'var(--brand)' : mix(55)} />
                  <text x={cx} y={y(d.value) - 5} fontSize="11" textAnchor="middle" fill="currentColor">{f1(d.value)}</text>
                </>)
                : <text x={cx} y={y(0) - 5} fontSize="11" textAnchor="middle" fill="var(--muted)">—</text>}
              <text x={cx} y={H - 6} fontSize="11" textAnchor="middle" fill="var(--muted)">{WEEKDAYS[weekdayIdx(d.date)].slice(0, 3)}.</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
/** Égalité à l'affichage (1 décimale) : deux jours qui montrent « 8,4 » sont tous deux mis en valeur. */
const tie = (v: number, hi: number | null) => hi !== null && Math.round(v * 10) === Math.round(hi * 10);
const weekdayIdx = (d: string) => (new Date(`${d}T12:00:00`).getDay() + 6) % 7;

// ---------------------------------------------------------------------------
// Petit graphique : une ligne sur l'échelle 0 à 10 (petits multiples d'indicateurs)
// ---------------------------------------------------------------------------
export function Spark({ values, label }: { values: (number | null)[]; label: string }) {
  const W = 150, H = 38, n = values.length;
  const x = (i: number) => 3 + (n <= 1 ? 0 : (i * (W - 10)) / (n - 1)), y = (v: number) => 4 + (1 - v / 10) * (H - 8);
  const segs: number[][] = []; let cur: number[] = [];
  values.forEach((v, i) => { if (v === null) { if (cur.length) segs.push(cur); cur = []; } else cur.push(i); });
  if (cur.length) segs.push(cur);
  const last = (() => { for (let i = n - 1; i >= 0; i--) if (values[i] !== null) return i; return -1; })();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <line x1="3" x2={W - 7} y1={y(5)} y2={y(5)} stroke="var(--line)" strokeWidth="1" />
      {segs.map((sg, k) => (sg.length > 1 ? <polyline key={k} points={sg.map((i) => `${x(i)},${y(values[i] as number)}`).join(' ')} fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /> : <circle key={k} cx={x(sg[0])} cy={y(values[sg[0]] as number)} r="2.5" fill="var(--brand)" />))}
      {last >= 0 && <circle cx={x(last)} cy={y(values[last] as number)} r="4" fill="var(--brand)" stroke="var(--surface)" strokeWidth="2" />}
    </svg>
  );
}

/** Mètre fin : une valeur de 0 à max, piste d'un ton plus clair de la même teinte. */
export function Meter({ value, max, children }: { value: number; max: number; children?: ReactNode }) {
  return (
    <div className="meter" role="img" aria-label={`${value} sur ${max}`}>
      <div className="meter-track"><div className="meter-fill" style={{ width: `${Math.max(0, Math.min(1, value / (max || 1))) * 100}%` }} /></div>
      {children}
    </div>
  );
}

/** Garde un bouton ou un graphique accessible au clavier même sans souris. */
export function useSvgRef() { return useRef<SVGSVGElement | null>(null); }
