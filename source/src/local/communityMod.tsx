// Discussion : onglet de modération (réservé aux personnes listées dans chat_moderators côté serveur : le serveur refuse tout autre appel).
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Field, Loading } from '../components/ui';
import { reasonLabel } from './chatTerms';
import * as api from './communityApi';
import { ChatImage, fmtTime, usePoll } from './communityUi';

function ReportCard({ r, onDone }: { r: api.ModReport; onDone: (note?: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [days, setDays] = useState(7);
  const run = async (action: 'dismiss' | 'delete' | 'ban') => {
    setBusy(true); setErr('');
    try {
      const out = await api.modAct(r.id, action, action === 'ban' ? days : undefined);
      onDone(out.filesLeft ? `Décision enregistrée, mais ${out.filesLeft} fichier(s) image n'ont pas pu être effacés : utilise « Supprimer les fichiers en attente ».` : undefined);
    } catch (e) { setErr(api.chatMessage(e)); setBusy(false); }
  };
  const status = !r.message_exists ? 'Message déjà supprimé' : r.message_hidden ? 'Masqué pour les membres' : 'Encore visible';
  return (
    <article className="cm-report" aria-label={`Signalement de ${r.reported}`}>
      <header className="row" style={{ justifyContent: 'space-between', margin: 0 }}>
        <strong>{reasonLabel(r.reason)}</strong>
        <span className="muted">{fmtTime(r.created_at)}</span>
      </header>
      <p className="muted" style={{ margin: '.2rem 0' }}>{r.where_label} · auteur : <strong>{r.reported}</strong>{r.reported_banned ? ' (déjà suspendu)' : ''} · {r.reporters} signalant{r.reporters > 1 ? 's' : ''} · {status}</p>
      {r.detail && <p>« {r.detail} »</p>}
      {r.reason === 'mineurs' && <Alert kind="warn">Contenu mettant en danger un mineur : ne le conserve pas et ne le partage pas. Signale-le sur internet-signalement.gouv.fr (PHAROS), puis supprime-le ici.</Alert>}
      {r.snapshot_body ? <blockquote className="cm-snap">{r.snapshot_body}</blockquote> : null}
      {r.snapshot_image ? <ChatImage path={r.snapshot_image} alt="Image signalée" /> : null}
      {!r.snapshot_body && !r.snapshot_image && <p className="muted">Aucune copie du contenu (le message a peut-être été vidé).</p>}
      {err && <p role="alert" className="cm-err">{err}</p>}
      <div className="row">
        <Button variant="ghost" disabled={busy} onClick={() => run('dismiss')}>Classer sans suite</Button>
        <Button variant="danger" disabled={busy} onClick={() => run('delete')}>Supprimer le message</Button>
        <label className="cm-days">Suspendre
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Durée de la suspension">
            <option value={1}>1 jour</option><option value={7}>7 jours</option><option value={30}>30 jours</option><option value={365}>1 an</option><option value={3650}>10 ans (exclusion)</option>
          </select>
        </label>
        <Button variant="danger" disabled={busy} onClick={() => run('ban')}>Supprimer et suspendre</Button>
      </div>
    </article>
  );
}

export function ModerationTab() {
  const [queue, setQueue] = useState<api.ModReport[] | null>(null);
  const [trash, setTrash] = useState(0);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [who, setWho] = useState('');
  const load = useCallback(async () => {
    try {
      const [q, t] = await Promise.all([api.modQueue(), api.modTrash()]);
      setQueue(q); setTrash((t ?? []).length); setErr('');
    } catch (e) { setErr(api.chatMessage(e)); throw e; }
  }, []);
  useEffect(() => { void load().catch(() => undefined); }, [load]);
  usePoll(load, 15000, [load]);
  return (
    <div className="stack">
      <Card title="Signalements à traiter">
        <p className="muted">Tu vois uniquement ce qui a été signalé. Les messages privés non signalés restent illisibles pour toi. Une fois le signalement traité, la copie du contenu est effacée.</p>
        {err && <Alert kind="error">{err}</Alert>}
        {note && <Alert kind="warn">{note}</Alert>}
        {trash > 0 && (
          <Alert kind="warn">
            {trash} fichier{trash > 1 ? 's' : ''} image à effacer du stockage.
            <div className="row"><Button variant="ghost" onClick={async () => { try { await api.modTrashRun(); setNote(''); await load(); } catch (e) { setErr(api.chatMessage(e)); } }}>Supprimer les fichiers en attente</Button></div>
          </Alert>
        )}
        {queue === null ? <Loading /> : queue.length === 0 ? <p>Aucun signalement en attente. 🎉</p> : queue.map((r) => <ReportCard key={r.id} r={r} onDone={(n) => { setNote(n ?? ''); void load().catch(() => undefined); }} />)}
      </Card>
      <Card title="Lever une suspension">
        <Field label="Pseudo" id="mod-unban"><input id="mod-unban" value={who} maxLength={20} autoComplete="off" onChange={(e) => setWho(e.target.value)} /></Field>
        <Button variant="ghost" disabled={!who.trim()} onClick={async () => { try { await api.modUnban(who.trim()); setNote(`Suspension levée pour ${who.trim()} (si elle existait).`); setWho(''); } catch (e) { setErr(api.chatMessage(e)); } }}>Lever la suspension</Button>
      </Card>
    </div>
  );
}
