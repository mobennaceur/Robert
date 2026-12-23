import { useEffect, useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import { DOCUMENTS, type DocumentKind, documentLabel } from '../../../core/domain/compliance.ts';
import type { Address } from '../../../core/domain/geo.ts';
import { NAME } from '../../design/brand.tsx';
import { Icon } from '../../design/icons.tsx';
import { Button, Choice, Field, Loading, Notice, Row, run, Sheet, Stepper, toast } from '../../design/ui.tsx';
import { place, plainDate } from '../../format.ts';
import { shrink } from '../../platform/native.ts';
import { call, loadMe, mode, useData } from '../../platform/session.ts';
import { AddressSheet } from '../common/address.tsx';
import { Screen } from '../common/screen.tsx';

type File_ = Output<'driver.get'>;
const WHY: Record<string, string> = {
  absent: 'À fournir',
  pending: 'En cours de vérification',
  rejected: 'Refusée',
  expired: 'Périmée',
};

/** Dossier professionnel : ce que la loi demande avant la première course. */
export function DriverFile() {
  const { data } = useData('driver.get');
  const [edit, setEdit] = useState<'company' | 'vehicle' | null>(null);
  const [piece, setPiece] = useState<DocumentKind | null>(null);
  if (!data)
    return (
      <Screen cap="Dossier" parent="compte" right={<span />}>
        <Loading />
      </Screen>
    );
  const { driver: d, vehicle, documents, missing } = data;
  const company = !!(d.legalName && d.siren && d.vtcCard && d.registryNumber && d.address);
  const blocking = missing.filter((m) => m.why !== 'pending');
  const complete = company && !!vehicle && blocking.length === 0;
  const status = {
    draft: {
      title: 'Votre dossier',
      sub: d.statusReason
        ? `À corriger. ${d.statusReason}`
        : 'Ces pièces sont exigées par la loi avant la première mise en relation.',
    },
    submitted: { title: 'Dossier transmis', sub: 'Une personne vérifie chaque pièce. Vous êtes prévenu dès que c’est fait.' },
    verified: {
      title: 'Dossier accepté',
      sub: data.nextExpiry ? `Prochaine échéance le ${plainDate(data.nextExpiry)}.` : undefined,
    },
    suspended: { title: 'Compte suspendu', sub: d.statusReason ?? undefined },
    closed: { title: 'Compte fermé', sub: undefined },
  }[d.status as 'draft'];
  return (
    <Screen cap="Dossier" parent="compte" right={<span />} title={status.title} sub={status.sub}>
      <div class="section">
        <Step
          done={company}
          title="Entreprise"
          text={company ? `${d.legalName}, SIREN ${d.siren}` : 'Nom, SIREN, carte et registre'}
          onClick={() => setEdit('company')}
        />
        <Step
          done={!!vehicle}
          title="Véhicule"
          text={vehicle ? `${vehicle.make} ${vehicle.model}, ${vehicle.plate}` : 'Modèle, plaque et places'}
          onClick={() => setEdit('vehicle')}
        />
        {documents.map((f) => {
          const m = missing.find((x) => x.kind === f.kind);
          return (
            <Step
              key={f.kind}
              done={!m}
              bad={m?.why === 'rejected' || m?.why === 'expired'}
              title={documentLabel(f.kind)}
              text={
                m
                  ? `${WHY[m.why]}${f.reason ? ` : ${f.reason}` : ''}`
                  : f.expiresOn
                    ? `Valable jusqu’au ${plainDate(f.expiresOn)}`
                    : 'Acceptée'
              }
              onClick={() => setPiece(f.kind)}
            />
          );
        })}
      </div>
      {d.status !== 'verified' && d.status !== 'suspended' && (
        <div class="section pile">
          <Button
            disabled={!complete}
            onClick={async () => {
              await call('driver.submit');
              await loadMe();
              toast('Votre dossier est transmis.');
            }}
          >
            {d.status === 'submitted'
              ? 'Transmettre à nouveau'
              : complete
                ? 'Transmettre mon dossier'
                : `Encore ${blocking.length + (company ? 0 : 1) + (vehicle ? 0 : 1)} étapes`}
          </Button>
          {mode.value === 'local' && (
            <>
              <Button
                kind="calme"
                icon="flask"
                onClick={async () => {
                  const { passFile } = await import('../common/bench-actions.ts');
                  await passFile(d.id);
                  await loadMe();
                  toast('Dossier accepté pour l’essai. Les pièces manquantes portent la mention ESSAI.');
                }}
              >
                Passer cette étape pour essayer
              </Button>
              <Notice>
                <span class="petit">
                  En mode autonome, vous vérifiez vous-même les pièces dans Compte, puis Pilotage. En service réel, c’est l’équipe
                  {NAME}.
                </span>
              </Notice>
            </>
          )}
        </div>
      )}
      <CompanySheet file={data} open={edit === 'company'} onClose={() => setEdit(null)} />
      <VehicleSheet file={data} open={edit === 'vehicle'} onClose={() => setEdit(null)} />
      <DocumentSheet file={data} kind={piece} onClose={() => setPiece(null)} />
    </Screen>
  );
}

const Step = (p: { done: boolean; bad?: boolean; title: string; text: string; onClick: () => void }) => (
  <button type="button" class="pas" onClick={p.onClick}>
    <span class={`rond${p.done ? ' fait' : p.bad ? ' faux' : ''}`}>
      {p.done ? <Icon name="check" size={17} /> : p.bad ? <Icon name="alert" size={16} /> : null}
    </span>
    <span>
      <span class="fort" style={{ display: 'block', fontSize: '1.02rem' }}>
        {p.title}
      </span>
      <span class={`petit ${p.bad ? 'danger' : 'doux'}`}>{p.text}</span>
    </span>
    <span class="faible">
      <Icon name="next" size={18} />
    </span>
  </button>
);

function CompanySheet({ file, open, onClose }: { file: File_; open: boolean; onClose: () => void }) {
  const d = file.driver;
  const [f, setF] = useState({
    displayName: d.displayName,
    legalName: d.legalName,
    siren: d.siren,
    vtcCard: d.vtcCard,
    registryNumber: d.registryNumber,
    address: d.address,
  });
  const [form, setForm] = useState(d.legalForm as 'company' | 'sole' | 'micro');
  const [vat, setVat] = useState(d.vatRegime as 'normal' | 'exempt');
  const [base, setBase] = useState<Address | null>(d.base);
  const [search, setSearch] = useState(false);
  const [wrong, setWrong] = useState<{ field?: string; message: string } | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const error = (k: string) => (wrong?.field === k ? wrong.message : null);
  const save = async () => {
    setWrong(null);
    const filled = Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim())) as Partial<typeof f>;
    try {
      await call('driver.save', { ...filled, legalForm: form, vatRegime: vat, base: base ?? undefined });
      await loadMe();
      onClose();
    } catch (e) {
      if ((e as { field?: string }).field) setWrong(e as { field?: string; message: string });
      else throw e;
    }
  };
  return (
    <>
      <Sheet open={open && !search} onClose={onClose} title="Entreprise" footer={<Button onClick={save}>Enregistrer</Button>}>
        <div class="pile pile-5">
          <Field
            label="Nom affiché aux clients"
            value={f.displayName}
            onInput={set('displayName')}
            maxLength={40}
            error={error('displayName')}
          />
          <Field label="Nom de l’entreprise" value={f.legalName} onInput={set('legalName')} error={error('legalName')} />
          <div class="champ">
            <span class="repere">Statut</span>
            <Choice
              label="Statut"
              value={form}
              onChange={setForm}
              options={[
                ['company', 'Société'],
                ['sole', 'EI'],
                ['micro', 'Micro'],
              ]}
            />
            {form === 'micro' && (
              <span class="aide">
                À partir de 2027, la plateforme devra prélever vos cotisations sociales. Ce prélèvement n’est pas encore pris en
                charge.
              </span>
            )}
          </div>
          <div class="champ">
            <span class="repere">TVA</span>
            <Choice
              label="TVA"
              value={vat}
              onChange={setVat}
              options={[
                ['normal', 'Redevable, 10 %'],
                ['exempt', 'En franchise'],
              ]}
            />
          </div>
          <Field
            label="SIREN"
            value={f.siren}
            onInput={set('siren')}
            inputMode="numeric"
            placeholder="9 chiffres"
            error={error('siren')}
          />
          <Field label="Carte professionnelle VTC" value={f.vtcCard} onInput={set('vtcCard')} error={error('vtcCard')} />
          <Field
            label="Numéro au registre des VTC"
            value={f.registryNumber}
            onInput={set('registryNumber')}
            placeholder="EVTC"
            error={error('registryNumber')}
            hint="L’inscription doit être à votre nom ou à celui de votre société. La louer à un tiers est interdit depuis juin 2026."
          />
          <Field label="Adresse de l’entreprise" value={f.address} onInput={set('address')} error={error('address')} />
          <Row
            icon="pin"
            title={base ? `Départ habituel : ${place(base.label)}` : 'D’où partez-vous le matin ?'}
            text="Sert à estimer la première approche de la journée"
            onClick={() => setSearch(true)}
          />
        </div>
      </Sheet>
      <AddressSheet open={search} title="Départ habituel" locate onClose={() => setSearch(false)} onPick={setBase} />
    </>
  );
}

function VehicleSheet({ file, open, onClose }: { file: File_; open: boolean; onClose: () => void }) {
  const v = file.vehicle;
  const [f, setF] = useState({ make: v?.make ?? '', model: v?.model ?? '', color: v?.color ?? '', plate: v?.plate ?? '' });
  const [energy, setEnergy] = useState((v?.energy ?? 'electric') as 'electric' | 'hybrid' | 'plugin' | 'thermal');
  const [seats, setSeats] = useState(v?.seats ?? 4);
  const [bags, setBags] = useState(v?.bags ?? 3);
  const set = (k: keyof typeof f) => (x: string) => setF((o) => ({ ...o, [k]: x }));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Véhicule"
      footer={
        <Button
          disabled={Object.values(f).some((x) => !x.trim())}
          onClick={async () => {
            await call('driver.vehicle', { ...f, energy, seats, bags });
            onClose();
          }}
        >
          Enregistrer
        </Button>
      }
    >
      <div class="pile pile-5">
        <div class="paire">
          <Field label="Marque" value={f.make} onInput={set('make')} />
          <Field label="Modèle" value={f.model} onInput={set('model')} />
        </div>
        <div class="paire">
          <Field label="Couleur" value={f.color} onInput={set('color')} placeholder="Noire" />
          <Field label="Plaque" value={f.plate} onInput={set('plate')} placeholder="AB-123-CD" autoCapitalize="characters" />
        </div>
        <Field
          label="Énergie"
          value={energy}
          onInput={(x) => setEnergy(x as typeof energy)}
          options={[
            ['electric', 'Électrique'],
            ['hybrid', 'Hybride'],
            ['plugin', 'Hybride rechargeable'],
            ['thermal', 'Essence ou diesel'],
          ]}
        />
        <div>
          <Stepper label="Places passagers" icon="seat" value={seats} min={1} max={8} onChange={setSeats} />
          <Stepper label="Bagages" icon="bag" value={bags} min={0} max={10} onChange={setBags} />
        </div>
      </div>
    </Sheet>
  );
}

function DocumentSheet({ file, kind, onClose }: { file: File_; kind: DocumentKind | null; onClose: () => void }) {
  const rule = DOCUMENTS.find((d) => d.kind === kind);
  const known = file.documents.find((d) => d.kind === kind);
  const [number, setNumber] = useState('');
  const [date, setDate] = useState('');
  const [image, setImage] = useState<{ name: string; content: string } | null>(null);
  useEffect(() => {
    setNumber(known?.number ?? '');
    setDate(known?.expiresOn ?? '');
    setImage(null);
  }, [kind]);
  const pick = (f: File | undefined) => f && run(async () => setImage({ name: f.name, content: await shrink(f) }));
  return (
    <Sheet
      open={!!kind}
      onClose={onClose}
      title={kind ? documentLabel(kind) : ''}
      footer={
        <Button
          disabled={(rule?.number && !number.trim()) || (rule?.expires && !date)}
          onClick={async () => {
            await call('driver.document', {
              kind: kind as DocumentKind,
              number: number || undefined,
              expiresOn: date || undefined,
              fileName: image?.name,
              content: image?.content,
            });
            await loadMe();
            onClose();
          }}
        >
          Enregistrer la pièce
        </Button>
      }
    >
      <div class="pile pile-5">
        {rule?.number && <Field label="Numéro" value={number} onInput={setNumber} />}
        {rule?.expires && <Field label="Fin de validité" type="date" value={date} onInput={setDate} />}
        <label class="ligne" style={{ cursor: 'pointer' }}>
          <Icon name="camera" />
          <span class="plein">
            <span class="fort" style={{ display: 'block' }}>
              {image ? 'Photo prête' : known?.fileName ? 'Remplacer la photo' : 'Prendre ou choisir une photo'}
            </span>
            <span class="petit doux">
              {image?.name ?? known?.fileName ?? 'Image ou PDF. La photo est réduite avant l’envoi.'}
            </span>
          </span>
          <input
            type="file"
            accept="image/*,application/pdf"
            class="sr"
            onChange={(e) => pick((e.target as HTMLInputElement).files?.[0])}
          />
        </label>
        {image?.content.startsWith('data:image') && (
          <img src={image.content} alt="Aperçu de la pièce" style={{ width: '100%', borderRadius: 18 }} />
        )}
        {file.driver.status === 'verified' && (
          <Notice icon="alert">
            Une pièce modifiée repasse en vérification. Vous ne recevez plus de demande jusqu’à son acceptation.
          </Notice>
        )}
      </div>
    </Sheet>
  );
}
