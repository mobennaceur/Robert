import { useEffect, useState } from 'preact/hooks';
import { unpack } from '../../../core/domain/links.ts';
import { openAnswer, openRequest } from '../../../core/local/links.ts';
import { NAME } from '../../design/brand.tsx';
import { Button, Loading, Notice, toast } from '../../design/ui.tsx';
import { copy } from '../../platform/native.ts';
import { enter, known, localPlatform, mode, refresh } from '../../platform/session.ts';
import { go } from '../../router.ts';
import { Screen } from '../common/screen.tsx';

/** Demande ou réponse reçue par message. Elle s'ouvre dans le téléphone qui porte le bon compte. */
export function LinkPage({ kind, code }: { kind: 'd' | 'r'; code: string }) {
  const [state, setState] = useState<'wait' | 'elsewhere' | { message: string }>('wait');
  useEffect(() => {
    const open = async () => {
      if (mode.value === 'remote')
        return setState({ message: 'Ce lien vient d’un téléphone autonome. Il s’ouvre dans l’application sans serveur.' });
      const link = await unpack(code);
      if (!link) return setState({ message: 'Ce lien est incomplet. Demandez à votre correspondant de le renvoyer.' });
      const { platform } = localPlatform();
      if (kind === 'd') {
        const driver = known.value.find((k) => k.id === link.content.to && k.roles.includes('driver'));
        if (!driver) return setState('elsewhere');
        await enter(driver.id, 'driver');
        await openRequest(platform, driver.id, code);
        refresh();
        return go('demandes', true);
      }
      const ride = await platform.work(null, (ctx) => ctx.tx.get('ride', link.content.id));
      if (!ride) return setState('elsewhere');
      const { rideId, accepted } = await openAnswer(platform, code);
      await enter(ride.clientId, 'client');
      toast(accepted ? 'Votre course est confirmée.' : 'Ce chauffeur n’est pas disponible.');
      go(`trajet/${rideId}`, true);
    };
    open().catch((e) => setState({ message: e.message ?? 'Ce lien ne s’ouvre pas.' }));
  }, [code]);
  const what = kind === 'd' ? 'cette demande' : 'cette réponse';
  return (
    <Screen
      cap={kind === 'd' ? 'Demande' : 'Réponse'}
      right={<span />}
      title={state === 'wait' ? 'Ouverture du lien' : state === 'elsewhere' ? 'Ouvrez-le dans l’application' : 'Lien non reconnu'}
    >
      {state === 'wait' ? (
        <Loading />
      ) : state === 'elsewhere' ? (
        <div class="section pile pile-5">
          <p>
            {kind === 'd'
              ? 'Le compte du chauffeur n’est pas dans ce navigateur.'
              : 'La demande n’a pas été faite dans ce navigateur.'}{' '}
            Si {NAME} est installé sur votre écran d’accueil, copiez le lien, ouvrez l’application, puis touchez « Coller le lien
            reçu ».
          </p>
          <Button
            icon="link"
            onClick={async () => {
              await copy(location.href);
              toast('Le lien est copié. Ouvrez maintenant l’application.');
            }}
          >
            Copier le lien
          </Button>
          <Notice>
            <span class="petit">
              Sur iPhone, une application installée et Safari ne partagent pas leurs données. C’est pourquoi {what} doit passer
              par un copier-coller.
            </span>
          </Notice>
        </div>
      ) : (
        <div class="section pile pile-5">
          <p>{state.message}</p>
          <Button href="#/">Ouvrir {NAME}</Button>
        </div>
      )}
    </Screen>
  );
}
