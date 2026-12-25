import type { ComponentChildren } from 'preact';
import { Monogram } from '../../design/brand.tsx';
import { Icon, type IconName } from '../../design/icons.tsx';
import { useWidth } from '../../design/ribbon.tsx';
import { IconButton } from '../../design/ui.tsx';
import { clock } from '../../format.ts';
import { accountId, clockOffset, me, mode, online, space, useData } from '../../platform/session.ts';
import { back, path } from '../../router.ts';

export function Screen(p: {
  cap: string;
  title?: ComponentChildren;
  sub?: ComponentChildren;
  /** Écran de repli du bouton retour. Absent sur les onglets, qui montrent le monogramme. */
  parent?: string;
  right?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <main class="ecran">
      <header class="tete">
        {p.parent !== undefined ? (
          <IconButton icon="back" label="Retour" bare onClick={() => back(p.parent as string)} />
        ) : (
          <a href="#/" aria-label="Accueil" style={{ display: 'flex' }}>
            <Monogram size={36} />
          </a>
        )}
        <span class="repere">{p.cap}</span>
        <span>{p.right ?? <AccountButton />}</span>
      </header>
      <TrialStrip />
      {!online.value && (
        <p class="essai" role="status">
          <span>Hors connexion. Les adresses et les cartes sont indisponibles.</span>
          <Icon name="offline" size={18} />
        </p>
      )}
      {p.title && <h1 class="t1 titre">{p.title}</h1>}
      {p.sub && <p class="sous-titre">{p.sub}</p>}
      {p.children}
    </main>
  );
}

/** Rappel permanent pendant un essai : des données fictives ne doivent jamais passer pour des vraies. */
function TrialStrip() {
  const offset = clockOffset.value;
  if (mode.value !== 'local' || (!me.value?.fictional && !offset)) return null;
  const h = Math.floor(Math.abs(offset) / 60);
  return (
    <a class="essai" href="#/essai">
      <span>
        <b>Essai</b>
        {me.value?.fictional && ' · données fictives'}
        {offset !== 0 &&
          ` · horloge ${offset > 0 ? '+' : '−'}${h ? `${h}\u00a0h\u00a0` : ''}${Math.abs(offset) % 60 ? `${Math.abs(offset) % 60}\u00a0min` : ''}`}
      </span>
      <Icon name="flask" size={18} />
    </a>
  );
}

function AccountButton() {
  const m = me.value;
  if (!m) return <span />;
  return (
    <a href="#/compte" style={{ textDecoration: 'none', position: 'relative', display: 'block' }}>
      <span class="sr">Compte de {m.firstName}</span>
      <Portrait name={m.firstName} small warm={space.value === 'client'} />
      {m.unread > 0 && (
        <span class="compte-rendu" style={{ top: -5, left: 'auto', right: -5 }}>
          {m.unread}
          <span class="sr">{m.unread > 1 ? ' notifications non lues' : ' notification non lue'}</span>
        </span>
      )}
    </a>
  );
}

export const Portrait = ({ name, small, warm }: { name: string; small?: boolean; warm?: boolean }) => (
  <span class={`portrait${small ? ' petit-portrait' : ''}${warm ? ' chaud' : ''}`} aria-hidden="true">
    {name.trim().slice(0, 1).toUpperCase()}
  </span>
);

type Tab = { to: string; label: string; icon: IconName; also?: RegExp };
/** Retour à la page d'accueil de l'application : la carte vivante. */
const MAP: Tab = { to: './', label: 'Carte', icon: 'pin' };
const CLIENT: Tab[] = [
  MAP,
  { to: 'reserver', label: 'Réserver', icon: 'route' },
  { to: 'trajets', label: 'Trajets', icon: 'calendar' },
  { to: 'avantages', label: 'Avantages', icon: 'gift' },
];
/** Une entreprise ne gagne pas de points : elle suit les émissions de ses déplacements. */
const COMPANY: Tab[] = [...CLIENT.slice(0, -1), { to: 'avantages', label: 'Bilan', icon: 'leaf' }];
const DRIVER: Tab[] = [
  MAP,
  { to: 'agenda', label: 'Agenda', icon: 'calendar' },
  { to: 'demandes', label: 'Demandes', icon: 'bell' },
  { to: 'revenus', label: 'Revenus', icon: 'chart' },
  { to: 'clientele', label: 'Clientèle', icon: 'users' },
];
export const tabsFor = () => (space.value === 'driver' ? DRIVER : me.value?.client?.kind === 'company' ? COMPANY : CLIENT);
export const isTab = (p: string) => !!accountId.value && space.value !== 'ops' && tabsFor().some((t) => t.to === p);

/** Barre d'onglets : le ruban fait une boucle autour de l'onglet ouvert. */
export function Tabs() {
  const tabs = tabsFor();
  const [ref, w] = useWidth<HTMLDivElement>();
  const at = Math.max(
    0,
    tabs.findIndex((t) => t.to === path.value),
  );
  const step = w / tabs.length;
  const c = step * (at + 0.5);
  const r = 15;
  const half = Math.min(40, step / 2 - 6);
  // Le ruban arrive par la gauche, monte, passe au-dessus de l'icône, puis redescend.
  const loop = `M${-10} 22H${c - half - r}A${r} ${r} 0 0 0 ${c - half} ${22 - r}V${22 - r}A${r} ${r} 0 0 1 ${c - half + r} ${-8 - 0}H${c + half - r}A${r} ${r} 0 0 1 ${c + half} ${22 - r}V${22 - r}A${r} ${r} 0 0 0 ${c + half + r} 22H${w + 10}`;
  return (
    <div class="onglets" ref={ref}>
      {w > 0 && (
        <svg class="fond" fill="none" aria-hidden="true">
          <path d={`${loop}V200H-10Z`} style="fill:var(--fond)" />
          <path d={loop} stroke-width="5" style="stroke:var(--ruban-eteint)" />
          <path d={`M${c - half + r} -8H${c + half - r}`} stroke-width="5" style="stroke:var(--action)" />
        </svg>
      )}
      <nav aria-label="Navigation principale">
        {tabs.map((t) => (
          <a key={t.to} href={t === MAP ? t.to : `#/${t.to}`} aria-current={path.value === t.to ? 'page' : undefined}>
            <Icon name={t.icon} />
            {t.to === 'demandes' && <Waiting />}
            <span>{t.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}

function Waiting() {
  const { data } = useData('driver.proposals');
  return data?.length ? (
    <span class="compte-rendu">
      {data.length}
      <span class="sr"> en attente</span>
    </span>
  ) : null;
}

export const hourOf = clock;
