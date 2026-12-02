// Petit bandeau d'information affiché tout en haut (retour d'un lien de connexion, session terminée…). Module sans dépendance : tout le monde peut l'importer.
export type Notice = { ok: boolean; text: string } | null;
let current: Notice = null;
const subs = new Set<() => void>();
export const getNotice = (): Notice => current;
export const subscribeNotice = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function setNotice(n: Notice): void { current = n; subs.forEach((f) => f()); }
export const dismissNotice = (): void => setNotice(null);
