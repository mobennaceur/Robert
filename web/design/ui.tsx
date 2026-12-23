import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { Icon, type IconName } from './icons.tsx';

type Kids = { children?: ComponentChildren };

export function Button(
  p: Kids & {
    onClick?: () => unknown;
    kind?: 'calme' | 'retire';
    small?: boolean;
    icon?: IconName;
    disabled?: boolean;
    type?: 'submit' | 'button';
    href?: string;
    label?: string;
    download?: string;
  },
) {
  const [busy, setBusy] = useState(false);
  const cls = ['bouton', p.kind, p.small && 'court'].filter(Boolean).join(' ');
  const inside = (
    <>
      {p.icon && <Icon name={p.icon} size={21} />}
      {p.children}
    </>
  );
  if (p.href)
    return (
      <a
        class={cls}
        href={p.href}
        aria-label={p.label}
        download={p.download}
        target={p.href.startsWith('http') ? '_blank' : undefined}
        rel="noreferrer"
      >
        {inside}
      </a>
    );
  const press = async () => {
    if (busy || !p.onClick) return;
    setBusy(true);
    try {
      await p.onClick();
    } catch (error) {
      toastError(error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type={p.type ?? 'button'}
      class={cls}
      disabled={p.disabled}
      aria-busy={busy}
      aria-label={p.label}
      onClick={p.type === 'submit' ? undefined : press}
    >
      {inside}
    </button>
  );
}

export const IconButton = (p: { icon: IconName; label: string; onClick?: () => unknown; href?: string; bare?: boolean }) =>
  p.href ? (
    <a class={`pastille${p.bare ? ' nue' : ''}`} href={p.href} aria-label={p.label}>
      <Icon name={p.icon} />
    </a>
  ) : (
    <button type="button" class={`pastille${p.bare ? ' nue' : ''}`} aria-label={p.label} onClick={() => run(p.onClick)}>
      <Icon name={p.icon} />
    </button>
  );

export const Link = (p: Kids & { onClick?: () => unknown; href?: string; icon?: IconName }) =>
  p.href ? (
    <a class="lien" href={p.href}>
      {p.icon && <Icon name={p.icon} size={18} />}
      {p.children}
    </a>
  ) : (
    <button type="button" class="lien" onClick={() => run(p.onClick)}>
      {p.icon && <Icon name={p.icon} size={18} />}
      {p.children}
    </button>
  );

export function Field(p: {
  label: string;
  value: string;
  onInput: (v: string) => void;
  hint?: ComponentChildren;
  error?: string | null;
  lines?: boolean;
  options?: readonly (readonly [string, string])[];
  type?: 'text' | 'tel' | 'email' | 'password' | 'search' | 'date' | 'time' | 'url';
  inputMode?: 'text' | 'tel' | 'email' | 'numeric' | 'decimal' | 'url';
  autoComplete?: string;
  autoCapitalize?: string;
  placeholder?: string;
  maxLength?: number;
  min?: string;
  max?: string;
  step?: number;
  autoFocus?: boolean;
  enterKeyHint?: 'done' | 'next' | 'search' | 'send';
}) {
  const { label, value, onInput, hint, error, lines, options, ...rest } = p;
  const id = useId();
  const common = {
    id,
    value,
    'aria-invalid': !!error,
    'aria-describedby': hint || error ? `${id}-aide` : undefined,
    onInput: (e: Event) => onInput((e.target as HTMLInputElement).value),
  };
  return (
    <div class="champ">
      <label class="repere" for={id}>
        {label}
      </label>
      {options ? (
        <select {...(common as any)}>
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      ) : lines ? (
        <textarea {...(common as any)} maxLength={rest.maxLength} placeholder={rest.placeholder} />
      ) : (
        <input {...(common as any)} {...rest} />
      )}
      {(hint || error) && (
        <span id={`${id}-aide`} class={error ? 'aide erreur' : 'aide'}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}

export const Switch = (p: {
  label: ComponentChildren;
  hint?: ComponentChildren;
  on: boolean;
  onChange: (on: boolean) => unknown;
  disabled?: boolean;
}) => (
  <button
    type="button"
    class="bascule"
    role="switch"
    aria-checked={p.on}
    disabled={p.disabled}
    onClick={() => run(() => p.onChange(!p.on))}
  >
    <span class="plein">
      <span class="fort" style={{ fontSize: '1.03rem' }}>
        {p.label}
      </span>
      {p.hint && (
        <span class="petit doux" style={{ display: 'block', marginTop: 3 }}>
          {p.hint}
        </span>
      )}
    </span>
    <span class="piste" />
  </button>
);

export function Choice<T extends string>(p: {
  label: string;
  value: T;
  options: readonly (readonly [T, ComponentChildren])[];
  onChange: (v: T) => unknown;
}) {
  return (
    <div class="choix" role="radiogroup" aria-label={p.label}>
      {p.options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === p.value} onClick={() => run(() => p.onChange(v))}>
          {text}
        </button>
      ))}
    </div>
  );
}

export const Stepper = (p: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  icon?: IconName;
}) => (
  <div class="rang entre" style={{ minHeight: 56 }}>
    <span class="rang">
      {p.icon && <Icon name={p.icon} />}
      <span class="fort" style={{ fontSize: '1.03rem' }}>
        {p.label}
      </span>
    </span>
    <span class="compteur">
      <button
        type="button"
        aria-label={`Moins de ${p.label.toLowerCase()}`}
        disabled={p.value <= p.min}
        onClick={() => p.onChange(p.value - 1)}
      >
        <Icon name="minus" size={20} />
      </button>
      <output aria-live="polite">{p.value}</output>
      <button
        type="button"
        aria-label={`Plus de ${p.label.toLowerCase()}`}
        disabled={p.value >= p.max}
        onClick={() => p.onChange(p.value + 1)}
      >
        <Icon name="plus" size={20} />
      </button>
    </span>
  </div>
);

export function Row(p: {
  icon?: IconName;
  title: ComponentChildren;
  text?: ComponentChildren;
  end?: ComponentChildren;
  href?: string;
  onClick?: () => unknown;
  tone?: string;
}) {
  const inside = (
    <>
      {p.icon && (
        <span class={p.tone ?? 'doux'} style={{ display: 'grid', flex: 'none' }}>
          <Icon name={p.icon} />
        </span>
      )}
      <span class="plein">
        <span class="fort" style={{ display: 'block', fontSize: '1.03rem' }}>
          {p.title}
        </span>
        {p.text && (
          <span class="petit doux" style={{ display: 'block', marginTop: 3 }}>
            {p.text}
          </span>
        )}
      </span>
      {p.end !== undefined ? (
        <span class="fin">{p.end}</span>
      ) : (
        (p.href || p.onClick) && (
          <span class="fin">
            <Icon name="next" size={18} />
          </span>
        )
      )}
    </>
  );
  if (p.href)
    return (
      <a class="ligne" href={p.href}>
        {inside}
      </a>
    );
  if (p.onClick)
    return (
      <button type="button" class="ligne" onClick={() => run(p.onClick)}>
        {inside}
      </button>
    );
  return <div class="ligne">{inside}</div>;
}

/** Feuille qui monte du bas de l'écran. Le dialogue natif gère le clavier, la lecture vocale et la touche retour. */
export function Sheet(
  p: Kids & { open: boolean; onClose: () => void; title: string; footer?: ComponentChildren; tall?: boolean },
) {
  const ref = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p.open && !d.open) {
      d.showModal();
      // Le titre est lu en premier par VoiceOver. Un champ de saisie, quand la feuille en ouvre un, garde la main.
      if (!d.querySelector('[autofocus]')) d.querySelector('h2')?.focus({ preventScroll: true });
    }
    // Une feuille qui ne contient que du texte doit pouvoir défiler au clavier.
    if (content.current && !content.current.querySelector('a, button, input, select, textarea')) content.current.tabIndex = 0;
    if (!p.open && d.open) d.close();
    document.documentElement.style.overflow = p.open ? 'hidden' : '';
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, [p.open]);
  if (!p.open) return null;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: la touche Échap est déjà gérée par le dialogue natif
    <dialog
      class={p.tall ? 'feuille haute' : 'feuille'}
      ref={ref}
      aria-label={p.title}
      onClose={p.onClose}
      onClick={(e) => {
        if (e.target === ref.current) p.onClose();
      }}
    >
      <header>
        <h2 class="t3" tabIndex={-1}>
          {p.title}
        </h2>
        <IconButton icon="close" label="Fermer" bare onClick={p.onClose} />
      </header>
      <div class="contenu" ref={content}>
        {p.children}
      </div>
      {p.footer && <footer>{p.footer}</footer>}
    </dialog>
  );
}

export const Notice = (p: Kids & { icon?: IconName }) => (
  <div class="alerte" role="note">
    <Icon name={p.icon ?? 'info'} size={21} />
    <div class="plein">{p.children}</div>
  </div>
);

export const Loading = () => <div class="attente" role="status" aria-label="Chargement" style={{ marginTop: 28 }} />;

/* Messages brefs */
type Message = { id: number; text: string; bad: boolean; href?: string };
const messages = signal<Message[]>([]);
let count = 0;
export function toast(text: string, options: { bad?: boolean; href?: string } = {}) {
  const id = ++count;
  messages.value = [...messages.value.slice(-2), { id, text, bad: !!options.bad, href: options.href }];
  setTimeout(
    () => {
      messages.value = messages.value.filter((m) => m.id !== id);
    },
    options.bad ? 6_500 : 4_200,
  );
}
export const hushToasts = () => {
  messages.value = [];
};
export const toastError = (error: unknown) => {
  const known = error as { code?: string; message?: string };
  if (!known?.code) console.error(error);
  toast(known?.code ? (known.message ?? '') : 'Une erreur est survenue. Réessayez.', { bad: true });
};
export async function run(action: (() => unknown) | undefined) {
  try {
    await action?.();
  } catch (error) {
    toastError(error);
  }
}
export const Messages = () => (
  <div class="messages" aria-live="polite">
    {messages.value.map((m) =>
      m.href ? (
        <a key={m.id} class={m.bad ? 'message erreur' : 'message'} href={m.href} style={{ textDecoration: 'none' }}>
          {m.text}
        </a>
      ) : (
        <div key={m.id} class={m.bad ? 'message erreur' : 'message'}>
          {m.text}
        </div>
      ),
    )}
  </div>
);

/** Question posée avant une action qu'on ne peut pas défaire. */
type Ask = { title: string; text: ComponentChildren; yes: string; danger?: boolean; resolve: (ok: boolean) => void };
const asking = signal<Ask | null>(null);
export const confirm = (a: Omit<Ask, 'resolve'>) => new Promise<boolean>((resolve) => (asking.value = { ...a, resolve }));
export function Confirm() {
  const a = asking.value;
  const end = (ok: boolean) => {
    asking.value = null;
    a?.resolve(ok);
  };
  return (
    <Sheet
      open={!!a}
      onClose={() => end(false)}
      title={a?.title ?? ''}
      footer={
        <div class="pile pile-2">
          <Button onClick={() => end(true)}>{a?.yes}</Button>
          <Button kind="calme" onClick={() => end(false)}>
            Revenir
          </Button>
        </div>
      }
    >
      <div class="doux">{a?.text}</div>
    </Sheet>
  );
}
