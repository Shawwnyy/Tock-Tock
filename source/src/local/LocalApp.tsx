import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { HELP_RESOURCES } from '../../supabase/functions/_shared/crisis.ts';
import { Alert, Button, Card, Field } from '../components/ui';
import { Link, RouterProvider, usePath } from '../lib/router';
import { downloadBackupPdf } from './backup';
import { History, Today } from './pagesA';
import { About, Assistant, Goals, Library, SettingsPage, Wellbeing } from './pagesB';
import { AccountPage, Welcome } from './account';
import { ChatPage, ChatPoller } from './chatView';
import { CommunityPage } from './community';
import { Home } from './home';
import { unreadTotal } from './chat';
import { authServer } from './gotrue';
import { dismissNotice, getNotice, subscribeNotice } from './notice';
import { Espace, ReminderRunner } from './espace';
import { MemberGate } from './member';
import { gatingOn, signOut, useMember, useSession } from './session';
import { formatClock, formatClockDate, msToNextSecond } from './clock';
import { RULES_VERSION } from './rules';
import { RulesGate, RulesPage, RulesView } from './rulesView';
import { Support } from './support';
import { ensureChronicles, hashPin, storageWorks, update, useStore } from './store';

const NAV: [string, string][] = [['/accueil', 'Accueil'], ['/aujourdhui', 'Bilan du jour'], ['/historique', 'Historique'], ['/objectifs', 'Objectifs'], ['/bien-etre', 'Bien-être'], ['/assistant', 'Assistant'], ['/bibliotheque', 'Bibliothèque'], ['/discussion', 'Discussion'], ['/espace', 'Mon espace'], ['/aide', 'Aide'], ['/reglages', 'Réglages']];
/** Pages réservées aux membres connectés (le reste reste ouvert à tous). */
const MEMBER_PATHS = ['/espace', '/objectifs', '/bien-etre', '/assistant', '/bibliotheque', '/discussion'];

const askPersist = () => { try { void navigator.storage?.persist?.(); } catch { /* facultatif */ } };

function Onboarding() {
  const s = useStore();
  const [name, setName] = useState(s.settings.name);
  const [ok, setOk] = useState(false);
  return (
    <main className="narrow stack" id="main">
      <h1>Bienvenue sur Tock Tock</h1>
      <p className="lead">Un petit bilan par jour, pour mieux te comprendre. Tout reste sur cet appareil{authServer ? ', sauf si tu actives toi-même la sauvegarde en ligne (réservée aux membres) : sans cela, seule la connexion par code contacte un serveur.' : ' : cette page ne se connecte à rien.'}</p>
      <Card title="Avant de commencer">
        <Field label="Prénom ou pseudonyme (facultatif)" id="n"><input id="n" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Ton pays (pour les ressources d'aide)" id="c"><select id="c" value={s.settings.country} onChange={(e) => update((n) => { n.settings.country = e.target.value; })}>{Object.keys(HELP_RESOURCES).map((c) => <option key={c}>{c}</option>)}</select></Field>
      </Card>
      <Card title={`Règles d'utilisation (version ${RULES_VERSION})`}>
        <p className="muted">Le principe : <strong>tes données sont à toi, rien n'est inventé, tu gardes la main, l'humain passe d'abord, et on te dit ce qui est limité.</strong> Chaque règle découle de là.</p>
        <ul className="help">
          <li>Tock Tock est un outil de suivi personnel : <strong>ce n'est pas un dispositif médical</strong> et il ne pose aucun diagnostic.</li>
          <li>Tes données sont stockées uniquement dans ce navigateur. <strong>Fais des sauvegardes PDF</strong> (Réglages) : vider les données du navigateur les efface.</li>
          <li>Les moyennes ne comptent jamais une question vide comme zéro ; les chroniques n'inventent rien.</li>
          <li>Les objectifs, les séries et les petites victoires n'ont ni pénalité ni classement : un objectif non atteint n'est pas un échec.</li>
          <li>Un code de connexion (reçu par e-mail) est toujours envoyé et vérifié par un serveur : l'application ne l'affiche ni ne le simule, et personne ne te le demandera jamais.</li>
          <li>Tu peux tout exporter (PDF, CSV) et tout supprimer à tout moment.</li>
          <li>Si tu vas très mal, parle à quelqu'un : l'onglet « Aide » liste des services d'écoute. En danger immédiat, appelle les urgences (112 en Europe).</li>
        </ul>
        <details className="doc"><summary><strong>Lire toutes les règles, avec les raisons</strong></summary><RulesView /></details>
        <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />J'ai lu et j'accepte ces règles.</label>
      </Card>
      <Button disabled={!ok} onClick={() => { update((n) => { n.settings.name = name.trim(); n.settings.onboarded = true; n.settings.rules_accepted_version = RULES_VERSION; n.settings.rules_accepted_at = new Date().toISOString(); }); askPersist(); window.location.hash = '/accueil'; }}>Commencer</Button>
    </main>
  );
}

function Lock({ onUnlock }: { onUnlock: () => void }) {
  const s = useStore();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(false);
  return (
    <main className="narrow stack" id="main">
      <h1>Tock Tock</h1>
      <form onSubmit={async (e) => { e.preventDefault(); const h = await hashPin(pin, s.settings.pinSalt ?? ''); if (h === s.settings.pinHash) onUnlock(); else { setErr(true); setPin(''); } }}>
        <Field label="Code PIN" id="pin"><input id="pin" type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} maxLength={8} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field>
        {err && <Alert kind="error">Code incorrect.</Alert>}
        <Button type="submit">Ouvrir</Button>
      </form>
      <p className="muted">Code oublié ? Voir « Aide → FAQ » : avec une sauvegarde PDF, vide les données du site puis restaure-la.</p>
    </main>
  );
}

function BackupBanner() {
  const s = useStore();
  const [hidden, setHidden] = useState(false);
  const n = Object.keys(s.checkins).length;
  const last = s.settings.lastBackupAt ? Date.parse(s.settings.lastBackupAt) : 0;
  const stale = !last || Date.now() - last > 14 * 86400000;
  if (hidden || n < 3 || !stale || s.settings.cloud_sync) return null; // sauvegarde en ligne active : « tes données ne sont que dans ce navigateur » serait faux
  return (
    <Alert kind="warn">
      <strong>Pense à sauvegarder.</strong> {last ? 'Ta dernière sauvegarde date de plus de 14 jours.' : 'Tu n\'as encore fait aucune sauvegarde.'} Tes données ne sont que dans ce navigateur.{' '}
      <button className="linklike" onClick={() => { void downloadBackupPdf(); }}>Télécharger une sauvegarde PDF</button> · <button className="linklike" onClick={() => setHidden(true)}>Plus tard</button>
    </Alert>
  );
}

function StorageBanner() {
  useStore(); // se met à jour quand une écriture échoue
  if (storageWorks()) return null;
  return <Alert kind="error"><strong>Tes données ne sont pas enregistrées.</strong> Le stockage du navigateur est indisponible ou plein (navigation privée ?). Télécharge une sauvegarde PDF avant de fermer la page.{' '}<button className="linklike" onClick={() => { void downloadBackupPdf(); }}>Sauvegarder maintenant</button></Alert>;
}

/** Heure à la seconde près, dans le fuseau choisi. Seul ce composant se redessine chaque seconde. */
function Clock({ tz }: { tz: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => { setNow(new Date()); t = setTimeout(tick, msToNextSecond()); };
    t = setTimeout(tick, msToNextSecond());
    return () => clearTimeout(t);
  }, []);
  const date = useMemo(() => formatClockDate(now, tz), [now.getDate(), tz]); // eslint-disable-line react-hooks/exhaustive-deps
  return <time className="clock" dateTime={now.toISOString()} title={`${date} (${tz})`}>{formatClock(now, tz)}</time>;
}

/** En haut à droite : prénom, numéro aléatoire local, heure, et accès à la connexion / l'inscription. */
function HeaderStatus() {
  const s = useStore();
  const sess = useSession();
  const a = sess ? s.settings.account : null;
  return (
    <div className="status">
      {s.settings.name && <span className="muted">Bonjour {s.settings.name}</span>}
      <span className="handle" title="Numéro aléatoire propre à cet appareil (un pseudonyme : ni ton nom, ni ton e-mail, ni ton numéro)">#{s.settings.handle}</span>
      <Clock tz={s.settings.timezone} />
      {a ? (
        <>
          <Link to="/espace/profil" className="hpill" title="Mon compte et mes préférences">Compte {a.masked}</Link>
          <button type="button" className="hpill" title="Ferme ta session sur cet appareil. Tes bilans ne sont pas effacés." onClick={() => { void signOut(); }}>Se déconnecter</button>
        </>
      ) : (
        <>
          <Link to="/compte/connexion" className="hpill">Se connecter</Link>
          <Link to="/compte/inscription" className="hpill hpill-primary">S'inscrire</Link>
        </>
      )}
    </div>
  );
}

function Shell() {
  const s = useStore();
  const path = usePath();
  const unread = unreadTotal(s);
  const member = useMember();
  useEffect(() => { ensureChronicles(); }, [s.settings.onboarded]);
  useEffect(() => {
    const a = s.settings.accent;
    if (a && a !== 'bleu' && ['violet', 'sarcelle', 'orange', 'rose'].includes(a)) document.documentElement.dataset.accent = a; else delete document.documentElement.dataset.accent;
  }, [s.settings.accent]);
  useEffect(() => { document.documentElement.style.fontSize = s.settings.fontScale === 'xlarge' ? '125%' : s.settings.fontScale === 'large' ? '112.5%' : ''; }, [s.settings.fontScale]);
  useEffect(() => { window.scrollTo?.(0, 0); }, [path]);
  useEffect(() => {
    const r = document.documentElement;
    if (s.settings.theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', s.settings.theme);
  }, [s.settings.theme]);
  const gate = (title: string, what: string, el: JSX.Element) => <MemberGate title={title} what={what}>{el}</MemberGate>;
  const page = path.startsWith('/historique') ? <History /> : path.startsWith('/objectifs') ? gate('Objectifs', 'Les objectifs avec leurs petites étapes, tes séries et tes petites victoires sont réservés aux membres.', <Goals />) : path.startsWith('/bien-etre') ? gate('Bien-être', 'Les exercices guidés (respiration, ancrage, relaxation, écriture…) sont réservés aux membres. Si tu vas mal en ce moment, l\'onglet « Aide » reste ouvert à tous.', <Wellbeing />)
    : path.startsWith('/assistant') ? gate('Assistant', 'L\'assistant, qui t\'aide à relire ta semaine, est réservé aux membres.', <Assistant />) : path.startsWith('/bibliotheque') ? gate('Bibliothèque', 'La bibliothèque de ressources est réservée aux membres.', <Library />) : path.startsWith('/aide') ? <Support />
      : path.startsWith('/discussion') ? gate('Discussion', authServer ? 'La discussion entre membres (salons, messages privés, images) est réservée aux membres connectés.' : 'La discussion et le partage de bilan sont réservés aux membres.', authServer ? <CommunityPage /> : <ChatPage />) : path.startsWith('/espace') ? <Espace /> : path.startsWith('/reglages') ? <SettingsPage /> : path.startsWith('/compte') ? <AccountPage /> : path.startsWith('/regles') ? <RulesPage /> : path.startsWith('/apropos') ? <About /> : path.startsWith('/aujourdhui') ? <Today /> : <Home />;
  return (
    <>
      <a className="skip" href="#main">Aller au contenu</a>
      <header className="topbar">
        <div className="topline">
          <Link to="/aujourdhui" className="brand">Tock Tock</Link>
          <HeaderStatus />
        </div>
        <nav aria-label="Navigation principale">{NAV.map(([to, label]) => <Link key={to} to={to} className={path.startsWith(to) || (to === '/accueil' && path === '/') ? 'on' : ''} aria-current={path.startsWith(to) ? 'page' : undefined}>{label}{gatingOn() && !member && MEMBER_PATHS.includes(to) ? <><span aria-hidden="true"> 🔒</span><span className="sr-only"> (réservé aux membres)</span></> : null}{to === '/discussion' && unread > 0 ? <span className="badge" aria-label={`${unread} message${unread > 1 ? 's' : ''} non lu${unread > 1 ? 's' : ''}`}>{unread}</span> : null}</Link>)}</nav>
      </header>
      <ChatPoller />
      {member && <ReminderRunner />}
      <main className="page" id="main"><StorageBanner /><BackupBanner />{page}</main>
      <footer className="foot muted">{authServer ? 'Tes bilans restent sur cet appareil (sauf sauvegarde en ligne activée par toi)' : 'Tes données restent sur cet appareil'} · <Link to="/regles">Règles</Link> · <Link to="/apropos">À propos</Link> · Outil de suivi personnel, pas un dispositif médical.</footer>
    </>
  );
}

/** Résultat d'un clic sur le lien reçu par e-mail : s'affiche tout en haut, quel que soit l'écran. */
function AuthReturnBanner() {
  const r = useSyncExternalStore(subscribeNotice, getNotice);
  if (!r) return null;
  return (
    <div className="narrow" style={{ margin: '12px auto 0', padding: '0 12px' }}>
      <Alert kind={r.ok ? 'success' : 'error'}>
        {r.text}{' '}
        <button type="button" className="linklike" onClick={dismissNotice}>Fermer</button>
      </Alert>
    </div>
  );
}

export function LocalApp() {
  return <><AuthReturnBanner /><LocalAppInner /></>;
}

function LocalAppInner() {
  const s = useStore();
  // Le verrou ne s'applique qu'à l'OUVERTURE : définir un code pendant la session ne verrouille pas aussitôt l'écran.
  const [lockedAtStart] = useState(!!s.settings.pinHash);
  const [unlocked, setUnlocked] = useState(false);
  if (!s.settings.onboarded) return <RouterProvider>{s.settings.welcome_done ? <Onboarding /> : <Welcome />}</RouterProvider>;
  if (lockedAtStart && s.settings.pinHash && !unlocked) return <Lock onUnlock={() => setUnlocked(true)} />;
  if (s.settings.rules_accepted_version !== RULES_VERSION) {
    return <RulesGate previous={s.settings.rules_accepted_version} onBackup={() => { void downloadBackupPdf(); }}
      onAccept={() => { update((n) => { n.settings.rules_accepted_version = RULES_VERSION; n.settings.rules_accepted_at = new Date().toISOString(); }); askPersist(); }} />;
  }
  return <RouterProvider><Shell /></RouterProvider>;
}
