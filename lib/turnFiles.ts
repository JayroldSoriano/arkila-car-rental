import 'server-only';
import { AppError } from './store';

/**
 * Where a turnaround's files live: turnarounds/<slug>/<carId>/<turn id>/<part>.bin. Renters see these, but
 * only through the route that checks the car still shows this turnaround. Never under tenants/, which
 * listTenantSlugs reads as one document per business.
 */
export const TURN_ID = /^[a-f0-9]{24}$/;

export function turnKey(slug: string, carId: string, id: string, part: number): string {
  if (!/^[a-z0-9-]{1,60}$/.test(slug) || !/^[\w-]{1,60}$/.test(carId) || !TURN_ID.test(id)) throw new AppError(404, 'Not found');
  return `turnarounds/${slug}/${carId}/${id}/${part}.bin`;
}
