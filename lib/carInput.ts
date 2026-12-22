import 'server-only';
import { str } from './api';
import { AppError } from './store';
import type { Car, CarType } from './types';

const TYPES: CarType[] = ['Sedan', 'Hatchback', 'SUV', 'MPV', 'Pickup', 'Van'];

export function carFromInput(body: Record<string, unknown>, existing: Car | null): Car {
  const base: Car =
    existing ??
    ({
      id: 'car_' + Math.random().toString(36).slice(2, 8),
      createdAt: new Date().toISOString(),
      active: true,
      model3dUrl: null,
      model3dIsSample: false,
      features: [],
      color: '#9aa3ad',
      colorName: '',
      driverRatePerDay: null,
    } as unknown as Car);

  const num = (v: unknown, d: number) => (v === undefined || v === '' ? d : Number(v));
  const car: Car = { ...base };
  if (body.name !== undefined) car.name = str(body.name, 80);
  if (body.year !== undefined) car.year = num(body.year, new Date().getFullYear());
  if (body.type !== undefined) car.type = TYPES.includes(body.type as CarType) ? (body.type as CarType) : 'Sedan';
  if (body.transmission !== undefined) car.transmission = body.transmission === 'Manual' ? 'Manual' : 'Automatic';
  if (body.fuel !== undefined)
    car.fuel = (['Gasoline', 'Diesel', 'Hybrid', 'Electric'] as const).find((f) => f === body.fuel) ?? 'Gasoline';
  if (body.seats !== undefined) car.seats = num(body.seats, 5);
  if (body.color !== undefined && /^#[0-9a-f]{6}$/i.test(String(body.color))) car.color = String(body.color);
  if (body.colorName !== undefined) car.colorName = str(body.colorName, 40);
  if (body.ratePerDay !== undefined) car.ratePerDay = num(body.ratePerDay, 0);
  if (body.driverRatePerDay !== undefined)
    car.driverRatePerDay = body.driverRatePerDay === null || body.driverRatePerDay === '' ? null : num(body.driverRatePerDay, 0);
  if (body.features !== undefined)
    car.features = (Array.isArray(body.features) ? body.features : String(body.features).split(','))
      .map((f) => str(f, 40))
      .filter(Boolean)
      .slice(0, 8);
  if (body.active !== undefined) car.active = !!body.active;
  if (body.model3dUrl !== undefined) {
    const u = str(body.model3dUrl, 300);
    if (u && !/^(https:\/\/|\/models\/)[^\s"'<>]+\.glb$/i.test(u)) throw new AppError(400, '3D model must be an https link to a .glb file');
    car.model3dUrl = u || null;
    car.model3dIsSample = u === '/models/car-concept.glb';
  }

  if (!car.name) throw new AppError(400, 'Car name is required');
  if (!(car.ratePerDay > 0)) throw new AppError(400, 'Daily rate must be more than 0');
  if (!(car.seats >= 1 && car.seats <= 30)) throw new AppError(400, 'Seats must be 1 to 30');
  return car;
}
