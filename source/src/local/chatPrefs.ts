// Réglages de confort de la discussion, gardés sur l'appareil seulement (jamais envoyés au serveur, invisibles pour les autres membres).
import { useSyncExternalStore } from 'react';

interface Prefs { dnd: boolean; fix: boolean; typing: boolean }
let state: Prefs = { dnd: false, fix: true, typing: false };
const subs = new Set<() => void>();
const KEY = 'tocktock.chat.prefs';
try { const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>; state = { ...state, dnd: raw.dnd === true, fix: raw.fix !== false }; } catch { /* stockage indisponible : valeurs par défaut */ }

function set(p: Partial<Prefs>): void {
  state = { ...state, ...p };
  try { localStorage.setItem(KEY, JSON.stringify({ dnd: state.dnd, fix: state.fix })); } catch { /* réglage gardé en mémoire seulement */ }
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const get = () => state;

export const useChatPrefs = (): Prefs => useSyncExternalStore(subscribe, get);
export const setDnd = (on: boolean): void => set({ dnd: on });
export const setFix = (on: boolean): void => set({ fix: on });
/** Vrai tant que la personne est en train de rédiger : la liste ne bouge plus toute seule. Non conservé. */
export const setTyping = (on: boolean): void => { if (state.typing !== on) { state = { ...state, typing: on }; subs.forEach((f) => f()); } };
