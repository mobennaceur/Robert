import { useEffect, useState } from 'preact/hooks';
import type { RideView } from '../../../core/api/lib.ts';
import { finishRemote, requestLink } from '../../../core/local/links.ts';
import { Button, Notice, toast } from '../../design/ui.tsx';
import { place, when } from '../../format.ts';
import { share, smsLink, whatsappLink } from '../../platform/native.ts';
import { accountId, localPlatform, now, refresh } from '../../platform/session.ts';
import { linkTo } from '../../router.ts';
import { PasteLink } from '../public/paste.tsx';

/** Sans serveur, la demande et la réponse voyagent par message entre les deux téléphones. */
export function RemoteRequest({ ride: r }: { ride: RideView }) {
  const [out, setOut] = useState<{ text: string; url: string; phone: string | null; driver: string } | null>(null);
  useEffect(() => {
    if (r.status !== 'requested') return;
    requestLink(localPlatform().platform, accountId.value as string, r.id)
      .then((l) =>
        setOut({
          phone: l.phone,
          driver: l.driver,
          url: linkTo(`d/${l.link}`),
          text: `Bonjour, je souhaite réserver une course ${when(r.pickupAt).toLowerCase()}, de ${place(r.from.label)} à ${place(r.to.label)}. Voici ma demande :`,
        }),
      )
      .catch(() => setOut(null));
  }, [r.id, r.status]);
  if (r.status === 'requested' && out) {
    const full = `${out.text}\n${out.url}`;
    return (
      <div class="section pile">
        <Button icon="message" href={smsLink(out.phone, full)}>
          Envoyer par SMS à {out.driver.split(' ')[0]}
        </Button>
        <div class="paire">
          <Button kind="calme" href={whatsappLink(out.phone, full)}>
            WhatsApp
          </Button>
          <Button
            kind="calme"
            icon="share"
            onClick={async () => (await share({ text: out.text, url: out.url })) && toast('Le message est copié.')}
          >
            Autre
          </Button>
        </div>
        <Notice>
          <span class="petit">
            Quand {out.driver.split(' ')[0]} accepte, il vous renvoie un lien. Ouvrez-le sur ce téléphone pour confirmer la
            course.
          </span>
        </Notice>
        <PasteLink label="Coller la réponse reçue" />
      </div>
    );
  }
  if (r.status === 'confirmed' && r.pickupAt < now())
    return (
      <div class="section">
        <Button
          icon="check"
          onClick={async () => {
            await finishRemote(localPlatform().platform, accountId.value as string, r.id);
            refresh();
          }}
        >
          La course a eu lieu
        </Button>
      </div>
    );
  return null;
}
