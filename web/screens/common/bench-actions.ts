import {
  acceptFile,
  advanceAsPeer,
  answerAsPeers,
  demo,
  fictionalCompany,
  fictionalDriver,
  fictionalPartner,
  type Role,
  simulatePosition,
} from '../../../core/local/bench.ts';
import { localPlatform, quietly } from '../../platform/session.ts';

/** Actions du banc d'essai. Ce fichier et le parcours fictif ne sont chargés qu'à la demande. */
export const prepareDemo = (progress: (done: number, total: number) => void): Promise<Role[]> => {
  const { platform, clock } = localPlatform();
  return quietly(() => demo(platform, clock, progress));
};
const on = () => localPlatform().platform;
export const addPeer = () => quietly(() => fictionalDriver(on()));
export const addCompany = () => quietly(() => fictionalCompany(on()));
export const addShop = (near: { label: string; lat: number; lon: number }) => quietly(() => fictionalPartner(on(), near));
export const answerPeers = (accept: boolean, rideId: string) => answerAsPeers(on(), accept, rideId);
export const advancePeer = (rideId: string) => advanceAsPeer(on(), rideId);
export const passFile = (driverId: string) => acceptFile(on(), driverId);

/** Déplace la voiture fictive le long de son tracé, une position par seconde. Renvoie de quoi l'arrêter. */
export function drive(rideId: string, seconds = 24): () => void {
  let done = 0;
  const timer = setInterval(() => {
    done++;
    simulatePosition(on(), rideId, done / seconds).catch(() => clearInterval(timer));
    if (done >= seconds) clearInterval(timer);
  }, 1_000);
  return () => clearInterval(timer);
}
