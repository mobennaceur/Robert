import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { NAME } from './design/brand.tsx';
import { Button, Confirm, Messages } from './design/ui.tsx';
import { accountId, loadMe, me, online, ready, setSpace, space, unreachable, useData } from './platform/session.ts';
import { go, path } from './router.ts';
import { Advantages } from './screens/client/advantages.tsx';
import { Reserve } from './screens/client/reserve.tsx';
import { FollowTrip, Trip } from './screens/client/trip.tsx';
import { Trips } from './screens/client/trips.tsx';
import { Account, Privacy } from './screens/common/account.tsx';
import { Bench } from './screens/common/bench.tsx';
import { GuestInvoice, InvoicePage } from './screens/common/invoice.tsx';
import { Notices } from './screens/common/notices.tsx';
import { isTab, Screen, Tabs } from './screens/common/screen.tsx';
import { SignIn, SignUp } from './screens/common/signup.tsx';
import { Welcome } from './screens/common/welcome.tsx';
import { AddRide } from './screens/driver/add.tsx';
import { Agenda } from './screens/driver/agenda.tsx';
import { Clients, History } from './screens/driver/clients.tsx';
import { Demands } from './screens/driver/demands.tsx';
import { DriverFile } from './screens/driver/file.tsx';
import { MyPage } from './screens/driver/my-page.tsx';
import { Invoices, Revenue } from './screens/driver/revenue.tsx';
import { DriverRide } from './screens/driver/ride.tsx';
import { RelaysScreen, ScheduleScreen, TariffScreen } from './screens/driver/settings.tsx';
import { FileReview } from './screens/ops/file-review.tsx';
import { Pilotage } from './screens/ops/pilotage.tsx';
import { RideReview } from './screens/ops/ride-review.tsx';
import { DriverPage } from './screens/public/driver-page.tsx';
import { LinkPage } from './screens/public/links.tsx';
import { ShopPage } from './screens/public/shop.tsx';

type Access = 'open' | 'client' | 'driver' | 'user';
type Page = [pattern: RegExp, access: Access, view: (...parts: string[]) => ComponentChildren];

const PAGES: Page[] = [
  [/^inscription\/(client|chauffeur)$/, 'open', (role) => <SignUp key={role} role={role as 'client'} />],
  [/^connexion$/, 'open', () => <SignIn />],
  [/^c\/(.+)$/, 'open', (code) => <DriverPage key={code} code={code} />],
  [/^(d|r)\/(.+)$/, 'open', (kind, code) => <LinkPage key={code} kind={kind as 'd'} code={code} />],
  [/^suivi\/(\w+)$/, 'open', (token) => <FollowTrip key={token} token={token} />],
  [/^facture\/t\/(\w+)$/, 'open', (token) => <GuestInvoice token={token} />],
  [/^commerce\/(\w+)$/, 'open', (id) => <ShopPage id={id} />],
  [/^confidentialite$/, 'open', () => <Privacy />],
  [/^pilotage$/, 'open', () => <Pilotage />],
  [/^pilotage\/chauffeur\/(\w+)$/, 'open', (id) => <FileReview id={id} />],
  [/^pilotage\/course\/(\w+)$/, 'open', (id) => <RideReview id={id} />],
  [/^essai$/, 'open', () => <Bench />],
  [/^compte$/, 'user', () => <Account />],
  [/^notifications$/, 'user', () => <Notices />],
  [/^ouvrir\/(\w+)$/, 'user', (id) => <OpenRide id={id} />],
  [/^facture\/(\w+)$/, 'user', (id) => <InvoicePage rideId={id} />],
  [/^reserver$/, 'client', () => <Reserve />],
  [/^trajets$/, 'client', () => <Trips />],
  [/^trajet\/(\w+)$/, 'client', (id) => <Trip key={id} id={id} />],
  [/^avantages$/, 'client', () => <Advantages />],
  [/^agenda$/, 'driver', () => <Agenda />],
  [/^ajouter\/([\d-]+)$/, 'driver', () => <AddRide />],
  [/^demandes$/, 'driver', () => <Demands />],
  [/^course\/(\w+)$/, 'driver', (id) => <DriverRide key={id} id={id} />],
  [/^revenus$/, 'driver', () => <Revenue />],
  [/^factures$/, 'driver', () => <Invoices />],
  [/^historique$/, 'driver', () => <History />],
  [/^clientele$/, 'driver', () => <Clients />],
  [/^dossier$/, 'driver', () => <DriverFile />],
  [/^ma-page$/, 'driver', () => <MyPage />],
  [/^tarif$/, 'driver', () => <TariffScreen />],
  [/^horaires$/, 'driver', () => <ScheduleScreen />],
  [/^confreres$/, 'driver', () => <RelaysScreen />],
];

/** Ouvre une course depuis une notification : l'écran dépend du rôle de la personne dans cette course. */
function OpenRide({ id }: { id: string }) {
  const { data } = useData('rides.get', { id });
  useEffect(() => {
    if (!data) return;
    const driver = data.viewer === 'driver';
    if (data.viewer !== 'operator') setSpace(driver ? 'driver' : 'client');
    go(driver ? `course/${id}` : data.viewer === 'operator' ? `pilotage/course/${id}` : `trajet/${id}`, true);
  }, [data?.id]);
  return null;
}

/** Serveur injoignable à l'ouverture : l'application le dit et réessaie, au lieu de rester vide. */
const Unreachable = () => (
  <main class="ecran">
    <h1 class="t1 titre">{NAME} ne répond pas</h1>
    <p class="sous-titre">
      {online.value
        ? 'Le service est peut-être en maintenance. L’application réessaie toute seule.'
        : 'Votre téléphone est hors connexion. Vos courses reviendront avec le réseau.'}
    </p>
    <div class="section">
      <Button onClick={loadMe}>Réessayer maintenant</Button>
    </div>
  </main>
);

const home = () => {
  if (space.value === 'ops') return 'pilotage';
  if (space.value === 'driver') return me.value?.driver?.status === 'verified' ? 'agenda' : 'dossier';
  return 'reserver';
};

export function App() {
  const p = path.value;
  const signed = !!accountId.value;
  const m = me.value;
  // Un écran réservé à l'autre espace renvoie à l'accueil de l'espace ouvert.
  const found = PAGES.map(([pattern, access, view]) => ({ match: pattern.exec(p), access, view })).find((x) => x.match);
  const allowed = found && (found.access === 'open' || (signed && (found.access === 'user' || found.access === space.value)));
  const redirect = ready.value && signed && m && (!p || (found && !allowed));
  useEffect(() => {
    if (redirect) go(home(), true);
  }, [redirect]);
  if (!ready.value || redirect) return null;
  if (signed && !m) return unreachable.value ? <Unreachable /> : null;
  const tab = isTab(p);
  let screen: ComponentChildren;
  if (found && allowed) screen = found.view(...(found.match as RegExpExecArray).slice(1));
  else if (!p || (found && !signed)) screen = <Welcome />;
  else
    screen = (
      <Screen cap="ROBERT" parent="" right={<span />} title="Page introuvable">
        <p class="vide">Cette adresse n’existe pas ou plus.</p>
      </Screen>
    );
  return (
    <>
      <div class={`app${tab ? ' avec-onglets' : ''}${p === 'pilotage' ? ' large' : ''}`}>{screen}</div>
      {tab && <Tabs />}
      <Messages />
      <Confirm />
    </>
  );
}
