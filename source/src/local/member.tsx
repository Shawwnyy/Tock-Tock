// Espace de membre : ce qui est réservé aux personnes connectées, et l'invitation affichée aux visiteurs.
import type { ReactNode } from 'react';
import { Card } from '../components/ui';
import { Link } from '../lib/router';
import { useMember } from './session';

/** Invitation claire (jamais un mur muet) : dit ce qui est réservé, ce qui reste gratuit, et comment se connecter. */
export function MemberInvite({ what }: { what?: string }) {
  return (
    <Card title="Réservé aux membres">
      <p>{what ?? 'Cette partie fait partie des outils de membre.'} Crée un compte gratuit avec un code reçu par e-mail : pas de mot de passe à retenir, et tes bilans restent sur ton appareil sauf si tu actives toi-même la sauvegarde en ligne.</p>
      <div className="row"><Link to="/compte/inscription" className="btn btn-primary">Créer un compte</Link><Link to="/compte/connexion" className="btn btn-ghost">Se connecter</Link></div>
      <p className="muted">Sans compte, tu gardes : le bilan du jour, l'historique (courbes et calendrier), l'aide et l'écoute, les règles, ainsi que l'export et la suppression de tes données.</p>
    </Card>
  );
}

/** Page entière réservée aux membres. */
export function MemberGate({ title, what, children }: { title: string; what?: string; children: ReactNode }) {
  const member = useMember();
  if (member) return <>{children}</>;
  return <div className="stack"><h1>{title}</h1><MemberInvite what={what} /></div>;
}

/** Bloc (carte, onglet) réservé aux membres, dans une page par ailleurs ouverte. */
export function MemberOnly({ what, children }: { what: string; children: ReactNode }) {
  const member = useMember();
  return member ? <>{children}</> : <MemberInvite what={what} />;
}
