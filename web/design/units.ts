import { options, type VNode } from 'preact';

/** Espaces insécables de la typographie française, posées au dernier moment pour garder des textes simples dans le code. */
export const typo = (text: string) => text.replace(/ ([?!:;»%€])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
const kids = (c: unknown): unknown => (typeof c === 'string' ? typo(c) : Array.isArray(c) ? c.map(kids) : c);

/** Preact 11 n'ajoute plus « px » aux nombres écrits dans un style. Ce relais le fait, sauf pour les propriétés sans unité. */
const UNITLESS = /^(flex|flexGrow|flexShrink|fontWeight|lineHeight|opacity|order|zIndex|zoom)$/;
const before = options.vnode;
options.vnode = (vnode: VNode<any>) => {
  const style = typeof vnode.type === 'string' ? vnode.props?.style : null;
  if (style && typeof style === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(style)) out[k] = typeof v === 'number' && v !== 0 && !UNITLESS.test(k) ? `${v}px` : v;
    vnode.props.style = out;
  }
  if (typeof vnode.type === 'string' && vnode.props && vnode.type !== 'textarea' && vnode.type !== 'title')
    vnode.props.children = kids(vnode.props.children);
  before?.(vnode);
};
