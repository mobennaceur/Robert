/**
 * Échanges sans serveur : une carte de chauffeur, une demande ou une réponse tiennent dans un lien.
 * Le contenu voyage après le dièse de l'adresse, donc il n'est jamais envoyé au site qui héberge l'application.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const body = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(body as ReadableStream).arrayBuffer());
}

export const toBase64Url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export type LinkKind = 'card' | 'request' | 'answer';
const CODE: Record<LinkKind, string> = { card: 'c1', request: 'd1', answer: 'r1' };

export async function pack(kind: LinkKind, content: unknown): Promise<string> {
  const bytes = await pipe(enc.encode(JSON.stringify(content)), new CompressionStream('deflate-raw'));
  return `~${CODE[kind]}${toBase64Url(bytes)}`;
}

/** Relit un lien. Renvoie null si le texte n'est pas un lien ROBERT ou s'il a été tronqué par une messagerie. */
export async function unpack(text: string): Promise<{ kind: LinkKind; content: any } | null> {
  const found = (Object.keys(CODE) as LinkKind[]).find((k) => text.startsWith(`~${CODE[k]}`));
  if (!found || text.length > 8_000) return null;
  try {
    const bytes = await pipe(fromBase64Url(text.slice(3)), new DecompressionStream('deflate-raw'));
    return { kind: found, content: JSON.parse(dec.decode(bytes)) };
  } catch {
    return null;
  }
}
