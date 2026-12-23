import { useEffect, useState } from 'preact/hooks';
import { NAME } from '../../design/brand.tsx';
import { Icon } from '../../design/icons.tsx';
import { setTheme, type ThemeChoice, themeChoice } from '../../design/theme.ts';
import { Button, Choice, confirm, Field, Notice, Row, Sheet, Switch, toast } from '../../design/ui.tsx';
import { phone, place, plural } from '../../format.ts';
import { askNotices, installed, isApple, noticesAllowed, saveFile } from '../../platform/native.ts';
import { dropPush, subscribePush } from '../../platform/push.ts';
import {
  call,
  known,
  leave,
  loadMe,
  localPlatform,
  me,
  mode,
  server,
  setServer,
  setSpace,
  space,
  useData,
} from '../../platform/session.ts';
import { go } from '../../router.ts';
import { SavePlace } from './address.tsx';
import { InstallRow } from './install.tsx';
import { Restore } from './restore.tsx';
import { Screen } from './screen.tsx';

declare const __VERSION__: string;

export function Account() {
  const m = me.value;
  const [sheet, setSheet] = useState<'identity' | 'password' | 'server' | 'place' | null>(null);
  if (!m) return null;
  const driver = space.value === 'driver';
  const local = mode.value === 'local';
  const other = driver ? 'client' : 'driver';
  const change = async () => {
    if (!m.roles.includes(other)) await call('account.addRole', { role: other });
    setSpace(other);
    if (other === 'driver') await call('driver.get');
    await loadMe();
    go(other === 'driver' ? (m.driver?.status === 'verified' ? 'agenda' : 'dossier') : 'reserver');
  };
  const erase = async () => {
    if (
      !(await confirm({
        title: 'Supprimer ce compte ?',
        text: 'Vos adresses, vos préférences et vos kilomètres sont effacés tout de suite. Les courses et les factures restent, sans votre nom, pendant la durée imposée par la loi.',
        yes: 'Supprimer définitivement',
      }))
    )
      return;
    await call('me.delete', { confirm: 'SUPPRIMER' });
    leave();
    go('', true);
    toast('Le compte est supprimé.');
  };
  return (
    <Screen
      cap="Compte"
      parent={driver ? 'agenda' : 'reserver'}
      right={<span />}
      title={m.client?.company ?? `${m.firstName} ${m.lastName}`}
      sub={phone(m.phone)}
    >
      <div class="section">
        <Row
          icon="bell"
          title="Notifications"
          text={m.unread ? plural(m.unread, 'non lue', 'non lues') : 'Tout est lu'}
          href="#/notifications"
        />
        <Row icon="edit" title="Identité et téléphone" onClick={() => setSheet('identity')} />
        {!local && <Row icon="shield" title="Mot de passe" onClick={() => setSheet('password')} />}
        {driver ? (
          <>
            <Row icon="doc" title="Mon dossier" text="Pièces, véhicule et entreprise" href="#/dossier" />
            <Row icon="euro" title="Mes prix" href="#/tarif" />
            <Row icon="clock" title="Mes horaires" href="#/horaires" />
            <Row icon="users" title="Mes confrères" text="Qui prend le relais quand je ne suis pas libre" href="#/confreres" />
            <Row icon="qr" title="Ma page et mon code" href="#/ma-page" />
          </>
        ) : null}
      </div>

      {!driver && m.client && m.client.kind !== 'company' && <Travel onAddPlace={() => setSheet('place')} />}

      <div class="section">
        <span class="repere">Application</span>
        <div class="champ" style={{ marginBottom: 8 }}>
          <Choice<ThemeChoice>
            label="Affichage"
            value={themeChoice.value}
            onChange={setTheme}
            options={[
              ['nuit', 'Nuit'],
              ['jour', 'Jour'],
              ['auto', 'Auto'],
            ]}
          />
          {driver && <span class="aide">Le mode jour reste lisible en plein soleil, téléphone sur son support.</span>}
        </div>
        <InstallRow />
        {!noticesAllowed() && 'Notification' in window && (
          <Row
            icon="bell"
            title="Autoriser les notifications"
            text={isApple() && !installed() ? 'Installez d’abord l’application sur l’écran d’accueil' : undefined}
            onClick={async () => {
              const granted = await askNotices();
              // Sans réseau, l'inscription est retentée à la prochaine ouverture.
              if (granted) await subscribePush().catch(() => false);
              toast(
                granted
                  ? 'Les notifications sont actives.'
                  : 'Les notifications restent coupées. Vous pouvez les activer dans les réglages du téléphone.',
              );
            }}
          />
        )}
        <Row icon="swap" title={driver ? 'Passer à l’espace client' : 'Passer à l’espace chauffeur'} onClick={change} />
        {local && known.value.length > 1 && (
          <Row
            icon="users"
            title="Changer de compte"
            text={`${known.value.length} comptes sur ce téléphone`}
            onClick={() => {
              leave();
              go('');
            }}
          />
        )}
        {(local || m.roles.includes('operator')) && (
          <Row icon="gear" title="Pilotage" text="Dossiers à vérifier, courses à résoudre, test terrain" href="#/pilotage" />
        )}
        {local && <Row icon="flask" title="Banc d’essai" text="Confrères fictifs, horloge, déplacement simulé" href="#/essai" />}
        <Row
          icon="link"
          title="Serveur"
          text={server.value ? server.value.replace(/^https?:\/\//, '') : 'Aucun, tout reste dans ce téléphone'}
          onClick={() => setSheet('server')}
        />
      </div>

      <div class="section">
        <span class="repere">Mes données</span>
        <Row
          icon="download"
          title="Télécharger mes données"
          onClick={async () =>
            saveFile('mes-donnees-robert.json', 'application/json', JSON.stringify(await call('me.export'), null, 2))
          }
        />
        {local && <Backup />}
        <Row icon="shield" title="Confidentialité" href="#/confidentialite" />
        {!local && (
          <Row
            icon="exit"
            title="Se déconnecter"
            onClick={async () => {
              const endpoint = await dropPush().catch(() => undefined);
              await call('session.close', { endpoint }).catch(() => undefined);
              leave();
              go('', true);
            }}
          />
        )}
        <div style={{ marginTop: 12 }}>
          <Button kind="retire" onClick={erase}>
            Supprimer mon compte
          </Button>
        </div>
      </div>
      <p class="petit faible" style={{ textAlign: 'center', marginTop: 28 }}>
        {NAME} {__VERSION__}, version d’essai
      </p>
      <Identity open={sheet === 'identity'} onClose={() => setSheet(null)} />
      <ServerSheet open={sheet === 'server'} onClose={() => setSheet(null)} />
      <PasswordSheet open={sheet === 'password'} onClose={() => setSheet(null)} />
      <SavePlace open={sheet === 'place'} onClose={() => setSheet(null)} />
    </Screen>
  );
}

/** Façon de voyager : lue par le chauffeur avant la prise en charge. */
function Travel({ onAddPlace }: { onAddPlace: () => void }) {
  const c = me.value?.client;
  const places = useData('places.list');
  if (!c) return null;
  const save = async (patch: Parameters<typeof call<'me.client'>>[1]) => {
    await call('me.client', patch);
    await loadMe();
  };
  return (
    <>
      <div class="section">
        <span class="repere">Mes adresses</span>
        <div class="ligne-suite">
          {places.data?.map((p) => (
            <Row
              key={p.id}
              icon={/bureau|travail/i.test(p.label) ? 'work' : 'home'}
              title={p.label}
              text={place(p.address)}
              end={
                <button
                  type="button"
                  class="pastille nue"
                  aria-label={`Supprimer ${p.label}`}
                  onClick={() => call('places.remove', { id: p.id })}
                >
                  <Icon name="trash" size={19} />
                </button>
              }
            />
          ))}
          <Row icon="plus" title="Ajouter une adresse" end={null} onClick={onAddPlace} />
        </div>
      </div>
      <div class="section">
        <span class="repere">À bord</span>
        <div class="pile pile-5">
          <div class="champ">
            <span class="repere">Musique</span>
            <Choice
              label="Musique"
              value={c.preferences.music as 'none' | 'soft' | 'any'}
              onChange={(music) => save({ music })}
              options={[
                ['none', 'Silence'],
                ['soft', 'Douce'],
                ['any', 'Au choix'],
              ]}
            />
          </div>
          <div class="champ">
            <span class="repere">Conversation</span>
            <Choice
              label="Conversation"
              value={c.preferences.talk as 'quiet' | 'any'}
              onChange={(talk) => save({ talk })}
              options={[
                ['quiet', 'Trajet calme'],
                ['any', 'Avec plaisir'],
              ]}
            />
          </div>
          <Field
            label="Température"
            value={String(c.preferences.temperature)}
            onInput={(v) => save({ temperature: Number(v) })}
            options={Array.from({ length: 9 }, (_, i) => [String(17 + i), `${17 + i} °C`] as const)}
          />
        </div>
      </div>
      <div class="section">
        <span class="repere">Mes accords</span>
        <div class="ligne-suite">
          <Switch
            label="Relais par un confrère"
            hint="Vaut pour les courses prises par téléphone avec votre chauffeur."
            on={c.relayApproved}
            onChange={(relayApproved) => save({ relayApproved })}
          />
          <Switch
            label="Lieux à voir"
            hint="Quelques points de votre route sont envoyés à Wikipédia, sans votre nom."
            on={c.consents.sights}
            onChange={(sights) => save({ sights })}
          />
          <Switch
            label="Avantages des commerces"
            hint="Calculés sur votre lieu d’arrivée. Aucun commerce ne reçoit votre identité."
            on={c.consents.offers}
            onChange={(offers) => save({ offers })}
          />
        </div>
      </div>
    </>
  );
}

function Identity({ open, onClose }: { open: boolean; onClose: () => void }) {
  const m = me.value;
  const [f, setF] = useState({ firstName: m?.firstName ?? '', lastName: m?.lastName ?? '', phone: phone(m?.phone ?? '') });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Identité et téléphone"
      footer={
        <Button
          onClick={async () => {
            await call('me.update', f);
            await loadMe();
            onClose();
          }}
        >
          Enregistrer
        </Button>
      }
    >
      <div class="pile pile-5">
        <Field label="Prénom" value={f.firstName} onInput={(firstName) => setF({ ...f, firstName })} autoComplete="given-name" />
        <Field label="Nom" value={f.lastName} onInput={(lastName) => setF({ ...f, lastName })} autoComplete="family-name" />
        <Field label="Téléphone" type="tel" value={f.phone} onInput={(p) => setF({ ...f, phone: p })} autoComplete="tel" />
      </div>
    </Sheet>
  );
}

/** Mode connecté : le changement déconnecte les autres téléphones du compte. */
function PasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  useEffect(() => {
    setCurrent('');
    setNext('');
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Mot de passe"
      footer={
        <Button
          onClick={async () => {
            await call('me.password', { current, next });
            toast('Le mot de passe est changé. Vos autres appareils sont déconnectés.');
            onClose();
          }}
        >
          Changer le mot de passe
        </Button>
      }
    >
      <div class="pile pile-5">
        <Field label="Mot de passe actuel" type="password" value={current} onInput={setCurrent} autoComplete="current-password" />
        <Field
          label="Nouveau mot de passe"
          type="password"
          value={next}
          onInput={setNext}
          autoComplete="new-password"
          hint="Dix caractères au moins"
        />
      </div>
    </Sheet>
  );
}

function ServerSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [address, setAddress] = useState(server.value ?? '');
  const [wrong, setWrong] = useState<string | null>(null);
  const connect = async () => {
    const base = address.trim().replace(/\/+$/, '');
    if (!/^https:\/\/|^http:\/\/(localhost|127\.)/.test(base)) return setWrong('L’adresse doit commencer par https://');
    try {
      const answer = await fetch(`${base}/v1/health`, { signal: AbortSignal.timeout(6_000) });
      const body = await answer.json();
      if (body?.app !== 'robert') throw new Error();
      setServer(base);
    } catch {
      setWrong(`Aucun serveur ${NAME} ne répond à cette adresse.`);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Serveur"
      footer={
        <div class="pile pile-2">
          <Button onClick={connect} disabled={!address.trim()}>
            Se connecter à ce serveur
          </Button>
          {server.value && (
            <Button kind="calme" onClick={() => setServer(null)}>
              Revenir au mode autonome
            </Button>
          )}
        </div>
      }
    >
      <div class="pile pile-5">
        <p class="doux">
          Sans serveur, ce téléphone fait tout lui-même : les comptes, les courses et les factures y restent, et deux personnes
          échangent par liens. Avec un serveur, tous les téléphones partagent les mêmes courses en direct.
        </p>
        <Field
          label="Adresse"
          type="url"
          value={address}
          onInput={setAddress}
          placeholder="https://robert.exemple.fr"
          autoCapitalize="none"
          error={wrong}
        />
        <Notice icon="info">
          <span class="petit">Le guide d’installation du serveur est dans le dépôt, fichier docs/DEPLOYMENT.md.</span>
        </Notice>
      </div>
    </Sheet>
  );
}

function Backup() {
  return (
    <>
      <Row
        icon="download"
        title="Sauvegarder ce téléphone"
        text="Un fichier avec tous les comptes et toutes les courses"
        onClick={() =>
          saveFile(
            `robert-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`,
            'application/json',
            localPlatform().backup(),
          )
        }
      />
      <Restore />
    </>
  );
}

export function Privacy() {
  const local = mode.value === 'local';
  return (
    <Screen cap="Confidentialité" parent="compte" right={<span />} title="Ce que deviennent vos données">
      <div class="section pile pile-5">
        <p>
          {local
            ? 'Tout est enregistré dans ce téléphone et n’en sort pas, sauf les demandes ci-dessous.'
            : `Vos données sont enregistrées sur le serveur ${NAME} que vous avez choisi.`}
        </p>
        <div>
          <h2 class="fort">Adresses et itinéraires</h2>
          <p class="doux">
            Le texte cherché et les points de départ et d’arrivée sont envoyés à la Géoplateforme de l’IGN, un service public
            français, sans votre nom.
          </p>
        </div>
        <div>
          <h2 class="fort">Fond de carte</h2>
          <p class="doux">
            Les images de la carte viennent d’OpenFreeMap, qui voit donc la zone affichée. Les données sont celles
            d’OpenStreetMap.
          </p>
        </div>
        <div>
          <h2 class="fort">Position</h2>
          <p class="doux">
            Celle du client n’est lue que s’il touche « Ma position ». Celle du chauffeur est partagée pendant l’approche et la
            course, puis effacée.
          </p>
        </div>
        <div>
          <h2 class="fort">Téléphones</h2>
          <p class="doux">Client et chauffeur voient leurs numéros une fois la course confirmée, jusqu’au lendemain.</p>
        </div>
        <div>
          <h2 class="fort">Vos droits</h2>
          <p class="doux">
            Vous pouvez télécharger vos données ou supprimer votre compte depuis l’écran précédent, sans justification.
          </p>
        </div>
      </div>
    </Screen>
  );
}
