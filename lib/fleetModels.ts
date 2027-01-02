/**
 * 3D models for the fleet showcase.
 *
 * Make-and-model files come from Sketchfab under CC BY 4.0 or CC BY-SA 4.0, so the showcase shows each
 * author's credit and licence. They were cleaned up for the web (scenery removed, turned to face front,
 * real length, wheels on the ground, smaller textures, meshopt). They keep the makers' badges and are
 * shown for illustration only. Files live in FLEET_DIR, which is versioned because /models/* is cached
 * as immutable.
 */

import type { TurnInfo } from './turn';
import type { Car } from './types';

export interface ModelCredit {
  title: string;
  author: string;
  source: string;
  license: string;
  licenseUrl: string;
}

export interface ResolvedModel {
  src: string;
  credit: ModelCredit;
  /** True when the model is a stand-in, not the real make and model. */
  standIn: boolean;
  /** True when the model's "Paint" material should take the car's own color. */
  tint: boolean;
}

interface FleetModel {
  key: string;
  /** Lowercase words; a car matches when its name contains any of them. */
  match: string[];
  /** Lowercase words that rule a match out (a Corolla Cross is not the sedan). */
  exclude: string[];
  file: string;
  /** The body color is one material, so the car can take its own color. */
  repaint?: boolean;
  /** The color of a car that can't be repainted, as a name from PAINTS in lib/showroom.ts. */
  painted?: 'silver' | 'red' | 'black' | 'grey';
  credit: ModelCredit;
}

export const SAMPLE_CREDIT: ModelCredit = {
  title: 'CarConcept (glTF sample model)',
  author: 'Khronos Group',
  source: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
};

export const FLEET_DIR = '/models/fleet/v3';

export const FLEET_MODELS: FleetModel[] = [
  {
    key: 'camry',
    match: ['camry'],
    exclude: [],
    file: `${FLEET_DIR}/camry.glb`,
    painted: 'silver',
    credit: { title: 'Toyota Camry 2020', author: 'ItsDiyor', source: 'https://sketchfab.com/3d-models/toyota-camry-2020-236a5a6e2fa6420fbdf641f4800cd544', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  },
  {
    key: 'civic',
    match: ['civic'],
    exclude: [],
    file: `${FLEET_DIR}/civic.glb`,
    painted: 'silver',
    credit: { title: 'Honda Civic', author: 'ItsDiyor', source: 'https://sketchfab.com/3d-models/honda-civic-81317a396a1947d48fa17d1c1cb20108', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  },
  {
    key: 'corolla',
    match: ['corolla', 'altis'],
    exclude: ['cross'],
    file: `${FLEET_DIR}/corolla-clean.glb`,
    painted: 'red',
    credit: { title: 'Toyota Corolla E170 2017', author: 'Blender Boy', source: 'https://sketchfab.com/3d-models/toyota-corolla-e170-2017-d87af59849814c5cb35a0c233f2c2f19', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  },
  {
    key: 'fortuner',
    match: ['fortuner'],
    exclude: [],
    file: `${FLEET_DIR}/fortuner.glb`,
    repaint: true,
    credit: { title: 'Toyota Fortuner 2021', author: 'Asadawut.Kaewma', source: 'https://sketchfab.com/3d-models/toyota-fortuner-2021-a70b997f11b7482e9affbf318a508f85', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  },
  {
    key: 'hilux',
    match: ['hilux'],
    exclude: [],
    file: `${FLEET_DIR}/hilux.glb`,
    repaint: true,
    credit: { title: 'Toyota Hilux Revo Prerunner 2021', author: 'Asadawut.Kaewma', source: 'https://sketchfab.com/3d-models/toyota-hilux-revo-prerunner-2021-04ae6d8e07e84f55a9e1d7e3261be171', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  },
  {
    key: 'innova',
    match: ['innova'],
    exclude: [],
    file: `${FLEET_DIR}/innova.glb`,
    painted: 'black',
    credit: { title: 'Toyota Kijang Innova Zenix 2023', author: '3dShowroom', source: 'https://sketchfab.com/3d-models/toyota-kijang-innova-zenix-2023-highpoly-c8e1bbc9292b4e198dba839c32f02fa9', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  },
  {
    key: 'mirage',
    match: ['mirage'],
    exclude: ['g4'],
    file: `${FLEET_DIR}/mirage.glb`,
    painted: 'black',
    credit: { title: '2025 Mitsubishi Mirage Noir', author: 'twr422', source: 'https://sketchfab.com/3d-models/2025-mitsubishi-mirage-noir-6133cd4c06f447cea6ef93e4dd23152f', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  },
  {
    key: 'navara',
    match: ['navara'],
    exclude: [],
    file: `${FLEET_DIR}/navara.glb`,
    repaint: true,
    credit: { title: 'Nissan Navara 2021 Calibre E', author: 'Asadawut.Kaewma', source: 'https://sketchfab.com/3d-models/nissan-navara-2021-calibre-e-2a877fdf866b4dbb8b0aa4dd9ef2319d', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  },
  {
    key: 'outlander',
    match: ['outlander'],
    exclude: [],
    file: `${FLEET_DIR}/outlander.glb`,
    painted: 'grey',
    credit: { title: '2026 Mitsubishi Outlander ES', author: 'twr422', source: 'https://sketchfab.com/3d-models/2026-mitsubishi-outlander-es-6347047d7187409aa85df73559f5298e', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  },
  {
    key: 'terra',
    match: ['terra'],
    exclude: [],
    file: `${FLEET_DIR}/terra.glb`,
    repaint: true,
    credit: { title: 'Nissan Terra 2020', author: 'Asadawut.Kaewma', source: 'https://sketchfab.com/3d-models/nissan-terra-2020-46727bb6f4f84df5878bed50c58a70bf', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  },
];

const SAMPLE_SRC = '/models/car-concept.glb';

/**
 * Garahe's own body-type models, generated at build time by scripts/build-body-models.mjs (no
 * third-party credit needed). Each is a generic car of that class, sized like the cars rented most in the Philippines, with no
 * brand badges. The body uses one material named "Paint" so the showcase can tint it to the car's color.
 */
type BodyType = 'sedan' | 'hatchback' | 'mpv' | 'mpv-large' | 'suv' | 'van' | 'pickup';

const BODY_BY_NAME: [BodyType, string[]][] = [
  ['mpv-large', ['innova', 'carnival', 'staria']],
  ['mpv', ['avanza', 'veloz', 'xpander', 'ertiga', 'rush', 'xl7', 'br-v', 'stargazer', 'livina']],
  ['van', ['hiace', 'urvan', 'starex', 'grandia', 'commuter', 'nv350', 'l300']],
  ['pickup', ['navara', 'ranger', 'hilux', 'strada', 'triton', 'd-max', 'dmax', 'bt-50']],
  ['suv', ['fortuner', 'montero', 'everest', 'terra', 'mu-x', 'mux', 'trailblazer', 'cr-v', 'rav4', 'territory', 'raize', 'creta', 'xforce']],
  ['hatchback', ['wigo', 'brio', 'picanto', 'spresso', 's-presso', 'celerio', 'swift', 'yaris hatch', 'jazz']],
  ['sedan', ['vios', 'city', 'almera', 'accent', 'mirage g4', 'dzire', 'civic', 'corolla', 'altis', 'soluto', 'elantra']],
];

const BODY_BY_TYPE: [BodyType, string[]][] = [
  ['van', ['van']],
  ['pickup', ['pickup', 'pick-up', 'truck']],
  ['suv', ['suv', 'crossover']],
  ['mpv-large', ['large mpv']],
  ['mpv', ['mpv', 'auv']],
  ['hatchback', ['hatch']],
  ['sedan', ['sedan']],
];

export function bodyTypeFor(carName: string, carType: string): BodyType {
  const name = carName.toLowerCase();
  // "Mirage" alone is the hatchback; "Mirage G4" is the sedan (listed above).
  if (name.includes('mirage') && !name.includes('g4')) return 'hatchback';
  for (const [body, words] of BODY_BY_NAME) if (words.some((w) => name.includes(w))) return body;
  const type = carType.toLowerCase();
  for (const [body, words] of BODY_BY_TYPE) if (words.some((w) => type.includes(w))) return body;
  return 'sedan';
}

const NO_CREDIT: ModelCredit = { title: '', author: '', source: '', license: '', licenseUrl: '' };

/**
 * Picks the model to show for a car, in this order: its own make-and-model file, the
 * owner's own upload, then Garahe's body-type model, tinted to the car's color.
 */
export function resolveModel(
  carName: string,
  carType: string,
  model3dUrl: string | null | undefined,
  model3dIsSample: boolean | null | undefined,
): ResolvedModel {
  const name = carName.toLowerCase();
  const fleet = FLEET_MODELS.find(
    (m) => m.match.some((w) => name.includes(w)) && !m.exclude.some((w) => name.includes(w)),
  );
  if (fleet) return { src: fleet.file, credit: fleet.credit, standIn: false, tint: !!fleet.repaint };
  const isSample = !model3dUrl || model3dIsSample || model3dUrl === SAMPLE_SRC;
  // An owner's own upload: no third-party credit to show.
  if (!isSample) return { src: model3dUrl, credit: NO_CREDIT, standIn: false, tint: false };
  return { src: `/models/body/v1/${bodyTypeFor(carName, carType)}.glb`, credit: NO_CREDIT, standIn: true, tint: true };
}

/** A car as the fleet pages show it: only public fields, plus the 3D model picked for it. */
export interface FleetCar {
  id: string;
  name: string;
  year: number;
  type: string;
  transmission: string;
  fuel: string;
  seats: number;
  color: string;
  colorName: string;
  ratePerDay: number;
  driverRatePerDay: number | null;
  features: string[];
  model: ResolvedModel | null;
  /** Photos of this very car, all the way around. */
  turn: TurnInfo | null;
}

export function toFleetCar(c: Car): FleetCar {
  return {
    id: c.id,
    name: c.name,
    year: c.year ?? 0,
    type: c.type ?? '',
    transmission: c.transmission ?? '',
    fuel: c.fuel ?? '',
    seats: c.seats ?? 0,
    color: c.color ?? '#8a8f98',
    colorName: c.colorName ?? '',
    ratePerDay: c.ratePerDay,
    driverRatePerDay: c.driverRatePerDay ?? null,
    features: c.features ?? [],
    model: resolveModel(c.name, c.type ?? '', c.model3dUrl, c.model3dIsSample),
    turn: c.turn ?? null,
  };
}
