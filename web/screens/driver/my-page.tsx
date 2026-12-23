import { useEffect, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import { cardLink } from '../../../core/local/links.ts';
import { NAME } from '../../design/brand.tsx';
import { Button, Notice, toast } from '../../design/ui.tsx';
import { copy, saveFile, share } from '../../platform/native.ts';
import { accountId, localPlatform, me, mode } from '../../platform/session.ts';
import { linkTo } from '../../router.ts';
import { Screen } from '../common/screen.tsx';

/** Code à présenter à bord. En mode autonome il contient la carte du chauffeur ; avec un serveur, une adresse courte. */
export function MyPage() {
  const d = me.value?.driver;
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!d) return;
    if (mode.value === 'remote') setUrl(linkTo(`c/${d.slug}`));
    else
      cardLink(localPlatform().platform, accountId.value as string)
        .then((l) => setUrl(linkTo(`c/${l}`)))
        .catch((e) => setError(e.message));
  }, [d?.slug]);
  if (error)
    return (
      <Screen cap="Ma page" parent="agenda" right={<span />} title="Presque prêt">
        <p class="vide">{error}</p>
        <Button href="#/dossier">Compléter mon dossier</Button>
      </Screen>
    );
  if (!url || !d)
    return (
      <Screen cap="Ma page" parent="agenda" right={<span />}>
        {null}
      </Screen>
    );
  const qr = qrcode(0, url.length > 700 ? 'L' : 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><path fill="#fff" d="M-2-2H${n + 2}V${n + 2}H-2z"/><path fill="#0D1022" d="${path}"/></svg>`;
  const text = `Réservez votre prochain trajet avec ${d.name} :`;
  return (
    <Screen
      cap="Ma page"
      parent="agenda"
      right={<span />}
      title="Faites scanner ce code"
      sub="Votre passager réserve sur une page web, sans rien installer. Dès sa première course, il rejoint votre clientèle."
    >
      <div class="code-qr section" style={{ marginTop: 22 }}>
        <div
          style={{ width: 'min(100%, 300px)' }}
          role="img"
          aria-label="Code à scanner"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <b class="fort" style={{ marginTop: 10 }}>
          {d.name}
        </b>
      </div>
      <div class="section pile">
        <Button icon="share" onClick={async () => (await share({ title: d.name, text, url })) && toast('Le lien est copié.')}>
          Envoyer mon lien
        </Button>
        <div class="paire">
          <Button
            kind="calme"
            icon="link"
            onClick={async () => {
              await copy(url);
              toast('Le lien est copié.');
            }}
          >
            Copier
          </Button>
          <Button kind="calme" icon="download" onClick={() => saveFile('mon-code-robert.svg', 'image/svg+xml', svg)}>
            Imprimer
          </Button>
        </div>
        <Button kind="calme" href={url.replace(/^.*#/, '#')}>
          Voir ce que voit le client
        </Button>
      </div>
      <div class="section">
        <Notice icon="alert">
          <span class="petit">
            Ne présentez pas ce code à un passager envoyé par une autre application : ses conditions peuvent l’interdire et votre
            compte y serait menacé.
          </span>
        </Notice>
        {mode.value === 'remote' && (
          <p class="doux" style={{ marginTop: 14 }}>
            Votre adresse {NAME}, à donner à un confrère : <b>{d.slug}</b>
          </p>
        )}
        {mode.value === 'local' && (
          <p class="petit doux" style={{ marginTop: 14 }}>
            Sans serveur, le code contient votre fiche et vos prix. Refaites-le si vous changez de voiture ou de tarif.
          </p>
        )}
      </div>
    </Screen>
  );
}
