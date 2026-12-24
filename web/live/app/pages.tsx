import type { View } from '../state/app.ts';
import { role } from '../state/app.ts';
import { ClientGreen, DriverGreen, GreenMethod, RideCarbon } from './green.tsx';
import { LifeSheet } from './life.tsx';
import { RewardsMethod, RewardsSheet } from './rewards.tsx';
import { IncidentSheet, SafeMethod, SafeSheet, ShareSheet, SosSheet } from './safe.tsx';
import { ScoreMethod, ScoreSheet } from './score.tsx';
import { TrySheet } from './try.tsx';

/** Écrans des piliers, chargés à part : la carte s'ouvre sans les attendre. */
export function Page({ v }: { v: View }) {
  if (v.name === 'green') return role.value === 'client' ? <ClientGreen /> : <DriverGreen />;
  if (v.name === 'carbon') return <RideCarbon id={v.ride} />;
  if (v.name === 'score') return <ScoreSheet />;
  if (v.name === 'life') return <LifeSheet />;
  if (v.name === 'rewards') return <RewardsSheet />;
  if (v.name === 'safe') return <SafeSheet />;
  if (v.name === 'share') return <ShareSheet />;
  if (v.name === 'sos') return <SosSheet />;
  if (v.name === 'incident') return <IncidentSheet key={v.id ?? 'neuf'} ride={v.ride} id={v.id} />;
  if (v.name === 'try') return <TrySheet />;
  if (v.name === 'method')
    return { green: <GreenMethod />, score: <ScoreMethod />, safe: <SafeMethod />, rewards: <RewardsMethod /> }[v.of];
  return null;
}
