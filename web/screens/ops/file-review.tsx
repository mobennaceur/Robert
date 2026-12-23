import { useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import { documentLabel } from '../../../core/domain/compliance.ts';
import { Button, Field, Loading, Notice, Sheet, toast } from '../../design/ui.tsx';
import { phone, plainDate } from '../../format.ts';
import { call, useData } from '../../platform/session.ts';
import { Screen } from '../common/screen.tsx';
import { Group, STATE } from './pilotage.tsx';

type Doc = Output<'ops.driver'>['documents'][number];
const FORMS: Record<string, string> = { company: 'Société', sole: 'Entrepreneur individuel', micro: 'Micro-entrepreneur' };

/** Vérification d'un dossier, pièce par pièce, par une personne. */
export function FileReview({ id }: { id: string }) {
  const { data, error } = useData('ops.driver', { id });
  const [reject, setReject] = useState<Doc | null>(null);
  const [reason, setReason] = useState('');
  const [suspend, setSuspend] = useState(false);
  if (!data)
    return (
      <Screen cap="Dossier" parent="pilotage" right={<span />}>
        {error ? <p class="vide">{error.message}</p> : <Loading />}
      </Screen>
    );
  const { driver: d, contact, vehicle, documents, missing } = data;
  const facts: [string, string][] = [
    ['Téléphone', phone(contact.phone)],
    ['Entreprise', `${d.legalName || 'Non renseignée'}, ${FORMS[d.legalForm]}`],
    ['SIREN', d.siren || 'Non renseigné'],
    ['Carte professionnelle', d.vtcCard || 'Non renseignée'],
    ['Registre VTC', d.registryNumber || 'Non renseigné'],
    ['TVA', d.vatRegime === 'exempt' ? 'En franchise' : 'Redevable, 10 %'],
    ['Véhicule', vehicle ? `${vehicle.make} ${vehicle.model}, ${vehicle.plate}, ${vehicle.seats} places` : 'Non renseigné'],
  ];
  return (
    <Screen
      cap="Dossier"
      parent="pilotage"
      right={<span />}
      title={contact.name}
      sub={`${STATE[d.status] ?? d.status}${contact.fictional ? ', compte fictif' : ''}${d.statusReason ? `. ${d.statusReason}` : ''}`}
    >
      <dl class="section ligne-suite">
        {facts.map(([k, v]) => (
          <div key={k} class="rang entre" style={{ minHeight: 44 }}>
            <dt class="doux">{k}</dt>
            <dd style={{ textAlign: 'right' }}>{v}</dd>
          </div>
        ))}
      </dl>
      <div class="section">
        <Group title="Pièces">
          <div class="pile pile-5">
            {documents.map((f) => (
              <div key={f.id} class="bloc">
                <div class="rang entre">
                  <b class="fort">{documentLabel(f.kind)}</b>
                  <span class={`petit ${f.status === 'accepted' ? 'cyan' : f.status === 'rejected' ? 'danger' : 'orange'}`}>
                    {f.status === 'accepted' ? 'Acceptée' : f.status === 'rejected' ? 'Refusée' : 'À vérifier'}
                  </span>
                </div>
                <p class="petit doux" style={{ marginTop: 4 }}>
                  {[f.number && `N° ${f.number}`, f.expiresOn && `valable jusqu’au ${plainDate(f.expiresOn)}`, f.reason]
                    .filter(Boolean)
                    .join(', ') || 'Aucune information'}
                </p>
                {f.content?.startsWith('data:image') && (
                  <img src={f.content} alt={documentLabel(f.kind)} style={{ width: '100%', borderRadius: 16, marginTop: 12 }} />
                )}
                {f.content?.startsWith('data:application/pdf') && (
                  <p style={{ marginTop: 8 }}>
                    <a class="lien" href={f.content} download={f.fileName ?? 'piece.pdf'}>
                      Télécharger le PDF
                    </a>
                  </p>
                )}
                {!f.content && (
                  <p class="petit orange" style={{ marginTop: 6 }}>
                    Aucune photo jointe.
                  </p>
                )}
                <div class="paire" style={{ marginTop: 12 }}>
                  <Button
                    small
                    kind={f.status === 'accepted' ? 'calme' : undefined}
                    disabled={f.status === 'accepted'}
                    onClick={() => call('ops.document', { id: f.id, accept: true })}
                  >
                    Accepter
                  </Button>
                  <Button
                    small
                    kind="calme"
                    onClick={() => {
                      setReason('');
                      setReject(f);
                    }}
                  >
                    Refuser
                  </Button>
                </div>
              </div>
            ))}
            {missing.filter((m) => m.why === 'absent').length > 0 && (
              <Notice icon="alert">
                Il manque :{' '}
                {missing
                  .filter((m) => m.why === 'absent')
                  .map((m) => documentLabel(m.kind))
                  .join(', ')}
                .
              </Notice>
            )}
          </div>
        </Group>
      </div>
      <div class="section">
        {d.status === 'suspended' ? (
          <Button
            kind="calme"
            onClick={async () => {
              await call('ops.driverStatus', { id: d.id, status: 'submitted', reason: 'Suspension levée' });
              toast('Le compte est rétabli.');
            }}
          >
            Lever la suspension
          </Button>
        ) : (
          <Button
            kind="retire"
            onClick={() => {
              setReason('');
              setSuspend(true);
            }}
          >
            Suspendre ce chauffeur
          </Button>
        )}
      </div>
      <Sheet
        open={!!reject || suspend}
        onClose={() => {
          setReject(null);
          setSuspend(false);
        }}
        title={suspend ? 'Suspendre le compte' : 'Refuser la pièce'}
        footer={
          <Button
            disabled={!reason.trim()}
            onClick={async () => {
              if (reject) await call('ops.document', { id: reject.id, accept: false, reason });
              else await call('ops.driverStatus', { id: d.id, status: 'suspended', reason });
              setReject(null);
              setSuspend(false);
            }}
          >
            {suspend ? 'Suspendre' : 'Refuser et prévenir le chauffeur'}
          </Button>
        }
      >
        <div class="pile pile-5">
          <Field
            label="Motif, transmis au chauffeur"
            lines
            value={reason}
            onInput={setReason}
            maxLength={200}
            placeholder={suspend ? 'Assurance résiliée' : 'Photo illisible'}
          />
          {suspend && <Notice icon="alert">Ses courses confirmées repartent aussitôt vers un autre chauffeur.</Notice>}
        </div>
      </Sheet>
    </Screen>
  );
}
