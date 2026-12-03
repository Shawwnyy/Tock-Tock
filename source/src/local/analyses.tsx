// « Mon espace » : analyses (graphiques, observations, récap de la semaine) et badges de régularité.
// Tout est calculé sur l'appareil à partir des bilans : rien n'est envoyé, rien n'est enregistré en plus.
import { useMemo, useState } from 'react';
import { addDays, formatScore } from '../../supabase/functions/_shared/stats.ts';
import { Alert, Card } from '../components/ui';
import { Link } from '../lib/router';
import { badges, buildRows, distribution, heatGrid, indicatorLinks, insights, mean, movingAverage, signed, tagEffects, weekdayStats, weekRecap, type Recap, WEEKDAYS } from './analytics';
import { DayBars, Dumbbell, ExportPng, fmtDay, fmtR, LineChart, Meter, Spark, TableView, useSvgRef, WeekdayBars, YearHeat } from './charts';
import { downloadBlob, getState, streaks, today, useStore } from './store';

const f1 = (v: number | null | undefined) => (v === null || v === undefined ? '—' : formatScore(v));

// ---------------------------------------------------------------------------
// Image du récap de la semaine (canvas, sur l'appareil)
// ---------------------------------------------------------------------------
export async function recapImage(r: Recap, name: string): Promise<Blob> {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  const surface = v('--surface', '#ffffff'), ink = v('--ink', '#1d2433'), muted = v('--muted', '#5b6475'), brand = v('--brand', '#2c5282'), line = v('--line', '#dde1ea');
  const W = 1080, H = 640, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (!g) throw new Error('canvas');
  g.fillStyle = surface; g.fillRect(0, 0, W, H);
  const font = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  g.fillStyle = brand; g.font = `700 30px ${font}`; g.fillText('Tock Tock', 48, 70);
  g.fillStyle = ink; g.font = `600 40px ${font}`; g.fillText(`Ma semaine${name ? ` · ${name}` : ''}`, 48, 130);
  g.fillStyle = muted; g.font = `22px ${font}`; g.fillText(`du ${fmtDay(r.from)} au ${fmtDay(r.to)}`, 48, 166);
  const tiles: [string, string][] = [[`${r.done}/7`, 'bilans faits'], [f1(r.avg), 'moyenne sur 10'], [r.delta === null ? '—' : signed(r.delta), 'vs semaine d\'avant'], [String(r.exercises), `exercice${r.exercises > 1 ? 's' : ''}`]];
  tiles.forEach(([big, small], i) => {
    const x = 48 + i * 250;
    g.fillStyle = brand; g.font = `700 54px ${font}`; g.fillText(big, x, 250);
    g.fillStyle = muted; g.font = `20px ${font}`; g.fillText(small, x, 282);
  });
  // 7 colonnes : un jour sans donnée reste vide (jamais un zéro)
  const x0 = 48, base = 580, maxH = 220, bw = 70, gap = 70;
  g.strokeStyle = line; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 - 8, base); g.lineTo(W - 48, base); g.stroke();
  r.days.forEach((d, i) => {
    const x = x0 + i * (bw + gap);
    if (d.value !== null) { const h = (d.value / 10) * maxH; g.fillStyle = brand; g.beginPath(); g.roundRect(x, base - h, bw, h, [8, 8, 0, 0]); g.fill(); g.fillStyle = ink; g.font = `600 20px ${font}`; g.textAlign = 'center'; g.fillText(f1(d.value), x + bw / 2, base - h - 8); }
    g.fillStyle = muted; g.font = `18px ${font}`; g.textAlign = 'center'; g.fillText(WEEKDAYS[(new Date(`${d.date}T12:00:00`).getDay() + 6) % 7].slice(0, 3) + '.', x + bw / 2, base + 26);
    g.textAlign = 'left';
  });
  g.fillStyle = muted; g.font = `18px ${font}`; g.textAlign = 'right';
  g.fillText(r.best ? `Meilleur jour : ${fmtDay(r.best.date)} (${f1(r.best.value)})${r.topTag ? ` · le plus fréquent : ${r.topTag}` : ''}` : 'Pas encore de jour noté cette semaine', W - 48, 330);
  g.textAlign = 'left';
  return await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('png'))), 'image/png'));
}

function RecapCard() {
  const s = useStore();
  const t = today(s);
  const r = useMemo(() => weekRecap(s, t), [s, t]);
  const [err, setErr] = useState('');
  return (
    <Card title="Ma semaine">
      <div className="tiles">
        <div className="tile"><strong>{r.done}/7</strong><span>bilans faits</span><small className="muted">sur les 7 derniers jours</small></div>
        <div className="tile"><strong>{f1(r.avg)}</strong><span>moyenne générale</span><small className="muted">{r.delta === null ? 'pas de semaine précédente à comparer' : `${signed(r.delta)} vs la semaine d'avant`}</small></div>
        <div className="tile"><strong>{r.exercises}</strong><span>exercice{r.exercises > 1 ? 's' : ''}</span><small className="muted">{r.victories} petite{r.victories > 1 ? 's' : ''} victoire{r.victories > 1 ? 's' : ''} · {r.steps} étape{r.steps > 1 ? 's' : ''}</small></div>
        <div className="tile"><strong style={{ fontSize: '1.2rem' }}>{r.best ? fmtDay(r.best.date) : '—'}</strong><span>meilleur jour</span><small className="muted">{r.best ? `${f1(r.best.value)}/10${r.topTag ? ` · surtout « ${r.topTag} »` : ''}` : 'aucun jour noté'}</small></div>
      </div>
      <DayBars days={r.days} label={`Moyenne générale des 7 derniers jours : ${r.days.map((d) => `${fmtDay(d.date)} ${d.value === null ? 'pas de bilan' : f1(d.value)}`).join(', ')}`} />
      <p>
        <button type="button" className="linklike" onClick={async () => {
          setErr('');
          try { downloadBlob('tock-tock-ma-semaine.png', await recapImage(r, s.settings.name), 'image/png'); } catch { setErr('L\'image n\'a pas pu être créée sur ce navigateur.'); }
        }}>Télécharger mon récap en image (PNG)</button>
        {err && <span role="alert" className="muted"> {err}</span>}
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Page Analyses
// ---------------------------------------------------------------------------
export function Analyses() {
  const s = useStore();
  const t = today(s);
  const [days, setDays] = useState<30 | 90 | 180 | 365>(90);
  const trendRef = useSvgRef(), heatRef = useSvgRef(), weekRef = useSvgRef();
  const m = useMemo(() => {
    const rows = buildRows(s.checkins, addDays(t, -(days - 1)), t);
    const prev = buildRows(s.checkins, addDays(t, -(2 * days - 1)), addDays(t, -days));
    const values = rows.map((r) => r.general);
    const catNames = [...new Set(rows.flatMap((r) => Object.keys(r.cats)))];
    const cats = catNames.map((name) => ({ name, cur: mean(rows.map((r) => r.cats[name] ?? null)), prev: mean(prev.map((r) => r.cats[name] ?? null)) })).filter((c) => c.cur !== null).sort((a, b) => (b.cur as number) - (a.cur as number));
    const scale = s.indicators.filter((i) => i.active && i.include_in_average && i.response_type === 'scale');
    const inds = scale.map((i) => {
      const cur = rows.map((r) => r.ind[i.id] ?? null), smooth = movingAverage(cur, 7, 3), pv = prev.map((r) => r.ind[i.id] ?? null);
      const a = mean(cur), b = mean(pv);
      const enough = cur.filter((x) => x !== null).length >= 3 && pv.filter((x) => x !== null).length >= 3;
      return { id: i.id, name: i.name, cat: s.categories.find((c) => c.id === i.category_id)?.name ?? '', cur, smooth, avg: a, delta: enough && a !== null && b !== null ? a - b : null, n: cur.filter((x) => x !== null).length };
    }).filter((x) => x.n > 0);
    const tags = tagEffects(rows, 3).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 8).sort((a, b) => b.delta - a.delta);
    const links = indicatorLinks(rows, scale.map((i) => ({ id: i.id, name: i.name })), 12).slice(0, 5);
    const pains = rows.filter((r) => r.pain !== null);
    const zones = new Map<string, number>();
    for (const r of pains) if (r.zone) zones.set(r.zone, (zones.get(r.zone) ?? 0) + 1);
    return { rows, values, ma: movingAverage(values, 7, 3), cats, inds, tags, links, pains, zones: [...zones.entries()].sort((a, b) => b[1] - a[1]), week: weekdayStats(rows), dist: distribution(rows), done: rows.filter((r) => r.has).length };
  }, [s, days, t]);
  const heat = useMemo(() => heatGrid(s.checkins, t, 53), [s.checkins, t]);
  const tips = useMemo(() => insights(s, t), [s, t]);
  const dates = m.rows.map((r) => r.date);
  const distMax = Math.max(1, ...m.dist.map((d) => d.n));
  if (!Object.keys(s.checkins).length) return <Alert>Pas encore de bilan : les analyses se rempliront dès tes premiers bilans du jour.</Alert>;
  const catsGroups = [...new Set(m.inds.map((i) => i.cat))];
  return (
    <>
      <RecapCard />
      <Card title="Ce que disent tes bilans">
        {tips.length ? (
          <ul className="plain insights">
            {tips.map((x) => <li key={x.id}><span className="ico" aria-hidden="true">{x.icon}</span><div><p style={{ margin: 0 }}>{x.text}</p><small className="muted">{x.detail}</small></div></li>)}
          </ul>
        ) : <p className="muted">Pas encore assez de bilans pour des observations : il en faut quelques semaines. Chaque bilan compte.</p>}
        <p className="muted">Ces observations décrivent tes bilans : elles ne posent aucun diagnostic et ne disent pas ce qui cause quoi.</p>
      </Card>

      <div className="tabs" role="tablist" aria-label="Période des graphiques">{([30, 90, 180, 365] as const).map((d) => <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)}>{d === 365 ? '1 an' : `${d} jours`}</button>)}</div>

      <Card title={`Évolution sur ${days === 365 ? 'un an' : `${days} jours`}`}>
        {m.done >= 2 ? (
          <>
            <LineChart dates={dates} values={m.values} smooth={m.ma} label={`Moyenne générale sur ${days} jours, avec moyenne mobile sur 7 jours`} svgRef={trendRef} />
            <div className="legend" aria-hidden="true"><i className="sw line" /><span className="muted">moyenne mobile sur 7 jours</span><i className="sw swd faint" /><span className="muted">moyenne du jour</span></div>
            <p className="muted">La moyenne mobile lisse les hauts et les bas ; elle n'apparaît que si au moins 3 jours sur 7 ont des données. Un jour sans bilan reste un vide, jamais un zéro.</p>
            <p><ExportPng svgRef={trendRef} name="tock-tock-evolution" caption={`Moyenne générale, ${days} jours`} /></p>
            <TableView caption="Moyenne générale par jour" head={['Jour', 'Moyenne du jour', 'Moyenne mobile (7 j)']} rows={m.rows.map((r, i) => [r.date, f1(r.general), f1(m.ma[i])] as (string | number)[]).filter((r) => r[1] !== '—')} />
          </>
        ) : <p className="muted">Il faut au moins 2 jours de données sur cette période.</p>}
      </Card>

      <Card title="Ton année, jour par jour">
        <YearHeat cells={heat} svgRef={heatRef} />
        <p><ExportPng svgRef={heatRef} name="tock-tock-annee" caption="Mon année en un coup d'œil" /></p>
        <TableView caption="Moyenne par jour sur l'année" head={['Jour', 'Moyenne générale']} rows={heat.filter((c) => c.has).map((c) => [c.date, f1(c.value)])} />
      </Card>

      <div className="grid-2">
        <Card title="Rythme de la semaine">
          {m.week.some((w) => w.n > 0) ? (<>
            <WeekdayBars stats={m.week} svgRef={weekRef} />
            <p><ExportPng svgRef={weekRef} name="tock-tock-semaine" caption="Moyenne par jour de la semaine" /></p>
            <TableView caption="Moyenne par jour de la semaine" head={['Jour', 'Moyenne', 'Nombre de jours']} rows={m.week.map((w, i) => [WEEKDAYS[i], f1(w.avg), w.n])} />
          </>) : <p className="muted">Pas encore de données.</p>}
        </Card>
        <Card title="Répartition des jours">
          <ul className="plain">
            {m.dist.map((d) => (
              <li key={d.label} style={{ margin: '.55rem 0' }}>
                <div className="row" style={{ margin: 0, justifyContent: 'space-between' }}><span>{d.label} sur 10</span><span><strong>{d.n}</strong> <span className="muted">jour{d.n > 1 ? 's' : ''}</span></span></div>
                <Meter value={d.n} max={distMax} />
              </li>
            ))}
          </ul>
          <p className="muted">Sur {m.done} jour{m.done > 1 ? 's' : ''} avec bilan.</p>
        </Card>
      </div>

      {m.cats.length > 0 && (
        <Card title="Par catégorie : maintenant et avant">
          <Dumbbell aLabel={`${days} jours d'avant`} bLabel={`${days} derniers jours`} caption="Moyenne par catégorie, période actuelle et période précédente" rows={m.cats.map((c) => ({ label: c.name, a: c.prev, b: c.cur, note: `${f1(c.cur)}${c.prev !== null ? ` (${signed((c.cur as number) - c.prev)})` : ''}` }))} />
          <TableView caption="Moyenne par catégorie" head={['Catégorie', 'Maintenant', 'Avant']} rows={m.cats.map((c) => [c.name, f1(c.cur), f1(c.prev)])} />
        </Card>
      )}

      {m.tags.length > 0 && (
        <Card title="Les jours avec… et les jours sans">
          <Dumbbell aLabel="jours sans l'étiquette" bLabel="jours avec l'étiquette" caption="Moyenne générale avec et sans chaque étiquette" rows={m.tags.map((x) => ({ label: x.tag, a: x.withoutAvg, b: x.withAvg, note: `${signed(x.delta)} · ${x.nWith} avec / ${x.nWithout} sans` }))} />
          <p className="muted">Seulement les étiquettes présentes au moins 3 jours, et absentes au moins 3 jours. Une différence n'est pas une cause : d'autres choses changent aussi ces jours-là.</p>
          <TableView caption="Moyenne générale avec et sans étiquette" head={['Étiquette', 'Avec', 'Sans', 'Jours avec', 'Jours sans']} rows={m.tags.map((x) => [x.tag, f1(x.withAvg), f1(x.withoutAvg), x.nWith, x.nWithout])} />
        </Card>
      )}

      {m.inds.length > 0 && (
        <Card title="Chaque indicateur en petit">
          <p className="muted">Même échelle de 0 à 10 pour tous, courbes lissées sur 7 jours (au moins 3 réponses par semaine). Le point marque la dernière valeur ; la flèche compare à la période d'avant (au moins 3 réponses de chaque côté).</p>
          {catsGroups.map((cat) => (
            <section key={cat} aria-label={cat}>
              <h3 className="h3">{cat}</h3>
              <div className="spark-grid">
                {m.inds.filter((i) => i.cat === cat).map((i) => (
                  <div key={i.id} className="spark-card">
                    <div className="spark-head"><span>{i.name}</span><strong>{f1(i.avg)}</strong></div>
                    <Spark values={i.smooth} label={`${i.name} : moyenne ${f1(i.avg)} sur ${i.n} jour${i.n > 1 ? 's' : ''}, courbe lissée sur 7 jours`} />
                    <small className="muted">{i.delta === null ? `${i.n} jour${i.n > 1 ? 's' : ''}` : `${i.delta > 0.05 ? '↑' : i.delta < -0.05 ? '↓' : '→'} ${signed(i.delta)} · ${i.n} j.`}</small>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </Card>
      )}

      {m.links.length > 0 && (
        <Card title="Ce qui va souvent ensemble">
          <ul className="plain">
            {m.links.map((l) => (
              <li key={`${l.a}|${l.b}`} style={{ margin: '.65rem 0' }}>
                <div>{l.a} <span aria-hidden="true">↔</span><span className="sr-only">et</span> {l.b}</div>
                <Meter value={Math.abs(l.r)} max={1}><small className="muted">{l.r > 0 ? 'évoluent dans le même sens' : 'évoluent en sens inverse'} · corrélation {l.r < 0 ? '−' : ''}{fmtR(l.r)} · {l.n} jours</small></Meter>
              </li>
            ))}
          </ul>
          <p className="muted">Une corrélation décrit ce qui va ensemble dans tes bilans, pas ce qui cause quoi. Au moins 12 jours communs sont nécessaires.</p>
        </Card>
      )}

      {m.pains.length >= 3 && (
        <Card title="Douleur notée">
          <LineChart dates={dates} values={m.rows.map((r) => r.pain)} label={`Douleur notée sur ${days} jours (0 à 10)`} />
          {m.zones.length > 0 && <ul className="plain" style={{ marginTop: '.75rem' }}>{m.zones.slice(0, 5).map(([z, n]) => <li key={z} style={{ margin: '.45rem 0' }}><div className="row" style={{ margin: 0, justifyContent: 'space-between' }}><span>{z}</span><span className="muted">{n} fois</span></div><Meter value={n} max={m.zones[0][1]} /></li>)}</ul>}
          <p className="muted">Ces notes peuvent t'aider à décrire la situation à un professionnel de santé ; elles ne remplacent pas son avis.</p>
          <TableView caption="Douleur par jour" head={['Jour', 'Douleur (0 à 10)', 'Zone']} rows={m.pains.map((r) => [r.date, r.pain as number, r.zone ?? '—'])} />
        </Card>
      )}
      <p className="muted">Moyennes sur 10, calculées sur ton appareil. Un jour sans bilan ou sans réponse n'est jamais compté comme un zéro. <Link to="/espace/badges">Voir mes badges</Link></p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Badges de régularité
// ---------------------------------------------------------------------------
export function Badges() {
  const s = useStore();
  const st = streaks(Object.keys(s.checkins), today(s));
  const list = useMemo(() => badges(getState(), st.best), [s, st.best]);
  const got = list.filter((b) => b.earned).length;
  return (
    <>
      <p>Des repères, pas un classement : <strong>{got} sur {list.length}</strong> obtenus. Personne d'autre ne les voit, et une pause n'en retire aucun.</p>
      <div className="badge-grid">
        {list.map((b) => (
          <div key={b.id} className={`badge${b.earned ? ' earned' : ''}`}>
            <span className="badge-ico" aria-hidden="true">{b.icon}</span>
            <strong>{b.name}</strong>
            <small>{b.desc}</small>
            {b.earned ? <span className="badge-state">Obtenu ✓</span> : <><Meter value={b.have} max={b.need} /><span className="badge-state muted">{b.have}/{b.need}</span></>}
          </div>
        ))}
      </div>
    </>
  );
}
