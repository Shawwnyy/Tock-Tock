// Correcteur d'aide à l'écriture, 100 % sur l'appareil : propose (jamais n'impose) des corrections pour les fautes et abréviations courantes.
// Ce n'est PAS un correcteur complet : le navigateur souligne en plus les mots inconnus (zone de texte en français).
export interface Suggestion { from: string; to: string; start: number; end: number; why: string }

/** Mots à remplacer tels quels (clé en minuscules) : fautes courantes, accents oubliés, abréviations de SMS. */
const WORDS: Record<string, [string, string]> = {
  ca: ['ça', 'accent'], bientot: ['bientôt', 'accent'], tres: ['très', 'accent'], deja: ['déjà', 'accent'], voila: ['voilà', 'accent'],
  etre: ['être', 'accent'], ete: ['été', 'accent'], meme: ['même', 'accent'], probleme: ['problème', 'accent'], systeme: ['système', 'accent'],
  premiere: ['première', 'accent'], derniere: ['dernière', 'accent'], apres: ['après', 'accent'], reponse: ['réponse', 'accent'],
  repondre: ['répondre', 'accent'], telephone: ['téléphone', 'accent'], etait: ['était', 'accent'], etaient: ['étaient', 'accent'],
  ecole: ['école', 'accent'], ecrire: ['écrire', 'accent'], necessaire: ['nécessaire', 'accent'], evidemment: ['évidemment', 'accent'],
  different: ['différent', 'accent'], developper: ['développer', 'accent'], malgres: ['malgré', 'orthographe'], malgrès: ['malgré', 'orthographe'],
  parceque: ['parce que', 'orthographe'], pasque: ['parce que', 'orthographe'], daccord: ['d\'accord', 'orthographe'], dacord: ['d\'accord', 'orthographe'],
  daccors: ['d\'accord', 'orthographe'], aujourdhui: ['aujourd\'hui', 'orthographe'], quelquun: ['quelqu\'un', 'orthographe'], beaucoups: ['beaucoup', 'orthographe'],
  toujour: ['toujours', 'orthographe'], tjrs: ['toujours', 'abréviation'], tjs: ['toujours', 'abréviation'], sava: ['ça va', 'orthographe'], cava: ['ça va', 'orthographe'],
  jai: ['j\'ai', 'apostrophe'], jsuis: ['je suis', 'abréviation'], chui: ['je suis', 'abréviation'], jvais: ['je vais', 'abréviation'], jpeux: ['je peux', 'abréviation'],
  jveux: ['je veux', 'abréviation'], jsais: ['je sais', 'abréviation'], jcrois: ['je crois', 'abréviation'], jpense: ['je pense', 'abréviation'],
  bjr: ['bonjour', 'abréviation'], slt: ['salut', 'abréviation'], bsr: ['bonsoir', 'abréviation'], stp: ['s\'il te plaît', 'abréviation'], svp: ['s\'il vous plaît', 'abréviation'],
  pk: ['pourquoi', 'abréviation'], pcq: ['parce que', 'abréviation'], cmt: ['comment', 'abréviation'], qd: ['quand', 'abréviation'], bcp: ['beaucoup', 'abréviation'],
  mnt: ['maintenant', 'abréviation'], dsl: ['désolé', 'abréviation'], rdv: ['rendez-vous', 'abréviation'], ptdr: ['(rire)', 'abréviation'],
};

const PHRASES: [RegExp, string, string][] = [
  [/\bsa va\b/giu, 'ça va', 'orthographe'],
  [/\bsa fait\b/giu, 'ça fait', 'orthographe'],
  [/\bpeut etre\b/giu, 'peut-être', 'orthographe'],
  [/\bquand meme\b/giu, 'quand même', 'accent'],
  [/\bquelque soit\b/giu, 'quel que soit', 'orthographe'],
  [/\btout les\b/giu, 'tous les', 'accord'],
  [/\bj'ai fais\b/giu, 'j\'ai fait', 'accord'],
  [/\bc'est a dire\b/giu, 'c\'est-à-dire', 'orthographe'],
  [/\bau jour d'hui\b/giu, 'aujourd\'hui', 'orthographe'],
  [/\b([cdjlmnst]) ([aeiouyéèêàhâîô][\p{L}]*)/giu, '$1\'$2', 'apostrophe'],
  [/ {2,}/g, ' ', 'espace en trop'],
  [/ +([,.])(?=\s|$)/g, '$1', 'espace avant la ponctuation'],
];

const SKIP_DOUBLES = new Set(['nous', 'vous', 'que', 'ça', 'bien', 'très', 'pas', 'tout', 'si']);

const matchCase = (src: string, to: string): string => {
  if (src.length > 1 && src === src.toUpperCase() && src !== src.toLowerCase()) return to.toUpperCase();
  if (src[0] !== src[0].toLowerCase()) return to[0].toUpperCase() + to.slice(1);
  return to;
};

/** Propose des corrections, sans chevauchement, dans l'ordre du texte. */
export function suggest(text: string): Suggestion[] {
  if (!text.trim() || text.length > 2000) return [];
  const out: Suggestion[] = [];
  for (const m of text.matchAll(/[\p{L}'’]+/gu)) {
    const w = m[0], hit = WORDS[w.toLowerCase().replace(/’/g, '\'')];
    if (hit && m.index !== undefined) out.push({ from: w, to: matchCase(w, hit[0]), start: m.index, end: m.index + w.length, why: hit[1] });
  }
  for (const [re, rep, why] of PHRASES) {
    for (const m of text.matchAll(re)) {
      if (m.index === undefined) continue;
      const to = m[0].replace(re, rep);
      if (to !== m[0]) out.push({ from: m[0], to: why === 'apostrophe' || why.startsWith('espace') ? to : matchCase(m[0], to), start: m.index, end: m.index + m[0].length, why });
    }
  }
  // (pas de « lookbehind » : certains navigateurs plus anciens refuseraient de charger toute la page)
  for (const m of text.matchAll(/(^|[^\p{L}'’])([\p{L}]{2,})\s+\2(?![\p{L}])/giu)) {
    if (m.index === undefined || SKIP_DOUBLES.has(m[2].toLowerCase())) continue;
    const start = m.index + m[1].length;
    out.push({ from: m[0].slice(m[1].length), to: m[2], start, end: m.index + m[0].length, why: 'mot répété' });
  }
  const first = /^\s*(\p{Ll})/u.exec(text);
  if (first && text.trim().length > 3 && /[\p{L}]{2}/u.test(text.slice(0, 6))) {
    const i = text.indexOf(first[1]);
    if (!out.some((s) => s.start <= i && i < s.end)) out.push({ from: first[1], to: first[1].toUpperCase(), start: i, end: i + 1, why: 'majuscule en début de message' });
  }
  out.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: Suggestion[] = [];
  for (const s of out) if (!kept.length || s.start >= kept[kept.length - 1].end) kept.push(s);
  return kept;
}

/** Applique une ou plusieurs suggestions (calculées sur CE texte) et renvoie le nouveau texte. */
export function applySuggestions(text: string, list: Suggestion[]): string {
  let t = text;
  for (const s of [...list].sort((a, b) => b.start - a.start)) t = t.slice(0, s.start) + s.to + t.slice(s.end);
  return t;
}
