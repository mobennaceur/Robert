import { useEffect, useState } from 'preact/hooks';
import type { RideView } from '../../../core/api/lib.ts';
import { answerLink } from '../../../core/local/links.ts';
import { Button, toast } from '../../design/ui.tsx';
import { when } from '../../format.ts';
import { share, smsLink, whatsappLink } from '../../platform/native.ts';
import { accountId, localPlatform } from '../../platform/session.ts';
import { linkTo } from '../../router.ts';

/** Réponse à renvoyer au client quand les deux téléphones échangent par message. */
export function AnswerPanel({ ride: r }: { ride: RideView }) {
  const [out, setOut] = useState<Awaited<ReturnType<typeof answerLink>> | null>(null);
  useEffect(() => {
    if (!['confirmed', 'cancelled'].includes(r.status)) return;
    answerLink(localPlatform().platform, accountId.value as string, r.id)
      .then(setOut)
      .catch(() => setOut(null));
  }, [r.id, r.status]);
  if (!out) return null;
  const text = out.accepted
    ? `Bonjour, je confirme votre course ${when(r.pickupAt).toLowerCase()}. Ouvrez ce lien pour l’enregistrer :`
    : 'Bonjour, je ne suis pas disponible pour cette course. Ouvrez ce lien pour choisir une autre solution :';
  const url = linkTo(`r/${out.link}`);
  const full = `${text}\n${url}`;
  return (
    <div class="section pile">
      <Button icon="message" href={smsLink(out.phone, full)}>
        Répondre par SMS à {out.client.split(' ')[0]}
      </Button>
      <div class="paire">
        <Button kind="calme" href={whatsappLink(out.phone, full)}>
          WhatsApp
        </Button>
        <Button kind="calme" icon="share" onClick={async () => (await share({ text, url })) && toast('La réponse est copiée.')}>
          Autre
        </Button>
      </div>
    </div>
  );
}
