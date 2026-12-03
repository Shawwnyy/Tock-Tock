// Préparation des images avant l'envoi : vérification du VRAI format (pas seulement l'extension), limite de taille et de dimensions,
// puis recompression en JPEG par le navigateur. Recompresser retire toutes les métadonnées de la photo (position GPS, appareil, date).

export const MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const MAX_PIXELS = 40_000_000;
export const MAX_SIDE = 1600;
export const TARGET_BYTES = 900_000;

export interface ImageInfo { type: 'jpeg' | 'png' | 'webp'; width: number; height: number }

const u16be = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const u32be = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u16le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u24le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.slice(o, o + n));

/** Lit le type et les dimensions d'une image à partir de ses premiers octets. Renvoie null si ce n'est pas un JPEG, PNG ou WebP lisible. */
export function sniffImage(b: Uint8Array): ImageInfo | null {
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    let o = 2;
    while (o + 4 <= b.length) {
      if (b[o] !== 0xff) return null;
      while (o < b.length && b[o] === 0xff) o++;      // octets de remplissage
      const m = b[o]; o++;
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) continue; // marqueurs sans longueur
      if (m === 0xd9 || m === 0xda) return null;      // fin d'image ou début des données avant d'avoir trouvé les dimensions
      if (o + 2 > b.length) return null;
      const len = u16be(b, o);
      if (len < 2) return null;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        if (o + 7 > b.length) return null;
        const height = u16be(b, o + 3), width = u16be(b, o + 5);
        return width > 0 && height > 0 ? { type: 'jpeg', width, height } : null;
      }
      o += len;
    }
    return null;
  }
  if (b.length >= 24 && b[0] === 0x89 && ascii(b, 1, 3) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a && ascii(b, 12, 4) === 'IHDR') {
    const width = u32be(b, 16), height = u32be(b, 20);
    return width > 0 && height > 0 ? { type: 'png', width, height } : null;
  }
  if (b.length >= 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
    const kind = ascii(b, 12, 4);
    if (kind === 'VP8X') return { type: 'webp', width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
    if (kind === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      const width = u16le(b, 26) & 0x3fff, height = u16le(b, 28) & 0x3fff;
      return width > 0 && height > 0 ? { type: 'webp', width, height } : null;
    }
    if (kind === 'VP8L' && b[20] === 0x2f) {
      const width = 1 + (b[21] | ((b[22] & 0x3f) << 8)), height = 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10));
      return { type: 'webp', width, height };
    }
  }
  return null;
}

/** Dimensions après réduction (le plus grand côté ne dépasse pas `max`) ; jamais d'agrandissement. */
export function fitSize(w: number, h: number, max = MAX_SIDE): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export class ImageError extends Error {}

export interface PreparedImage { blob: Blob; width: number; height: number }

/** Vérifie, décode, réduit et recompresse une image choisie par la personne. Tout se passe dans le navigateur. */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  if (file.size > MAX_INPUT_BYTES) throw new ImageError('Image trop lourde (15 Mo au maximum).');
  const head = new Uint8Array(await file.slice(0, 262144).arrayBuffer());
  const info = sniffImage(head);
  if (!info) throw new ImageError('Format non pris en charge : choisis une image JPEG, PNG ou WebP.');
  if (info.width * info.height > MAX_PIXELS) throw new ImageError('Image beaucoup trop grande (dimensions) : choisis une image plus petite.');

  let source: CanvasImageSource & { width: number; height: number }; let release = () => undefined as void;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    source = bmp; release = () => bmp.close();
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    try {
      await new Promise<void>((ok, ko) => { img.onload = () => ok(); img.onerror = () => ko(new Error('decode')); img.src = url; });
    } catch { URL.revokeObjectURL(url); throw new ImageError('Cette image n\'a pas pu être lue : essaie avec une autre.'); }
    source = img; release = () => URL.revokeObjectURL(url);
  }
  try {
    let side = MAX_SIDE;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { width, height } = fitSize(source.width, source.height, side);
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new ImageError('Ton navigateur ne permet pas de préparer l\'image.');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); // fond blanc : évite un fond noir pour les images transparentes
      ctx.drawImage(source, 0, 0, width, height);
      for (const q of [0.86, 0.76, 0.66, 0.55]) {
        const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', q));
        if (!blob) throw new ImageError('Ton navigateur ne permet pas de préparer l\'image.');
        if (blob.size <= TARGET_BYTES) return { blob, width, height };
      }
      side = Math.round(side * 0.75);
    }
    throw new ImageError('Impossible de réduire cette image assez : choisis-en une plus simple ou plus petite.');
  } finally { release(); }
}
