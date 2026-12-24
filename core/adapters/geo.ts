import type { Geo } from '../ports.ts';
import { withBackup } from './backup.ts';
import { makeGeo, orRough } from './geoplateforme.ts';
import { osrm } from './osrm.ts';
import { photon } from './photon.ts';

/**
 * Adresses et itinéraires de l'application : la Géoplateforme d'abord, un second service public quand elle tarde ou échoue,
 * et une distance estimée, annoncée comme telle, quand aucun ne répond.
 */
export const publicGeo = (base?: string, warn: (what: string, error: unknown) => void = () => undefined): Geo =>
  orRough(withBackup(makeGeo(base), base ? {} : { ...photon, ...osrm }, warn), (error) => warn('itinéraire estimé', error));
