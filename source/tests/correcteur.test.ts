import { describe, expect, test } from 'bun:test';
import { applySuggestions, suggest } from '../src/local/correcteur.ts';

const fix = (t: string) => applySuggestions(t, suggest(t));
describe('correcteur d\'aide à l\'écriture', () => {
  test('fautes courantes, accents, abréviations', () => {
    expect(fix('Bonjour, sa va ? Jai passé une tres bonne journée')).toBe('Bonjour, ça va ? J\'ai passé une très bonne journée');
    expect(fix('Merci beaucoups, a bientot')).toBe('Merci beaucoup, a bientôt');
    expect(fix('Ca fait plaisir')).toBe('Ça fait plaisir');
    expect(fix('Dsl pour le retard, pk pas demain ?')).toBe('Désolé pour le retard, pourquoi pas demain ?');
    expect(fix('Je viens peut etre demain, quand meme')).toBe('Je viens peut-être demain, quand même');
  });
  test('apostrophes oubliées et espaces', () => {
    expect(fix('Je pense que c est bien et j ai hâte')).toBe('Je pense que c\'est bien et j\'ai hâte');
    expect(fix('Salut  toi , ça va')).toBe('Salut toi, ça va');
  });
  test('mot répété et majuscule de début', () => {
    expect(fix('Je suis le le meilleur')).toBe('Je suis le meilleur');
    expect(fix('bonjour à tous')).toBe('Bonjour à tous');
    expect(fix('Nous nous voyons demain')).toBe('Nous nous voyons demain'); // répétition correcte
    expect(fix('Il est très très gentil')).toBe('Il est très très gentil');
  });
  test('ne touche pas au texte correct ni aux nombres', () => {
    for (const t of ['Bonjour à tous, je vais bien aujourd\'hui.', 'Ça fait 3,5 km à pied', 'J\'ai passé du temps à l\'école', 'Le 12.5 est un résultat', '😀 super']) expect(suggest(t)).toEqual([]);
    expect(suggest('')).toEqual([]);
    expect(suggest('   ')).toEqual([]);
  });
  test('chaque suggestion indique l\'endroit exact et le motif, sans chevauchement', () => {
    const t = 'sa va pas, jsuis tres fatigué';
    const s = suggest(t);
    expect(s.length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < s.length; i++) { expect(t.slice(s[i].start, s[i].end)).toBe(s[i].from); expect(s[i].why.length).toBeGreaterThan(2); if (i) expect(s[i].start).toBeGreaterThanOrEqual(s[i - 1].end); }
  });
  test('corriger une seule suggestion ne change que celle-là', () => {
    const t = 'Bonjour, sa va tres bien';
    const s = suggest(t);
    const only = s.find((x) => x.from === 'sa va')!;
    expect(applySuggestions(t, [only])).toBe('Bonjour, ça va tres bien');
  });
  test('texte très long : ignoré (pas de calcul coûteux)', () => { expect(suggest('sa va '.repeat(500))).toEqual([]); });
});
