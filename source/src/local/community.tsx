// Discussion entre membres : conditions à accepter, salons, messages privés, réglages. (La modération est dans communityMod.tsx.)
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Field, Loading } from '../components/ui';
import { Link, navigate, usePath } from '../lib/router';
import { CHAT_CHECKS, CHAT_CONTACT, CHAT_TERMS, CHAT_TERMS_INTRO, CHAT_TERMS_VERSION, PSEUDO_HINT, validPseudo } from './chatTerms';
import * as api from './communityApi';
import { ModerationTab } from './communityMod';
import { setDnd, useChatPrefs } from './chatPrefs';
import { verifyAccount } from './session';
import { Composer, ConfirmButton, Dialog, MessageList, fmtTime, usePoll } from './communityUi';

export function TermsText() {
  return (
    <div className="cm-terms-text">
      <p>{CHAT_TERMS_INTRO}</p>
      {CHAT_TERMS.map((s) => (
        <section key={s.id}>
          <h3>{s.title}</h3>
          <ul>{s.items.map((i, k) => <li key={k}>{i}</li>)}</ul>
        </section>
      ))}
      <p className="muted">Version des conditions : {CHAT_TERMS_VERSION}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Conditions à accepter (première entrée, ou conditions modifiées)
// ---------------------------------------------------------------------------
function TermsGate({ me, onDone }: { me: api.ChatMe; onDone: (m: api.ChatMe) => void }) {
  const first = !me.has_profile;
  const [pseudo, setPseudo] = useState('');
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [read, setRead] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const check = () => { const el = box.current; if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 24) setRead(true); };
  useEffect(() => {
    // Arrivé en bas par n'importe quel moyen (souris, doigt, clavier « Fin », zoom, fenêtre redimensionnée) : les cases se débloquent.
    const el = box.current, tail = end.current;
    check();
    window.addEventListener('resize', check);
    let io: IntersectionObserver | undefined;
    if (el && tail && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setRead(true); }, { root: el, threshold: 0.5 });
      io.observe(tail);
    }
    return () => { window.removeEventListener('resize', check); io?.disconnect(); };
  }, []);
  const all = CHAT_CHECKS.every((c) => checks[c.id]);
  const p = pseudo.trim();
  const pseudoOk = !first || validPseudo(p);
  const submit = async () => {
    setBusy(true); setErr('');
    try { onDone(await api.acceptTerms(CHAT_TERMS_VERSION, first ? p : undefined)); } catch (e) { setErr(api.chatMessage(e)); } finally { setBusy(false); }
  };
  return (
    <>
      <Card title={first ? 'Bienvenue dans la discussion' : 'Les conditions ont changé'}>
        <p>{first ? 'Avant d\'écrire ou d\'envoyer une image, lis les conditions et accepte-les. Elles interdisent notamment la haine, le racisme, le sexisme et les contenus sexuels ou violents, dans les messages comme dans les images.' : 'Les conditions de la discussion ont été mises à jour. Lis-les et accepte-les de nouveau pour continuer.'}</p>
        <div className="cm-terms" ref={box} onScroll={check} tabIndex={0} role="region" aria-label="Conditions d'utilisation de la discussion"><TermsText /><div ref={end} style={{ height: 8 }} aria-hidden="true" /></div>
        {!read && <p className="muted" role="status">Fais défiler le cadre ci-dessus jusqu'en bas pour pouvoir accepter.</p>}
      </Card>
      <Card title="Ton accord">
        {first && (
          <Field label="Choisis un pseudo" id="cm-pseudo" hint={PSEUDO_HINT}>
            <input id="cm-pseudo" value={pseudo} maxLength={20} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => setPseudo(e.target.value)} aria-invalid={p !== '' && !validPseudo(p)} />
          </Field>
        )}
        {first && p !== '' && !validPseudo(p) && <p className="muted" role="status">Ce pseudo n'est pas valide : {PSEUDO_HINT}</p>}
        {!read
          ? <Alert kind="warn">🔒 Les cases sont verrouillées tant que les conditions n'ont pas été lues jusqu'en bas. Fais défiler le cadre des conditions (molette, doigt, ou touche « Fin » du clavier après avoir cliqué dedans) : tout se débloque tout seul.
            <div className="row"><Button variant="ghost" onClick={() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>Aller aux conditions</Button></div></Alert>
          : <p className="muted" role="status">✓ Conditions lues : tu peux cocher les cases.</p>}
        <fieldset className="cm-checks" disabled={!read}>
          <legend className="sr-only">Conditions à cocher</legend>
          {CHAT_CHECKS.map((c) => (
            <label key={c.id} className="cm-check"><input type="checkbox" checked={!!checks[c.id]} onChange={(e) => setChecks((x) => ({ ...x, [c.id]: e.target.checked }))} /><span>{c.label}</span></label>
          ))}
        </fieldset>
        {err && <Alert kind="error">{err}</Alert>}
        <div className="row">
          <Button onClick={submit} disabled={!read || !all || !pseudoOk || busy} busy={busy}>Accepter et entrer dans la discussion</Button>
          <Link to="/accueil" className="btn btn-ghost">Je refuse</Link>
        </div>
        <p className="muted">Si tu refuses, tu peux continuer à utiliser tout le reste de Tock Tock.</p>
      </Card>
    </>
  );
}

function Banned({ me, onLeft, onRefresh }: { me: api.ChatMe; onLeft: () => void; onRefresh: () => void }) {
  return (
    <Card title="Accès à la discussion suspendu">
      <Alert kind="warn">Ton accès est suspendu{me.banned_until ? ` jusqu'au ${new Date(me.banned_until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}. {me.ban_reason ?? ''}</Alert>
      <p className="muted">Le reste de Tock Tock continue de fonctionner normalement.{CHAT_CONTACT ? ` Pour contester la décision : ${CHAT_CONTACT}.` : ''}</p>
      <div className="row"><Button variant="ghost" onClick={onRefresh}>Actualiser mon statut</Button></div>
      {me.has_profile && <ConfirmButton label="Quitter la discussion (effacer mes messages)" confirm="Confirmer : tout effacer" onConfirm={async () => { try { await api.leaveChat(); } finally { onLeft(); } }} />}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Écrire en privé à quelqu'un / le bloquer
// ---------------------------------------------------------------------------
function AuthorDialog({ pseudo, onClose }: { pseudo: string; onClose: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [blocked, setBlocked] = useState(false);
  const send = async () => {
    setBusy(true); setErr('');
    try { const id = await api.dmStart(pseudo, text.trim()); onClose(); navigate(`/discussion/prive/${id}`); } catch (e) { setErr(api.chatMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title={pseudo} onClose={onClose}>
      {blocked ? (
        <Alert kind="success">{pseudo} est bloqué·e : tu ne vois plus ses messages et cette personne ne peut plus t'écrire. Elle n'en est pas informée.</Alert>
      ) : (
        <>
          <p className="muted">Un message privé est d'abord une <strong>demande</strong> : {pseudo} devra l'accepter avant que vous puissiez échanger (et avant toute image).</p>
          <label htmlFor="ad-text">Ton premier message</label>
          <textarea id="ad-text" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Présente-toi simplement et dis pourquoi tu écris." />
          {err && <Alert kind="error">{err}</Alert>}
          <div className="row">
            <Button onClick={send} disabled={!text.trim() || busy} busy={busy}>Envoyer la demande</Button>
            <ConfirmButton label="Bloquer cette personne" confirm="Confirmer le blocage" onConfirm={async () => { try { await api.block(pseudo); setBlocked(true); } catch (e) { setErr(api.chatMessage(e)); } }} />
          </div>
        </>
      )}
      {blocked && <div className="row"><Button onClick={onClose}>Fermer</Button></div>}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Salons
// ---------------------------------------------------------------------------
function Salons({ me, sub }: { me: api.ChatMe; sub: string }) {
  const [chs, setChs] = useState<api.Channel[] | null>(null);
  const [err, setErr] = useState('');
  const [version, setVersion] = useState(0);
  const [author, setAuthor] = useState<string | null>(null);
  useEffect(() => { api.channels().then(setChs).catch((e) => setErr(api.chatMessage(e))); }, []);
  if (err) return <Alert kind="error">{err}</Alert>;
  if (!chs) return <Loading />;
  const slug = /^\/discussion\/salon\/([\w-]+)/.exec(sub)?.[1];
  const ch = chs.find((c) => c.slug === slug) ?? chs[0];
  if (!ch) return <p className="muted">Aucun salon pour le moment.</p>;
  return (
    <div className="cm-salon">
      <nav className="tabs" aria-label="Salons">{chs.map((c) => <Link key={c.id} to={`/discussion/salon/${c.slug}`} className={c.id === ch.id ? 'on' : ''} aria-current={c.id === ch.id ? 'page' : undefined}>{c.name}</Link>)}</nav>
      <h2 className="cm-title">{ch.name}</h2>
      <p className="muted">{ch.description}</p>
      <MessageList listKey={`s${ch.id}`} load={(p) => api.messages(ch.id, p)} version={version} onAuthor={setAuthor} emptyText="Aucun message pour l'instant. Écris le premier !" />
      <Composer me={me} placeholder={`Écrire dans « ${ch.name} »`} send={async (b, img) => { await api.post(ch.id, b, img); setVersion((v) => v + 1); }} />
      {author && <AuthorDialog pseudo={author} onClose={() => setAuthor(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Messages privés
// ---------------------------------------------------------------------------
function NewDm({ onDone }: { onDone: (id: number) => void }) {
  const [pseudo, setPseudo] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <details className="cm-new">
      <summary>Écrire à quelqu'un (demande)</summary>
      <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { onDone(await api.dmStart(pseudo.trim(), text.trim())); setPseudo(''); setText(''); } catch (x) { setErr(api.chatMessage(x)); } finally { setBusy(false); } }}>
        <Field label="Pseudo de la personne" id="nd-pseudo"><input id="nd-pseudo" value={pseudo} maxLength={20} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => setPseudo(e.target.value)} /></Field>
        <Field label="Ton premier message" id="nd-text" hint="La personne devra accepter ta demande avant que vous puissiez échanger."><textarea id="nd-text" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        {err && <Alert kind="error">{err}</Alert>}
        <Button type="submit" disabled={!pseudo.trim() || !text.trim() || busy} busy={busy}>Envoyer la demande</Button>
      </form>
    </details>
  );
}

function statusOf(c: api.DmItem): string {
  if (c.blocked_by_me) return 'Bloqué·e';
  if (c.state === 'pending') return c.requested_by_me ? 'Demande envoyée' : 'Demande reçue';
  return '';
}

function Thread({ me, conv, id, refresh }: { me: api.ChatMe; conv: api.DmItem | undefined; id: number; refresh: () => Promise<unknown> }) {
  const [version, setVersion] = useState(0);
  const [err, setErr] = useState('');
  if (!conv) return <><Link to="/discussion/prive" className="linklike">← Mes conversations</Link><p className="muted">Cette conversation n'existe plus ou la demande a été refusée.</p></>;
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); await refresh(); setVersion((v) => v + 1); } catch (e) { setErr(api.chatMessage(e)); } };
  const note = conv.blocked_by_me ? 'Tu as bloqué cette personne : débloque-la pour lui écrire.'
    : conv.state === 'pending' ? (conv.requested_by_me ? `Demande envoyée : tu pourras écrire dès que ${conv.other} l'aura acceptée.` : 'Accepte la demande pour pouvoir répondre.') : undefined;
  return (
    <div className="cm-thread">
      <div className="row cm-thread-head">
        <Link to="/discussion/prive" className="linklike">← Mes conversations</Link>
        <h2 className="cm-title" style={{ margin: 0 }}>{conv.other}{conv.other_is_mod && <span className="cm-badge">Modération</span>}</h2>
        {conv.blocked_by_me
          ? <Button variant="ghost" onClick={() => act(() => api.unblock(conv.other))}>Débloquer</Button>
          : <ConfirmButton label="Bloquer" confirm="Confirmer le blocage" onConfirm={() => act(() => api.block(conv.other))} />}
      </div>
      {conv.state === 'pending' && !conv.requested_by_me && (
        <Alert kind="info">
          <strong>{conv.other}</strong> souhaite t'écrire. Lis son message, puis choisis : tu ne verras aucune image tant que tu n'as pas accepté.
          <div className="row"><Button onClick={() => act(() => api.dmRespond(id, true))}>Accepter</Button><Button variant="ghost" onClick={async () => { await act(() => api.dmRespond(id, false)); navigate('/discussion/prive'); }}>Refuser</Button></div>
        </Alert>
      )}
      {err && <Alert kind="error">{err}</Alert>}
      <MessageList listKey={`d${id}`} load={(p) => api.dmMessages(id, p)} version={version} emptyText="Aucun message." />
      <Composer me={me} allowImage={conv.state === 'accepted'} disabledNote={note} placeholder={`Écrire à ${conv.other}`} send={async (b, img) => { await api.dmPost(id, b, img); await refresh(); setVersion((v) => v + 1); }} />
    </div>
  );
}

function Private({ me, sub, onUnread }: { me: api.ChatMe; sub: string; onUnread: (n: number) => void }) {
  const [list, setList] = useState<api.DmItem[] | null>(null);
  const [err, setErr] = useState('');
  const { dnd } = useChatPrefs();
  const m = /^\/discussion\/prive\/(\d+)/.exec(sub);
  const id = m ? Number(m[1]) : null;
  const refresh = useCallback(async () => {
    try { const l = await api.dmList(); setList(l); onUnread(l.reduce((a, x) => a + x.unread, 0)); setErr(''); return l; } catch (e) { setErr(api.chatMessage(e)); throw e; }
  }, [onUnread]);
  useEffect(() => { void refresh().catch(() => undefined); }, [refresh]);
  usePoll(refresh, id === null ? 8000 : 4000, [refresh, id === null]); // dans une conversation, on repère vite l'acceptation d'une demande
  return (
    <div className="cm-private">
      {(
        <aside className={`cm-convos${id !== null ? ' hide-small' : ''}`} aria-label="Conversations privées">
          <NewDm onDone={(newId) => { void refresh().catch(() => undefined); navigate(`/discussion/prive/${newId}`); }} />
          {err && <Alert kind="error">{err}</Alert>}
          {!list ? <Loading /> : list.length === 0 ? <p className="muted">Aucune conversation. Clique sur un pseudo dans un salon pour écrire à quelqu'un.</p> : (
            <ul className="plain">
              {list.map((c) => (
                <li key={c.id}>
                  <Link to={`/discussion/prive/${c.id}`} className={`cm-convo${c.id === id ? ' on' : ''}`} aria-current={c.id === id ? 'page' : undefined}>
                    <span className="cm-convo-top"><strong>{c.other}</strong>{c.unread > 0 && !dnd && <span className="cm-unread" aria-label={`${c.unread} non lu${c.unread > 1 ? 's' : ''}`}>{c.unread}</span>}</span>
                    {statusOf(c) && <span className="cm-status">{statusOf(c)}</span>}
                    <span className="muted cm-preview">{c.preview ?? ''}</span>
                    <time className="muted" dateTime={c.last_at}>{fmtTime(c.last_at)}</time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>
      )}
      {id !== null && <section className="cm-pane"><Thread key={id} me={me} id={id} conv={list?.find((c) => c.id === id)} refresh={refresh} /></section>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Réglages de la discussion
// ---------------------------------------------------------------------------
function ChatSettings({ me, onLeft }: { me: api.ChatMe; onLeft: () => void }) {
  const [blocked, setBlocked] = useState<string[] | null>(null);
  const [err, setErr] = useState('');
  const [terms, setTerms] = useState(false);
  const [sure, setSure] = useState(false);
  const load = useCallback(() => { api.blocked().then(setBlocked).catch((e) => setErr(api.chatMessage(e))); }, []);
  useEffect(load, [load]);
  return (
    <div className="stack">
      <Card title="Mon profil de discussion">
        <p>Pseudo : <strong>{me.pseudo}</strong></p>
        <p className="muted">Conditions acceptées le {me.accepted_at ? new Date(me.accepted_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'} (version {CHAT_TERMS_VERSION}). Le pseudo ne se change pas : pour en changer, quitte la discussion puis reviens.</p>
        <Button variant="ghost" onClick={() => setTerms(true)}>Relire les conditions</Button>
        {terms && <Dialog title="Conditions de la discussion" onClose={() => setTerms(false)} wide><div className="cm-terms inline"><TermsText /></div></Dialog>}
      </Card>
      <Card title="Personnes bloquées">
        {err && <Alert kind="error">{err}</Alert>}
        {!blocked ? <Loading /> : blocked.length === 0 ? <p className="muted">Personne n'est bloqué. Pour bloquer quelqu'un, clique sur son pseudo dans un salon.</p> : (
          <ul className="plain">{blocked.map((p) => <li key={p} className="item"><span>{p}</span><Button variant="ghost" onClick={async () => { try { await api.unblock(p); load(); } catch (e) { setErr(api.chatMessage(e)); } }}>Débloquer</Button></li>)}</ul>
        )}
      </Card>
      <Card title="Quitter la discussion">
        <p>Efface ton pseudo, tous tes messages, tes images et tes conversations privées (qui disparaissent aussi pour l'autre personne). Ton compte et tes bilans ne sont pas touchés. C'est définitif.</p>
        <label className="cm-check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /><span>Je comprends que c'est définitif.</span></label>
        <Button variant="danger" disabled={!sure} onClick={async () => { setErr(''); try { await api.leaveChat(); onLeft(); } catch (e) { setErr(api.chatMessage(e)); } }}>Quitter la discussion et tout effacer</Button>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page « Discussion »
// ---------------------------------------------------------------------------
function Shell({ me, reload }: { me: api.ChatMe; reload: () => void }) {
  const path = usePath();
  const sub = path.replace(/\/+$/, '');
  const [unread, setUnread] = useState(0);
  const { dnd } = useChatPrefs();
  const onUnread = useCallback((n: number) => setUnread(n), []);
  usePoll(async () => { onUnread((await api.dmList()).reduce((a, x) => a + x.unread, 0)); }, 20000, [onUnread]);
  useEffect(() => { api.dmList().then((l) => onUnread(l.reduce((a, x) => a + x.unread, 0))).catch(() => undefined); }, [onUnread]);
  const tab = sub.startsWith('/discussion/prive') ? 'prive' : sub.startsWith('/discussion/reglages') ? 'reglages' : sub.startsWith('/discussion/moderation') && me.is_mod ? 'moderation' : 'salons';
  const tabs: [string, string, string][] = [['salons', '/discussion', 'Salons'], ['prive', '/discussion/prive', unread > 0 && !dnd ? `Messages privés (${unread})` : 'Messages privés'], ['reglages', '/discussion/reglages', 'Mes réglages']];
  if (me.is_mod) tabs.push(['moderation', '/discussion/moderation', 'Modération']);
  return (
    <div className="stack">
      <h1>Discussion</h1>
      <p className="muted">Tu écris sous le pseudo <strong>{me.pseudo}</strong>. En cas de détresse ou de danger : <strong>3114</strong> (24 h/24, gratuit) ou <strong>112</strong>. Ici, personne n'est soignant.</p>
      <label className="cm-dnd"><input type="checkbox" checked={dnd} onChange={(e) => setDnd(e.target.checked)} /> <span><strong>Ne pas déranger</strong> <span className="muted">— masque les compteurs de messages non lus, ne fait jamais défiler la conversation et n'annonce rien aux lecteurs d'écran. Tu continues de recevoir les messages ; ce réglage reste sur ton appareil et les autres membres ne le voient pas.</span></span></label>
      <nav className="tabs" aria-label="Discussion">{tabs.map(([k, to, label]) => <Link key={k} to={to} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined}>{label}</Link>)}</nav>
      {tab === 'salons' ? <Salons me={me} sub={sub} /> : tab === 'prive' ? <Private me={me} sub={sub} onUnread={onUnread} /> : tab === 'reglages' ? <ChatSettings me={me} onLeft={reload} /> : <ModerationTab />}
    </div>
  );
}

export function CommunityPage() {
  const [st, setSt] = useState<{ k: 'loading' } | { k: 'error'; e: unknown } | { k: 'ok'; me: api.ChatMe }>({ k: 'loading' });
  const load = useCallback(async () => {
    try { if (!(await verifyAccount())) return; setSt({ k: 'ok', me: await api.me() }); } catch (e) { setSt({ k: 'error', e }); }
  }, []);
  useEffect(() => { void load(); return () => api.clearImageCache(); }, [load]);
  if (st.k === 'loading') return <div className="stack"><h1>Discussion</h1><Loading /></div>;
  if (st.k === 'error') return (
    <div className="stack">
      <h1>Discussion</h1>
      <Alert kind={st.e instanceof api.ChatError && st.e.kind === 'not_installed' ? 'warn' : 'error'}>{api.chatMessage(st.e)}</Alert>
      <div className="row"><Button variant="ghost" onClick={() => { setSt({ k: 'loading' }); void load(); }}>Réessayer</Button></div>
    </div>
  );
  const me = st.me;
  if (me.banned) return <div className="stack"><h1>Discussion</h1><Banned me={me} onLeft={load} onRefresh={() => { setSt({ k: 'loading' }); void load(); }} /></div>;
  if (me.needs_terms) return <div className="stack"><h1>Discussion</h1><TermsGate me={me} onDone={(m) => setSt({ k: 'ok', me: m })} /></div>;
  return <Shell me={me} reload={load} />;
}
