import { useEffect, useState } from 'preact/hooks';
import { Button, Choice, Field, Notice, toastError } from '../../design/ui.tsx';
import { call, enter, mode, setSpace } from '../../platform/session.ts';
import { pocket } from '../../platform/storage.ts';
import { Screen } from './screen.tsx';

type Failure = { field?: string; message: string } | null;

export function SignUp({ role }: { role: 'client' | 'chauffeur' }) {
  const driver = role === 'chauffeur';
  const [kind, setKind] = useState<'person' | 'company'>('person');
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', email: '', password: '', company: '', siren: '' });
  const [wrong, setWrong] = useState<Failure>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const error = (k: string) => (wrong?.field === k ? wrong.message : null);
  const remote = mode.value === 'remote';
  const company = !driver && kind === 'company';
  useEffect(() => setSpace(driver ? 'driver' : 'client'), [driver]);

  const submit = async (e: Event) => {
    e.preventDefault();
    setWrong(null);
    try {
      const invitedBy = pocket.get('invite') ?? undefined;
      const made = await call('account.register', {
        firstName: f.firstName,
        lastName: f.lastName,
        phone: f.phone,
        email: f.email || undefined,
        password: remote ? f.password : undefined,
        kind: driver ? 'driver' : kind,
        company: company ? f.company : undefined,
        siren: company ? f.siren : undefined,
        invitedBy: driver ? undefined : invitedBy,
        device: navigator.userAgent.slice(0, 100),
      });
      await enter(made.accountId, driver ? 'driver' : 'client', { token: made.token, to: driver ? 'dossier' : 'reserver' });
    } catch (e) {
      const known = e as { field?: string; message: string; code?: string };
      if (known.field) setWrong(known);
      else toastError(e);
    }
  };

  return (
    <Screen
      cap="Inscription"
      parent=""
      right={<span />}
      title={driver ? 'Vos clients restent les vôtres' : 'Faisons connaissance'}
      sub={
        driver
          ? 'Chaque client que vous amenez vous reste attaché, même quand un confrère vous remplace.'
          : 'Votre chauffeur a besoin de savoir qui il vient chercher et comment vous joindre.'
      }
    >
      <form class="pile pile-5 section" onSubmit={submit} noValidate>
        {!driver && (
          <Choice
            label="Type de compte"
            value={kind}
            onChange={setKind}
            options={[
              ['person', 'Pour moi'],
              ['company', 'Pour une entreprise'],
            ]}
          />
        )}
        {company && (
          <>
            <Field
              label="Raison sociale"
              value={f.company}
              onInput={set('company')}
              autoComplete="organization"
              error={error('company')}
            />
            <Field
              label="SIREN"
              value={f.siren}
              onInput={set('siren')}
              inputMode="numeric"
              placeholder="9 chiffres"
              error={error('siren')}
            />
          </>
        )}
        <div class="paire">
          <Field
            label="Prénom"
            value={f.firstName}
            onInput={set('firstName')}
            autoComplete="given-name"
            error={error('firstName')}
          />
          <Field label="Nom" value={f.lastName} onInput={set('lastName')} autoComplete="family-name" error={error('lastName')} />
        </div>
        <Field
          label="Téléphone"
          type="tel"
          value={f.phone}
          onInput={set('phone')}
          autoComplete="tel"
          error={error('phone')}
          hint={
            driver
              ? 'Vos clients l’obtiennent quand une course est confirmée.'
              : 'Transmis au chauffeur quand la course est confirmée, masqué le lendemain.'
          }
        />
        {(remote || company) && (
          <Field
            label="Adresse e-mail"
            type="email"
            value={f.email}
            onInput={set('email')}
            autoComplete="email"
            autoCapitalize="none"
            error={error('email')}
          />
        )}
        {remote && (
          <Field
            label="Mot de passe"
            type="password"
            value={f.password}
            onInput={set('password')}
            autoComplete="new-password"
            error={error('password')}
            hint="10 caractères au moins."
          />
        )}
        <Button type="submit">{driver ? 'Créer mon espace chauffeur' : 'Continuer'}</Button>
        {!remote && (
          <Notice icon="shield">
            <span class="petit doux">
              Ces informations restent dans ce téléphone. Aucun serveur ne les reçoit, et il n’y a pas de mot de passe à retenir.
            </span>
          </Notice>
        )}
      </form>
    </Screen>
  );
}

export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const submit = async (e: Event) => {
    e.preventDefault();
    try {
      const made = await call('session.open', { email, password, device: navigator.userAgent.slice(0, 100) });
      await enter(made.accountId, 'client', { token: made.token, to: '' });
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <Screen cap="Connexion" parent="" right={<span />} title="Content de vous revoir">
      <form class="pile pile-5 section" onSubmit={submit} noValidate>
        <Field
          label="Adresse e-mail"
          type="email"
          value={email}
          onInput={setEmail}
          autoComplete="username"
          autoCapitalize="none"
        />
        <Field label="Mot de passe" type="password" value={password} onInput={setPassword} autoComplete="current-password" />
        <Button type="submit">Se connecter</Button>
        <p class="petit doux">Mot de passe oublié ? La personne qui gère ce serveur peut vous en donner un nouveau.</p>
      </form>
    </Screen>
  );
}
