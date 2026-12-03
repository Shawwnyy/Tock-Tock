// « Mon espace » : les outils des membres connectés (tableau de bord, profil et préférences, rappels, sauvegarde).
import { useEffect, useMemo, useState } from 'react';
import { HELP_RESOURCES } from '../../supabase/functions/_shared/crisis.ts';
import { addDays, buildDailySeries, formatScore, indicatorSeries, periodGeneralAverage } from '../../supabase/functions/_shared/stats.ts';
import { formatDateFr } from '../../supabase/functions/_shared/chronicle.ts';
import { Alert, Button, Card, Field, Toggle } from '../components/ui';
import { Link, usePath } from '../lib/router';
import { downloadBackupPdf } from './backup';
import { cloudSummary, deleteAccount, deleteCloudData, describeCloudError, disableCloud, enableCloud, syncNow, useCloudStatus } from './cloud';
import { authServer } from './gotrue';
import { Analyses, Badges } from './analyses';
import { MemberGate } from './member';
import { signOut, useSession } from './session';
import { checkinsSorted, downloadBlob, getState, streaks, today, update, useStore, type Store } from './store';

const NAV: [string, string][] = [['/espace', 'Accueil'], ['/espace/tableau', 'Tableau de bord'], ['/espace/analyses', 'Analyses'], ['/espace/badges', 'Badges'], ['/espace/profil', 'Profil et préférences'], ['/espace/rappels', 'Rappels'], ['/espace/sauvegarde', 'Sauvegarde']];

export function Espace() {
  const path = usePath();
  const sub = path.replace(/\/+$/, '');
  return (
    <MemberGate title="Mon espace" what="Mon espace regroupe le tableau de bord, les analyses en graphiques, les badges, le profil et les préférences, les rappels et la sauvegarde en ligne.">
      <div className="stack">
        <h1>Mon espace</h1>
        <nav className="tabs" aria-label="Mon espace">{NAV.map(([to, label]) => <Link key={to} to={to} className={sub === to ? 'on' : ''} aria-current={sub === to ? 'page' : undefined}>{label}</Link>)}</nav>
        {sub === '/espace/tableau' ? <Dashboard /> : sub === '/espace/analyses' ? <Analyses /> : sub === '/espace/badges' ? <Badges /> : sub === '/espace/profil' ? <Profile /> : sub === '/espace/rappels' ? <Reminders /> : sub === '/espace/sauvegarde' ? <Backup /> : <Hub />}
      </div>
    </MemberGate>
  );
}

// ---------------------------------------------------------------------------
function Hub() {
  const s = useStore();
  const cloud = useCloudStatus();
  const a = s.settings.account;
  return (
    <>
      <p className="lead">{a ? `Connecté avec ${a.masked}.` : 'Connecté.'} Voici tes outils de membre.</p>
      <div className="tiles">
        <Card title="Tableau de bord"><p>Tes semaines et tes mois en un coup d'œil : moyennes, évolution, séries, objectifs.</p><Link to="/espace/tableau" className="btn btn-primary">Ouvrir</Link></Card>
        <Card title="Analyses"><p>Des graphiques sur tes bilans : évolution, année en un coup d'œil, jours de la semaine, ce qui va ensemble, récap de ta semaine.</p><Link to="/espace/analyses" className="btn btn-primary">Ouvrir</Link></Card>
        <Card title="Badges"><p>Des repères de régularité : premier bilan, séries, exercices, objectifs. Visibles par toi seul.</p><Link to="/espace/badges" className="btn btn-primary">Ouvrir</Link></Card>
        <Card title="Profil et préférences"><p>Ton nom, le thème, la couleur, la taille du texte, le fuseau horaire, ta déconnexion.</p><Link to="/espace/profil" className="btn btn-primary">Ouvrir</Link></Card>
        <Card title="Rappels"><p>Un rappel quotidien pour ton bilan, dans le navigateur ou dans ton agenda.</p><Link to="/espace/rappels" className="btn btn-primary">Ouvrir</Link></Card>
        <Card title="Sauvegarde"><p>{s.settings.cloud_sync ? (cloud.state === 'ok' ? 'La sauvegarde en ligne est à jour.' : 'La sauvegarde en ligne est activée.') : 'La sauvegarde en ligne est désactivée : tes bilans ne quittent pas cet appareil.'}</p><Link to="/espace/sauvegarde" className="btn btn-primary">Ouvrir</Link></Card>
      </div>
      <Card title="Aussi réservés aux membres">
        <p><Link to="/objectifs">Objectifs</Link> · <Link to="/bien-etre">Bien-être</Link> · <Link to="/assistant">Assistant</Link> · <Link to="/bibliotheque">Bibliothèque</Link> · <Link to="/discussion">Discussion</Link> · <Link to="/historique">Observations, chroniques, recherche et rapport PDF (Historique)</Link></p>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------
// Tableau de bord
// ---------------------------------------------------------------------------
function Bars({ values, labels }: { values: (number | null)[]; labels: string[] }) {
  const n = values.length, W = 640, H = 130, bw = W / n;
  const known = values.filter((v): v is number => v !== null);
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H + 16}`} role="img" aria-label={`Moyenne générale par jour sur ${n} jours. ${known.length} jour${known.length > 1 ? 's' : ''} avec données.`} style={{ width: '100%', height: 'auto' }}>
        <line x1="0" y1={H} x2={W} y2={H} stroke="currentColor" opacity=".25" />
        {[0, 5, 10].map((g) => <text key={g} x="2" y={H - (g / 10) * (H - 10) - 2} fontSize="9" opacity=".6" fill="currentColor">{g}</text>)}
        {values.map((v, i) => v === null ? null : (
          <rect key={i} x={i * bw + bw * 0.12} width={Math.max(1.5, bw * 0.76)} y={H - (v / 10) * (H - 10)} height={(v / 10) * (H - 10)} rx="2" fill="var(--brand, #2c5282)"><title>{`${labels[i]} : ${formatScore(v)}/10`}</title></rect>
        ))}
        <text x="0" y={H + 12} fontSize="10" fill="currentColor" opacity=".7">{labels[0]}</text>
        <text x={W} y={H + 12} fontSize="10" fill="currentColor" opacity=".7" textAnchor="end">{labels[n - 1]}</text>
      </svg>
    </figure>
  );
}

const arrow = (d: number | null) => d === null ? '—' : d > 0.05 ? `↑ +${formatScore(d)}` : d < -0.05 ? `↓ ${formatScore(d)}` : '→ stable';

function Dashboard() {
  const s = useStore();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const t = today(s);
  const m = useMemo(() => {
    const list = checkinsSorted(s);
    const from = addDays(t, -(days - 1)), pFrom = addDays(t, -(2 * days - 1)), pTo = addDays(t, -days);
    const cur = buildDailySeries(list, from, t), prev = buildDailySeries(list, pFrom, pTo);
    const avg = periodGeneralAverage(cur), pAvg = periodGeneralAverage(prev);
    const withData = cur.filter((p) => p.general !== null);
    const best = withData.reduce<typeof withData[number] | null>((b, p) => (!b || (p.general as number) > (b.general as number) ? p : b), null);
    const worst = withData.reduce<typeof withData[number] | null>((b, p) => (!b || (p.general as number) < (b.general as number) ? p : b), null);
    const catName = (k: string) => s.categories.find((c) => c.id === k)?.name ?? k.replace(/^name:/, '');
    const keys = [...new Set([...cur, ...prev].flatMap((p) => Object.keys(p.categories)))];
    const mean = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const cats = keys.map((k) => { const c = mean(cur.map((p) => p.categories[k] ?? null)), p = mean(prev.map((x) => x.categories[k] ?? null)); return { name: catName(k), cur: c, delta: c !== null && p !== null ? c - p : null }; }).filter((c) => c.cur !== null).sort((a, b) => (b.cur as number) - (a.cur as number));
    const inds = s.indicators.filter((i) => i.active && i.include_in_average && i.response_type !== 'text').map((i) => {
      const a = indicatorSeries(list, i.id, from, t).map((x) => x.value), b = indicatorSeries(list, i.id, pFrom, pTo).map((x) => x.value);
      const ca = a.filter((x) => x !== null).length, cb = b.filter((x) => x !== null).length;
      const ma = mean(a), mb = mean(b);
      return { name: i.name, delta: ca >= 3 && cb >= 3 && ma !== null && mb !== null ? ma - mb : null };
    }).filter((x) => x.delta !== null && Math.abs(x.delta as number) >= 0.3) as { name: string; delta: number }[];
    inds.sort((a, b) => b.delta - a.delta);
    return { cur, avg, pAvg, best, worst, cats, up: inds.filter((x) => x.delta > 0).slice(0, 3), down: inds.filter((x) => x.delta < 0).slice(-3).reverse(), done: cur.filter((p) => p.hasCheckin).length, st: streaks(Object.keys(s.checkins), t) };
  }, [s, days, t]);
  const goals = s.goals;
  const exCount = s.exlog.filter((e) => e.date >= addDays(t, -(days - 1)) && e.date <= t).length;
  if (!Object.keys(s.checkins).length) return <Alert>Pas encore de bilan : le tableau de bord se remplira dès ton premier bilan du jour.</Alert>;
  const delta = m.avg.value !== null && m.pAvg.value !== null ? m.avg.value - m.pAvg.value : null;
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Période">{([7, 30, 90] as const).map((d) => <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)}>{d} jours</button>)}</div>
      <div className="tiles">
        <div className="tile"><strong>{m.avg.value === null ? '—' : formatScore(m.avg.value)}</strong><span>moyenne générale</span><small className="muted">{arrow(delta)} vs les {days} jours d'avant</small></div>
        <div className="tile"><strong>{m.done}/{days}</strong><span>bilans faits</span><small className="muted">{Math.round((m.done / days) * 100)} % des jours</small></div>
        <div className="tile"><strong>{m.st.current}</strong><span>jour{m.st.current > 1 ? 's' : ''} de suite</span><small className="muted">meilleure série : {m.st.best}</small></div>
        <div className="tile"><strong>{exCount}</strong><span>exercice{exCount > 1 ? 's' : ''}</span><small className="muted">sur la période</small></div>
      </div>
      <Card title={`Moyenne générale, ${days} derniers jours`}>
        {m.avg.days ? <><Bars values={m.cur.map((p) => p.general)} labels={m.cur.map((p) => formatDateFr(p.date))} /><p className="muted">Un vide = un jour sans bilan ou sans réponse numérique (jamais un zéro).</p></> : <p className="muted">Aucune donnée numérique sur cette période.</p>}
        {m.best && m.worst && m.best.date !== m.worst.date && <p>Meilleur jour : <strong>{formatDateFr(m.best.date)}</strong> ({formatScore(m.best.general)}) · jour le plus bas : <strong>{formatDateFr(m.worst.date)}</strong> ({formatScore(m.worst.general)}).</p>}
      </Card>
      {m.cats.length > 0 && (
        <Card title="Par catégorie">
          <ul className="plain">{m.cats.map((c) => (
            <li key={c.name} style={{ margin: '.5rem 0' }}>
              <div className="row" style={{ margin: 0, justifyContent: 'space-between' }}><span>{c.name}</span><span><strong>{formatScore(c.cur)}</strong> <span className="muted">{arrow(c.delta)}</span></span></div>
              <div style={{ background: 'var(--line, #ddd)', borderRadius: 999, height: 8 }}><div style={{ width: `${((c.cur as number) / 10) * 100}%`, height: 8, borderRadius: 999, background: 'var(--brand, #2c5282)' }} /></div>
            </li>))}</ul>
        </Card>
      )}
      {(m.up.length > 0 || m.down.length > 0) && (
        <Card title="Ce qui a bougé">
          {m.up.length > 0 && <p><strong>Plus haut qu'avant :</strong> {m.up.map((x) => `${x.name} (+${formatScore(x.delta)})`).join(', ')}.</p>}
          {m.down.length > 0 && <p><strong>Plus bas qu'avant :</strong> {m.down.map((x) => `${x.name} (${formatScore(x.delta)})`).join(', ')}.</p>}
          <p className="muted">Seulement les indicateurs avec au moins 3 réponses sur chaque période. Ces chiffres décrivent tes bilans : ils ne posent aucun diagnostic.</p>
        </Card>
      )}
      <Card title="Objectifs" actions={<Link to="/objectifs">Tout voir</Link>}>
        <p>{goals.filter((g) => g.status === 'in_progress' || g.status === 'todo').length} en cours · {goals.filter((g) => g.status === 'done').length} atteint{goals.filter((g) => g.status === 'done').length > 1 ? 's' : ''}. Un objectif non atteint n'est pas un échec.</p>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------
// Profil et préférences
// ---------------------------------------------------------------------------
function zones(current: string): string[] {
  const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  return list.includes(current) ? list : [current, ...list];
}

function Profile() {
  const s = useStore();
  const sess = useSession();
  const a = s.settings.account;
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const set = (patch: Partial<Store['settings']>) => update((n) => { Object.assign(n.settings, patch); });
  return (
    <>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <Card title="Mon compte">
        <p>Adresse : <strong>{a?.masked ?? '—'}</strong>{a ? ` · confirmée le ${new Date(a.verified_at).toLocaleDateString('fr-FR')}` : ''}</p>
        <p className="muted">Ton numéro local : <strong className="handle">#{s.settings.handle}</strong> (un repère aléatoire propre à cet appareil). Session : {sess ? 'ouverte, renouvelée automatiquement' : 'fermée'}.</p>
        <Button variant="ghost" onClick={() => { void signOut(); }}>Se déconnecter de cet appareil</Button>
      </Card>
      <Card title="Préférences">
        <Field label="Prénom ou pseudonyme" id="pf-name"><input id="pf-name" value={s.settings.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} /></Field>
        <div className="row">
          <Field label="Thème" id="pf-theme"><select id="pf-theme" value={s.settings.theme} onChange={(e) => set({ theme: e.target.value as Store['settings']['theme'] })}><option value="auto">Automatique</option><option value="light">Clair</option><option value="dark">Sombre</option></select></Field>
          <Field label="Couleur de l'appli" id="pf-accent"><select id="pf-accent" value={s.settings.accent} onChange={(e) => set({ accent: e.target.value as Store['settings']['accent'] })}><option value="bleu">Bleu (par défaut)</option><option value="violet">Violet</option><option value="sarcelle">Sarcelle</option><option value="orange">Orange</option><option value="rose">Rose</option></select></Field>
          <Field label="Taille du texte" id="pf-font"><select id="pf-font" value={s.settings.fontScale} onChange={(e) => set({ fontScale: e.target.value as Store['settings']['fontScale'] })}><option value="normal">Normale</option><option value="large">Grande</option><option value="xlarge">Très grande</option></select></Field>
        </div>
        <div className="row">
          <Field label="Fuseau horaire" id="pf-tz"><select id="pf-tz" value={s.settings.timezone} onChange={(e) => set({ timezone: e.target.value })}>{zones(s.settings.timezone).map((z) => <option key={z}>{z}</option>)}</select></Field>
          <Field label="Pays (ressources d'aide)" id="pf-country"><select id="pf-country" value={s.settings.country} onChange={(e) => set({ country: e.target.value })}>{Object.keys(HELP_RESOURCES).map((c) => <option key={c}>{c}</option>)}</select></Field>
        </div>
        <Toggle id="pf-quick" label="Bilan rapide par défaut" hint="Seulement les questions essentielles : environ 2 minutes." checked={s.settings.quickMode} onChange={(v) => set({ quickMode: v })} />
        <p className="muted">{authServer ? 'Ces préférences suivent ton compte si tu actives la sauvegarde en ligne. ' : 'Ces préférences restent sur cet appareil. '}Le code PIN reste, lui, propre à chaque appareil (<Link to="/reglages">Réglages</Link>).</p>
      </Card>
      {authServer && <Card title="Supprimer mon compte">
        <p>Supprime ton compte et ta sauvegarde en ligne sur le serveur, définitivement. Ton pseudo, tes messages, tes images et tes conversations de la discussion sont effacés aussi. <strong>Tes bilans restent sur cet appareil.</strong> Tu pourras recréer un compte plus tard avec la même adresse.</p>
        <Field label="Pour confirmer, écris SUPPRIMER" id="pf-del"><input id="pf-del" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" /></Field>
        <Button variant="danger" busy={busy} disabled={confirmText.trim().toUpperCase() !== 'SUPPRIMER'} onClick={async () => {
          setBusy(true);
          try { await deleteAccount(); } catch (e) { setMsg({ kind: 'error', text: describeCloudError(e) }); }
          setBusy(false);
        }}>Supprimer mon compte</Button>
      </Card>}
    </>
  );
}

// ---------------------------------------------------------------------------
// Rappels
// ---------------------------------------------------------------------------
const REMINDED = 'tocktock.reminded';
const canNotify = () => typeof Notification !== 'undefined';

/** Planifie le rappel tant que Tock Tock est ouvert (un site statique ne peut pas réveiller le navigateur tout seul). */
export function ReminderRunner() {
  const s = useStore();
  const { enabled, time } = s.settings.reminder;
  useEffect(() => {
    if (!enabled || !canNotify() || Notification.permission !== 'granted') return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      const [hh, mm] = time.split(':').map(Number);
      const now = new Date();
      const at = new Date(now); at.setHours(hh, mm, 0, 0);
      if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
      timer = setTimeout(() => {
        const st = getState();
        const day = today(st);
        const done = !!st.checkins[day];
        let already = false;
        try { already = localStorage.getItem(REMINDED) === day; localStorage.setItem(REMINDED, day); } catch { /* facultatif */ }
        if (!done && !already) { try { new Notification('Tock Tock', { body: 'C\'est l\'heure de ton bilan du jour. Quelques minutes pour toi.', tag: 'tocktock-rappel' }); } catch { /* notification refusée par le navigateur */ } }
        arm();
      }, at.getTime() - now.getTime());
    };
    arm();
    return () => clearTimeout(timer);
  }, [enabled, time]);
  return null;
}

function icsText(time: string, url: string): string {
  const [hh, mm] = time.split(':');
  const d = new Date(); d.setDate(d.getDate() + 1);
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tock Tock//FR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', 'UID:rappel-bilan@tock-tock', `DTSTAMP:${stamp}`, `DTSTART:${ymd}T${hh}${mm}00`, 'RRULE:FREQ=DAILY', 'SUMMARY:Mon bilan Tock Tock',
    `DESCRIPTION:Quelques minutes pour ton bilan du jour : ${url}`, 'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Mon bilan Tock Tock', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

function Reminders() {
  const s = useStore();
  const r = s.settings.reminder;
  const [perm, setPerm] = useState<string>(canNotify() ? Notification.permission : 'unsupported');
  const set = (patch: Partial<Store['settings']['reminder']>) => update((n) => { n.settings.reminder = { ...n.settings.reminder, ...patch }; });
  return (
    <>
      <Card title="Rappel dans le navigateur">
        <Toggle id="rm-on" label="Me rappeler chaque jour de faire mon bilan" checked={r.enabled} onChange={async (v) => {
          if (v && canNotify() && Notification.permission === 'default') setPerm(await Notification.requestPermission());
          set({ enabled: v });
        }} />
        <Field label="Heure du rappel" id="rm-time"><input id="rm-time" type="time" value={r.time} onChange={(e) => e.target.value && set({ time: e.target.value })} /></Field>
        {perm === 'unsupported' && <Alert kind="warn">Ce navigateur ne gère pas les notifications. Utilise le rappel d'agenda ci-dessous.</Alert>}
        {perm === 'denied' && <Alert kind="warn">Les notifications sont bloquées pour ce site. Autorise-les dans les réglages du navigateur (cadenas à côté de l'adresse), ou utilise le rappel d'agenda.</Alert>}
        {perm === 'default' && canNotify() && <Button variant="ghost" onClick={async () => setPerm(await Notification.requestPermission())}>Autoriser les notifications</Button>}
        {perm === 'granted' && r.enabled && <Alert kind="success">Rappel actif à {r.time}. Il n'apparaît pas si ton bilan du jour est déjà fait.</Alert>}
        <p className="muted">Limite honnête : Tock Tock est un site sans serveur de notifications. Ce rappel s'affiche seulement quand le site est ouvert dans un onglet à l'heure choisie. Pour un rappel fiable, même navigateur fermé, utilise ton agenda.</p>
      </Card>
      <Card title="Rappel dans mon agenda">
        <p>Télécharge un fichier d'agenda (.ics) : ton application d'agenda (Google, Apple, Outlook…) créera un rappel qui se répète chaque jour à {r.time}.</p>
        <Button onClick={() => downloadBlob('tock-tock-rappel.ics', icsText(r.time, window.location.href.split('#')[0]), 'text/calendar;charset=utf-8')}>Télécharger le rappel d'agenda</Button>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------
// Sauvegarde
// ---------------------------------------------------------------------------
function Backup() {
  const s = useStore();
  const cloud = useCloudStatus();
  const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error' | 'warn'; text: string } | null>(null);
  const [choice, setChoice] = useState<{ count: number; at: string | null } | null>(null);
  const localCount = Object.keys(s.checkins).length;
  const on = s.settings.cloud_sync;
  if (!authServer) {
    return (
      <Card title="Sauvegarde en ligne">
        <p>La sauvegarde en ligne n'est pas disponible dans cette version : aucun serveur n'y est relié (fichier utilisé hors ligne). <strong>Tes bilans restent sur cet appareil.</strong></p>
        <p className="muted">Pour les conserver ou les transférer, utilise « Télécharger une sauvegarde » dans <Link to="/reglages">Réglages</Link>.</p>
      </Card>
    );
  }

  async function start() {
    setBusy(true); setMsg(null);
    try {
      const sum = await cloudSummary();
      if (sum.exists && localCount > 0) { setChoice({ count: sum.count, at: sum.updatedAt }); setBusy(false); return; }
      await enableCloud(sum.exists ? 'cloud' : 'merge');
    } catch (e) { setMsg({ kind: 'error', text: describeCloudError(e) }); }
    setBusy(false);
  }
  async function pick(c: 'merge' | 'cloud' | 'local') {
    setBusy(true); setChoice(null);
    try { await enableCloud(c); } catch (e) { setMsg({ kind: 'error', text: describeCloudError(e) }); }
    setBusy(false);
  }
  const label = cloud.state === 'syncing' ? 'Synchronisation…' : cloud.state === 'ok' ? 'À jour' : cloud.state === 'offline' ? 'Hors ligne' : cloud.state === 'error' ? 'Problème' : on ? 'Activée' : 'Désactivée';
  return (
    <>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <Card title="Sauvegarde en ligne">
        {!on ? (
          <>
            <p>Retrouve tes bilans sur tous tes appareils, et à l'abri si tu vides ton navigateur. <strong>C'est facultatif et désactivé par défaut</strong> : tant que tu ne l'actives pas, tes bilans ne quittent pas cet appareil.</p>
            <ul className="help">
              <li><strong>Ce qui est envoyé :</strong> tes bilans, objectifs, chroniques, petites victoires, indicateurs et préférences d'affichage.</li>
              <li><strong>Ce qui n'est jamais envoyé :</strong> ton code PIN, ta clé de discussion, tes messages d'aide, tes brouillons.</li>
              <li><strong>Comment c'est protégé :</strong> connexion chiffrée (HTTPS), et des règles d'accès : seul ton compte peut lire ta sauvegarde. Elle n'est pas chiffrée de bout en bout : la personne qui gère le service peut techniquement la lire.</li>
              <li><strong>Tu gardes la main :</strong> tu peux l'arrêter, la supprimer ou supprimer ton compte à tout moment, depuis cette page.</li>
            </ul>
            <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />J'ai compris et je veux activer la sauvegarde en ligne de mes bilans.</label>
            <Button busy={busy} disabled={!ack} onClick={() => { void start(); }}>Activer la sauvegarde en ligne</Button>
          </>
        ) : (
          <>
            <p>État : <strong>{label}</strong>{cloud.at ? ` · dernière synchronisation à ${new Date(cloud.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}.{s.settings.cloud_consent_at ? ` Activée le ${new Date(s.settings.cloud_consent_at).toLocaleDateString('fr-FR')}.` : ''}</p>
            {cloud.message && <Alert kind={cloud.state === 'offline' ? 'warn' : 'error'}>{cloud.message}</Alert>}
            <p className="muted">{localCount} bilan{localCount > 1 ? 's' : ''} sur cet appareil. La sauvegarde se fait toute seule après chaque modification. Les suppressions ne sont pas propagées d'un appareil à l'autre : un élément supprimé ici peut revenir depuis un autre appareil.</p>
            <div className="row">
              <Button busy={busy || cloud.state === 'syncing'} onClick={async () => { setBusy(true); await syncNow(); setBusy(false); }}>Sauvegarder maintenant</Button>
              <Button variant="ghost" onClick={() => { disableCloud(); setMsg({ kind: 'success', text: 'Sauvegarde en ligne arrêtée. Ce qui est déjà en ligne y reste tant que tu ne le supprimes pas.' }); }}>Arrêter la sauvegarde</Button>
              <Button variant="danger" busy={busy} onClick={async () => {
                if (!confirm('Supprimer définitivement ta sauvegarde en ligne ? Tes bilans restent sur cet appareil.')) return;
                setBusy(true);
                try { await deleteCloudData(); setMsg({ kind: 'success', text: 'Ta sauvegarde en ligne est supprimée.' }); } catch (e) { setMsg({ kind: 'error', text: describeCloudError(e) }); }
                setBusy(false);
              }}>Supprimer ma sauvegarde en ligne</Button>
            </div>
          </>
        )}
        {choice && (
          <Alert kind="warn">
            <p><strong>Il y a déjà une sauvegarde en ligne</strong> ({choice.count} bilan{choice.count > 1 ? 's' : ''}{choice.at ? `, du ${new Date(choice.at).toLocaleDateString('fr-FR')}` : ''}) et {localCount} bilan{localCount > 1 ? 's' : ''} sur cet appareil. Que veux-tu faire ?</p>
            <div className="row">
              <Button onClick={() => { void pick('merge'); }}>Fusionner les deux (recommandé)</Button>
              <Button variant="ghost" onClick={() => { void pick('cloud'); }}>Remplacer cet appareil par la sauvegarde en ligne</Button>
              <Button variant="ghost" onClick={() => { void pick('local'); }}>Remplacer la sauvegarde en ligne par cet appareil</Button>
              <Button variant="ghost" onClick={() => setChoice(null)}>Annuler</Button>
            </div>
            <p className="muted">Si cet appareil est partagé avec une autre personne, ne fusionne pas.</p>
          </Alert>
        )}
      </Card>
      <Card title="Sauvegarde sur cet appareil (ouverte à tous)">
        <p>Une copie PDF de tous tes bilans, que tu peux restaurer dans Réglages. Elle ne demande pas de compte.</p>
        <div className="row"><Button variant="ghost" onClick={() => { void downloadBackupPdf(); }}>Télécharger une sauvegarde PDF</Button><Link to="/reglages" className="btn btn-ghost">Restaurer, exporter, supprimer (Réglages)</Link></div>
      </Card>
    </>
  );
}
