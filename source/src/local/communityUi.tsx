// Discussion : briques d'interface partagées (liste de messages, zone d'écriture, images, signalement, fenêtres).
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Button } from '../components/ui';
import { block, chatMessage, deleteMessage, imageUrl, removeImages, report, uploadImage, type ChatMe, type Msg, type Page } from './communityApi';
import { COMPOSER_REMINDER, IMAGE_CONFIRM, IMAGE_DELAY_MINUTES, MAX_MESSAGE, REPORT_REASONS } from './chatTerms';
import { ImageError, prepareImage } from './imageTools';
import { setFix, setTyping, useChatPrefs } from './chatPrefs';
import { applySuggestions, suggest } from './correcteur';

/** Heure d'envoi à la seconde près (« 12:21:35 »), avec la date si ce n'est pas aujourd'hui. */
export const fmtTime = (iso: string): string => {
  const d = new Date(iso), now = new Date();
  const hms = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return d.toDateString() === now.toDateString() ? hms : `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} ${hms}`;
};
/** Date et heure complètes (info-bulle) : « jeudi 3 décembre 2026 à 12:21:35 ». */
export const fmtFull = (iso: string): string => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'medium' });

/** Répète `tick` toutes les `ms` tant que l'onglet est visible ; ralentit si le serveur ne répond pas ; reprend dès le retour sur l'onglet. */
export function usePoll(tick: () => Promise<unknown>, ms: number, deps: unknown[]): void {
  const ref = useRef(tick);
  ref.current = tick;
  useEffect(() => {
    let stop = false, fails = 0;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (stop) return;
      if (document.visibilityState === 'visible') { try { await ref.current(); fails = 0; } catch { fails = Math.min(fails + 1, 5); } }
      if (!stop) timer = setTimeout(loop, Math.min(ms * 2 ** fails, 30000));
    };
    timer = setTimeout(loop, ms);
    const onVisible = () => { if (document.visibilityState === 'visible' && !stop) { clearTimeout(timer); timer = setTimeout(loop, 400); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function useNow(ms: number): number {
  const [n, setN] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

// ---------------------------------------------------------------------------
// Fenêtre (élément <dialog> natif : piège le focus, se ferme avec Échap)
// ---------------------------------------------------------------------------
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) { try { d.showModal(); } catch { d.setAttribute('open', ''); } }
  }, []);
  return (
    <dialog ref={ref} className={`cm-dialog${wide ? ' wide' : ''}`} aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="cm-dialog-in">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', margin: 0 }}>
          <h2 id={id} style={{ margin: 0 }}>{title}</h2>
          <button type="button" className="linklike" onClick={onClose} aria-label="Fermer">Fermer ✕</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Bouton qui demande une seconde confirmation (pour bloquer, supprimer, quitter). */
export function ConfirmButton({ label, confirm, onConfirm, variant = 'ghost', disabled }: { label: string; confirm: string; onConfirm: () => void | Promise<void>; variant?: 'ghost' | 'danger'; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 6000); return () => clearTimeout(t); }, [armed]);
  return armed
    ? <Button variant="danger" onClick={() => { setArmed(false); void onConfirm(); }}>{confirm}</Button>
    : <Button variant={variant} disabled={disabled} onClick={() => setArmed(true)}>{label}</Button>;
}

// ---------------------------------------------------------------------------
// Image d'un message : téléchargée avec les droits de la personne, affichée via une adresse locale (blob:)
// ---------------------------------------------------------------------------
export function ChatImage({ path, alt }: { path: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let on = true;
    setUrl(null); setErr(false);
    imageUrl(path).then((u) => { if (on) setUrl(u); }).catch(() => { if (on) setErr(true); });
    return () => { on = false; };
  }, [path]);
  if (err) return <p className="cm-hidden">Image indisponible.</p>;
  if (!url) return <p className="cm-img-ph" aria-busy="true">Chargement de l'image…</p>;
  return (
    <>
      <button type="button" className="cm-img" onClick={() => setOpen(true)} aria-label={`${alt} : agrandir`}><img src={url} alt={alt} /></button>
      {open && <Dialog title="Image" onClose={() => setOpen(false)} wide><img className="cm-img-big" src={url} alt={alt} /></Dialog>}
    </>
  );
}

// ---------------------------------------------------------------------------
// Signalement
// ---------------------------------------------------------------------------
export function ReportDialog({ msg, onClose }: { msg: Msg; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<null | { hidden: boolean }>(null);
  const [blocked, setBlocked] = useState(false);
  const submit = async () => {
    setBusy(true); setErr('');
    try { setDone(await report(msg.id, reason, detail)); } catch (e) { setErr(chatMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title="Signaler ce message" onClose={onClose}>
      {done ? (
        <>
          <Alert kind="success">{done.hidden ? 'Merci. Ce message est masqué pour les autres membres en attendant la vérification de la modération.' : 'Merci. Ton signalement sera examiné par la modération.'}</Alert>
          <p className="muted">La modération est assurée par une personne, pas en continu : cela peut prendre du temps.</p>
          <div className="row">
            {!msg.mine && !blocked && <ConfirmButton label={`Bloquer ${msg.author}`} confirm="Confirmer le blocage" onConfirm={async () => { try { await block(msg.author); setBlocked(true); } catch (e) { setErr(chatMessage(e)); } }} />}
            {blocked && <span role="status">✓ {msg.author} est bloqué·e.</span>}
            <Button onClick={onClose}>Fermer</Button>
          </div>
          {err && <Alert kind="error">{err}</Alert>}
        </>
      ) : (
        <>
          <p className="muted">Message de <strong>{msg.author}</strong>. Choisis ce qui correspond le mieux :</p>
          <fieldset className="cm-reasons">
            <legend className="sr-only">Motif du signalement</legend>
            {REPORT_REASONS.map((r) => (
              <label key={r.id} className="cm-reason">
                <input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} />
                <span><strong>{r.label}</strong><br /><small className="muted">{r.help}</small></span>
              </label>
            ))}
          </fieldset>
          <label htmlFor="rp-detail">Précision (facultatif)</label>
          <textarea id="rp-detail" rows={3} maxLength={500} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Ce qui t'a gêné·e, si tu veux le dire." />
          {err && <Alert kind="error">{err}</Alert>}
          <div className="row">
            <Button onClick={submit} disabled={!reason || busy} busy={busy}>Envoyer le signalement</Button>
            <Button variant="ghost" onClick={onClose}>Annuler</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Un message
// ---------------------------------------------------------------------------
export function MessageItem({ m, onReport, onDelete, onAuthor }: { m: Msg; onReport: (m: Msg) => void; onDelete: (m: Msg) => void; onAuthor?: (pseudo: string) => void }) {
  const gone = m.hidden && m.body === null && m.image_path === null;
  return (
    <article className={`cm-msg${m.mine ? ' mine' : ''}`} data-id={m.id} aria-label={`Message de ${m.mine ? 'toi' : m.author}, ${fmtTime(m.created_at)}`}>
      <header className="cm-head">
        {m.mine || !onAuthor ? <strong>{m.mine ? 'Toi' : m.author}</strong> : <button type="button" className="linklike cm-author" onClick={() => onAuthor(m.author)} title={`Écrire en privé ou bloquer ${m.author}`}>{m.author}</button>}
        {m.is_mod && <span className="cm-badge">Modération</span>}
        <time dateTime={m.created_at} className="muted" title={fmtFull(m.created_at)}>{fmtTime(m.created_at)}</time>
      </header>
      {gone ? <p className="cm-hidden">🚫 Message masqué en attendant une vérification.</p> : (
        <>
          {m.hidden && <p className="cm-hidden">Masqué pour les autres membres (signalé).</p>}
          {m.body ? <p className="cm-body">{m.body}</p> : null}
          {m.image_path ? <ChatImage path={m.image_path} alt={`Image envoyée par ${m.mine ? 'toi' : m.author}`} /> : null}
        </>
      )}
      {!gone && (
        <footer className="cm-foot">
          {m.mine ? <ConfirmButton label="Supprimer" confirm="Confirmer la suppression" onConfirm={() => onDelete(m)} /> : <button type="button" className="linklike" onClick={() => onReport(m)}>Signaler</button>}
        </footer>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// Liste de messages : charge les derniers, ajoute les nouveaux toutes les 4 s, resynchronise (masquages, suppressions) toutes les 16 s
// ---------------------------------------------------------------------------
const merge = (old: Msg[], incoming: Msg[]): Msg[] => {
  const map = new Map(old.map((m) => [m.id, m]));
  for (const m of incoming) map.set(m.id, m);
  return [...map.values()].sort((a, b) => a.id - b.id);
};

export function MessageList({ listKey, load, version, onAuthor, onError, emptyText }: { listKey: string; load: (p: Page) => Promise<Msg[]>; version: number; onAuthor?: (pseudo: string) => void; onError?: (e: unknown) => void; emptyText: string }) {
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState('');
  const [reporting, setReporting] = useState<Msg | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const near = useRef(true);
  const ticks = useRef(0);
  const { dnd, typing } = useChatPrefs();
  const calm = dnd || typing; // la personne écrit (ou a demandé le calme) : la liste ne défile plus toute seule
  const force = useRef(false);
  const seen = useRef(0);
  const [unseen, setUnseen] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(async () => {
    const rows = await loadRef.current({ limit: 50 });
    setMsgs((old) => {
      if (!old) return rows;
      const min = rows[0]?.id;
      return min === undefined ? [] : [...old.filter((m) => m.id < min), ...rows];
    });
    setMore((x) => x || rows.length >= 50);
    setErr('');
  }, []);

  useEffect(() => {
    let on = true;
    setMsgs(null); setMore(false); setErr(''); near.current = true; ticks.current = 0;
    loadRef.current({ limit: 50 }).then((rows) => { if (on) { force.current = true; setMsgs(rows); setMore(rows.length >= 50); } }).catch((e) => { if (on) { setErr(chatMessage(e)); onError?.(e); } });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey]);

  // Après un envoi (version +1) : on va chercher tout de suite les nouveaux messages, sans vider l'écran.
  const latest = useRef<Msg[] | null>(null);
  latest.current = msgs;
  const firstVersion = useRef(true);
  useEffect(() => {
    if (firstVersion.current) { firstVersion.current = false; return; }
    const cur = latest.current;
    if (!cur) return;
    loadRef.current({ after: cur.length ? cur[cur.length - 1].id : 0, limit: 50 }).then((rows) => {
      if (rows.length) { near.current = true; force.current = true; setMsgs((old) => merge(old ?? [], rows)); }
    }).catch((e) => setErr(chatMessage(e)));
  }, [version]);

  usePoll(async () => {
    if (!msgs) return;
    ticks.current += 1;
    try {
      if (ticks.current % 4 === 0) { await reload(); return; }
      const last = msgs.length ? msgs[msgs.length - 1].id : 0;
      const rows = await loadRef.current({ after: last, limit: 50 });
      if (rows.length) setMsgs((old) => merge(old ?? [], rows));
      setErr('');
    } catch (e) { setErr(chatMessage(e)); onError?.(e); throw e; }
  }, 4000, [listKey, msgs === null]);

  useLayoutEffect(() => {
    const el = box.current;
    const lastId = msgs && msgs.length ? msgs[msgs.length - 1].id : 0;
    if (el && near.current && (force.current || !calm)) { el.scrollTop = el.scrollHeight; seen.current = lastId; setUnseen(0); }
    else if (msgs) setUnseen(msgs.filter((m) => m.id > seen.current && !m.mine).length);
    force.current = false;
  }, [msgs, calm]);
  useEffect(() => { seen.current = 0; setUnseen(0); }, [listKey]);
  const toBottom = () => {
    const el = box.current; if (!el) return;
    el.scrollTop = el.scrollHeight; near.current = true; seen.current = msgs?.length ? msgs[msgs.length - 1].id : 0; setUnseen(0);
  };

  const older = async () => {
    if (!msgs?.length) return;
    try {
      const rows = await loadRef.current({ before: msgs[0].id, limit: 50 });
      setMsgs((old) => merge(old ?? [], rows)); setMore(rows.length >= 50);
      near.current = false;
    } catch (e) { setErr(chatMessage(e)); }
  };

  const del = async (m: Msg) => {
    try { await deleteMessage(m.id); setMsgs((old) => (old ?? []).filter((x) => x.id !== m.id)); } catch (e) { setErr(chatMessage(e)); }
  };

  return (
    <div className="cm-list-wrap">
      {err && <Alert kind="error">{err}</Alert>}
      <div className="cm-list" ref={box} role="log" aria-live={calm ? 'off' : 'polite'} aria-relevant="additions" aria-label="Messages" tabIndex={0}
        onScroll={(e) => { const el = e.currentTarget; near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; if (near.current) { seen.current = msgs?.length ? msgs[msgs.length - 1].id : 0; setUnseen(0); } }}>
        {msgs === null && !err && <p className="muted" aria-busy="true">Chargement…</p>}
        {more && <div style={{ textAlign: 'center' }}><button type="button" className="linklike" onClick={older}>Voir les messages plus anciens</button></div>}
        {msgs && msgs.length === 0 && <p className="muted cm-empty">{emptyText}</p>}
        {msgs?.map((m) => <MessageItem key={m.id} m={m} onReport={setReporting} onDelete={del} onAuthor={onAuthor} />)}
      </div>
      {unseen > 0 && <button type="button" className="cm-new-msgs" onClick={toBottom}>↓ {unseen} nouveau{unseen > 1 ? 'x' : ''} message{unseen > 1 ? 's' : ''}</button>}
      {reporting && <ReportDialog msg={reporting} onClose={() => setReporting(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Zone d'écriture (texte + image avec confirmation de la charte)
// ---------------------------------------------------------------------------
export function Composer({ me, send, placeholder, disabledNote, allowImage = true }: { me: ChatMe; send: (body: string, imagePath: string | null) => Promise<unknown>; placeholder: string; disabledNote?: string; allowImage?: boolean }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [img, setImg] = useState<{ blob: Blob; url: string } | null>(null);
  const [ok, setOk] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const prefs = useChatPrefs();
  const [focused, setFocused] = useState(false);
  const writing = !disabledNote && ((focused && text.trim() !== '') || !!img);
  useEffect(() => { setTyping(writing); }, [writing]);
  useEffect(() => () => setTyping(false), []);
  const fixes = useMemo(() => (prefs.fix ? suggest(text) : []), [text, prefs.fix]);
  const now = useNow(15000);
  const from = me.images_from ? new Date(me.images_from).getTime() : Infinity;
  const imagesOk = allowImage && now >= from;
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url); }, [img]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr('');
    try {
      const p = await prepareImage(f);
      setImg({ blob: p.blob, url: URL.createObjectURL(p.blob) }); setOk(false);
    } catch (e) { setErr(e instanceof ImageError ? e.message : 'Cette image n\'a pas pu être préparée.'); }
    if (file.current) file.current.value = '';
  };

  const submit = async () => {
    const body = text.trim();
    if (busy || disabledNote || (!body && !img) || (img && !ok)) return;
    setBusy(true); setErr('');
    let path: string | null = null;
    try {
      if (img) path = await uploadImage(img.blob);
      await send(body, path);
      setText(''); setImg(null); setOk(false);
    } catch (e) {
      if (path) void removeImages([path]).catch(() => undefined); // l'image envoyée mais non publiée est effacée
      setErr(chatMessage(e));
    } finally { setBusy(false); }
  };

  if (disabledNote) return <p className="cm-note" role="status">{disabledNote}</p>;
  const left = MAX_MESSAGE - text.length;
  return (
    <form className="cm-composer" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {img && (
        <div className="cm-pending">
          <img src={img.url} alt="Aperçu de l'image à envoyer" />
          <div>
            <label className="cm-check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>{IMAGE_CONFIRM}</span></label>
            <button type="button" className="linklike" onClick={() => { setImg(null); setOk(false); }}>Retirer l'image</button>
          </div>
        </div>
      )}
      <label htmlFor="cm-text" className="sr-only">Ton message</label>
      <textarea id="cm-text" rows={2} maxLength={MAX_MESSAGE} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)}
        lang="fr" spellCheck autoCorrect="on" autoCapitalize="sentences" onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); } }} />
      {fixes.length > 0 && (
        <div className="cm-fix" role="status" aria-live="off">
          <strong>Correcteur</strong>
          {fixes.slice(0, 4).map((f) => (
            <button type="button" className="cm-fix-b" key={`${f.start}-${f.from}`} title={f.why} onClick={() => setText(applySuggestions(text, [f]))}>
              {/^espace/.test(f.why) ? f.why : `${f.from} → ${f.to}`}
            </button>
          ))}
          {fixes.length > 1 && <button type="button" className="linklike" onClick={() => setText(applySuggestions(text, fixes))}>Tout corriger ({fixes.length})</button>}
        </div>
      )}
      <div className="row cm-actions">
        <label className="cm-fix-toggle muted" title="Propose de corriger les fautes courantes ; ton texte reste sur ton appareil jusqu'à l'envoi."><input type="checkbox" checked={prefs.fix} onChange={(e) => setFix(e.target.checked)} /> Correcteur</label>
        {allowImage && (
          <>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="cm-file" tabIndex={-1} onChange={(e) => { void pick(e.target.files?.[0]); }} />
            <Button type="button" variant="ghost" disabled={!imagesOk || !!img} onClick={() => file.current?.click()} title={imagesOk ? 'Ajouter une image' : `Les images sont possibles ${IMAGE_DELAY_MINUTES} minutes après ton acceptation des règles`}>📷 Ajouter une image</Button>
          </>
        )}
        <span className="muted cm-count" aria-live="off">{left < 200 ? `${left} caractères restants` : ''}</span>
        <Button type="submit" busy={busy} disabled={busy || (!text.trim() && !img) || (!!img && !ok)}>Envoyer</Button>
      </div>
      {allowImage && !imagesOk && me.images_from && <p className="muted cm-note-s">Les images seront possibles à partir de {new Date(me.images_from).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} (délai de sécurité de {IMAGE_DELAY_MINUTES} minutes après l'acceptation des règles).</p>}
      <p className="muted cm-note-s">{COMPOSER_REMINDER}</p>
      {err && <p role="alert" className="cm-err">{err}</p>}
    </form>
  );
}
