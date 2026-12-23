import { useState } from 'preact/hooks';
import { NAME } from '../../design/brand.tsx';
import { Button, Field, Loading, Notice } from '../../design/ui.tsx';
import { euros } from '../../format.ts';
import { call, useData } from '../../platform/session.ts';
import { pocket } from '../../platform/storage.ts';
import { Screen } from '../common/screen.tsx';

/** Caisse d'un commerce partenaire : il saisit le code du client et déduit lui-même l'avantage. */
export function ShopPage({ id }: { id: string }) {
  const { data: shop, error } = useData('partner.public', { id });
  const [pin, setPin] = useState(pocket.get(`shop.${id}`) ?? '');
  const [code, setCode] = useState('');
  const [done, setDone] = useState<{ contribution: number; text: string } | null>(null);
  if (!shop)
    return (
      <Screen cap="Commerce" right={<span />}>
        {error ? <p class="vide">{error.message}</p> : <Loading />}
      </Screen>
    );
  const check = async () => {
    const r = await call('partner.validate', { id, pin: pin.trim(), code: code.trim() });
    pocket.set(`shop.${id}`, pin.trim());
    setDone(r);
    setCode('');
  };
  return (
    <Screen cap="Commerce" right={<span />} title={shop.name} sub={shop.text}>
      <div class="section pile pile-5">
        {done && (
          <div class="bloc" role="status">
            <div class="t3">Code accepté</div>
            <p style={{ marginTop: 6 }}>
              {done.contribution ? `Déduisez ${euros(done.contribution, { round: true })} de l’addition.` : done.text}
            </p>
          </div>
        )}
        <Field
          label="Code du client"
          value={code}
          onInput={setCode}
          inputMode="numeric"
          maxLength={6}
          placeholder="6 chiffres"
          autoComplete="off"
        />
        <Field
          label="Code du commerce"
          type="password"
          value={pin}
          onInput={setPin}
          inputMode="numeric"
          autoComplete="off"
          hint={`Remis par ${NAME}, retenu sur cet appareil.`}
        />
        <Button disabled={!/^\d{6}$/.test(code.trim()) || pin.trim().length < 6} onClick={check}>
          Valider la visite
        </Button>
        <Notice>
          <span class="petit">
            Chaque code sert une fois. Vous ne voyez ni le nom ni le trajet du client. Les frais de visite de 2 € HT ne sont pas
            facturés pendant l’essai.
          </span>
        </Notice>
      </div>
    </Screen>
  );
}
