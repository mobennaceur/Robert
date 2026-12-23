import { useEffect, useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import type { Address } from '../../../core/domain/geo.ts';
import { NAME } from '../../design/brand.tsx';
import { Button, Field, Notice, Row, Sheet, Switch, toast } from '../../design/ui.tsx';
import { place } from '../../format.ts';
import { copy } from '../../platform/native.ts';
import { call } from '../../platform/session.ts';
import { linkTo } from '../../router.ts';
import { AddressSheet } from '../common/address.tsx';

type Partner = Output<'ops.overview'>['partners'][number];
const CATEGORIES = [
  ['table', 'Restaurant ou café'],
  ['culture', 'Culture'],
  ['hotel', 'Hôtel'],
  ['shop', 'Boutique'],
  ['service', 'Service'],
] as const;

export function PartnerSheet({ partner: p, open, onClose }: { partner: Partner | null; open: boolean; onClose: () => void }) {
  const [f, setF] = useState({ name: '', text: '', contribution: '', minimum: '' });
  const [category, setCategory] = useState<(typeof CATEGORIES)[number][0]>('table');
  const [at, setAt] = useState<Address | null>(null);
  const [active, setActive] = useState(true);
  const [search, setSearch] = useState(false);
  const [made, setMade] = useState<{ id: string; pin: string } | null>(null);
  useEffect(() => {
    if (!open) return;
    setMade(null);
    setF({
      name: p?.name ?? '',
      text: p?.text ?? '',
      contribution: p ? String(p.contribution / 100) : '',
      minimum: p ? String(p.minimum / 100) : '',
    });
    setCategory((p?.category as 'table') ?? 'table');
    setAt(p ? { label: p.address, lat: p.lat, lon: p.lon } : null);
    setActive(p?.active ?? true);
  }, [open, p?.id]);
  const cents = (v: string) => Math.round(Number(v.replace(',', '.') || 0) * 100);
  const save = async () => {
    if (!at) return;
    const r = await call('ops.partner', {
      id: p?.id,
      name: f.name,
      category,
      address: at.label,
      lat: at.lat,
      lon: at.lon,
      text: f.text,
      contribution: cents(f.contribution),
      minimum: cents(f.minimum),
      active,
    });
    if (r.pin) setMade({ id: r.id, pin: r.pin });
    else onClose();
  };
  const url = made ? linkTo(`commerce/${made.id}`) : p ? linkTo(`commerce/${p.id}`) : '';
  if (made)
    return (
      <Sheet open={open} onClose={onClose} title="À remettre au commerce">
        <div class="pile pile-5">
          <p>
            Code personnel : <b class="chiffres t3">{made.pin}</b>
          </p>
          <p class="doux">Notez-le maintenant, il ne sera plus affiché. Le commerce en a besoin une fois par appareil.</p>
          <Button
            icon="link"
            onClick={async () => {
              await copy(url);
              toast('L’adresse est copiée.');
            }}
          >
            Copier l’adresse de sa page
          </Button>
        </div>
      </Sheet>
    );
  return (
    <>
      <Sheet
        open={open && !search}
        onClose={onClose}
        title={p ? p.name : 'Nouveau commerce'}
        footer={
          <Button disabled={!at || !f.name.trim() || !f.text.trim()} onClick={save}>
            Enregistrer
          </Button>
        }
      >
        <div class="pile pile-5">
          <Field label="Nom" value={f.name} onInput={(name) => setF({ ...f, name })} maxLength={80} />
          <Field label="Activité" value={category} onInput={(v) => setCategory(v as typeof category)} options={CATEGORIES} />
          <Row
            icon="pin"
            title={at ? place(at.label) : 'Adresse du commerce'}
            text="Affiché aux clients déposés à moins de 1,5 km"
            onClick={() => setSearch(true)}
          />
          <Field
            label="Avantage"
            value={f.text}
            onInput={(text) => setF({ ...f, text })}
            placeholder="5 € déduits dès 40 € d’achat"
            maxLength={160}
          />
          <div class="paire">
            <Field
              label="Montant déduit, €"
              value={f.contribution}
              onInput={(contribution) => setF({ ...f, contribution })}
              inputMode="decimal"
            />
            <Field
              label="Achat minimal, €"
              value={f.minimum}
              onInput={(minimum) => setF({ ...f, minimum })}
              inputMode="decimal"
            />
          </div>
          <Switch label="Visible des clients" on={active} onChange={setActive} />
          <Notice>
            <span class="petit">
              Le commerce déduit l’avantage de l’addition. {NAME} n’encaisse et ne reverse rien au client.
            </span>
          </Notice>
          {p && (
            <Button
              kind="calme"
              icon="link"
              onClick={async () => {
                await copy(url);
                toast('L’adresse est copiée.');
              }}
            >
              Copier l’adresse de sa page
            </Button>
          )}
        </div>
      </Sheet>
      <AddressSheet open={search} title="Adresse du commerce" onClose={() => setSearch(false)} onPick={setAt} />
    </>
  );
}
