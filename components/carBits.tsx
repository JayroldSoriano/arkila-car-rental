import type { CSSProperties } from 'react';
import type { FleetCar, ModelCredit } from '@/lib/fleetModels';
import { css, type Backdrop, type CarPictures } from '@/lib/showroom';
import { PoweredBy } from './Portal';
import s from './showroom.module.css';

export const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`;
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

const MAKES = ['toyota', 'honda', 'mitsubishi', 'nissan', 'suzuki', 'ford', 'hyundai', 'kia', 'isuzu', 'mazda', 'chevrolet', 'geely', 'mg', 'byd', 'chery', 'subaru', 'foton', 'gac', 'jetour', 'changan'];

/** The word painted big behind the car: "Toyota Fortuner 2.8 Q" -> "Fortuner". */
export function modelWord(name: string): string {
  const w = name.trim().split(/\s+/);
  return (w.length > 1 && MAKES.includes(w[0].toLowerCase()) ? w[1] : w[0]) || name;
}

/** About how wide a word sets in the big display type, in ems, so a long or wide name still fits the wall. */
export function wordEms(word: string): number {
  let w = 0;
  for (const ch of word) {
    if (/[iljI1.'-]/.test(ch)) w += 0.38;
    else if (/[frt]/.test(ch)) w += 0.54;
    else if (/[mwMW]/.test(ch)) w += 1.16;
    else if (/[A-Z]/.test(ch)) w += 0.9;
    else w += 0.76;
  }
  return Math.max(2.6, w);
}

/** "2023 SUV, automatic, diesel, 7 seats" */
export function specLine(car: FleetCar): string {
  return [
    [car.year || '', car.type].filter(Boolean).join(' '),
    car.transmission?.toLowerCase(),
    car.fuel?.toLowerCase(),
    car.seats ? `${car.seats} seats` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** A car on its own backdrop, from the side. The small form of the showroom stage, used wherever cars are listed. */
export function CarSwatch({ pics, backdrop, className = '' }: { pics: CarPictures; backdrop: Backdrop; className?: string }) {
  return (
    <span className={`${s.swatch} ${className}`} style={{ '--wall': css(backdrop.wall) } as CSSProperties} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={pics.side} alt="" width={600} height={240} loading="lazy" decoding="async" draggable={false} />
    </span>
  );
}

/** Author credits for the car models on the page, one line per source. */
export function Credits({ cars }: { cars: FleetCar[] }) {
  const credits: (ModelCredit & { recolored: boolean })[] = [];
  for (const c of cars) {
    const cr = c.model?.credit;
    if (cr?.source && !credits.some((x) => x.source === cr.source)) credits.push({ ...cr, recolored: !!c.model?.tint && !c.model.standIn });
  }
  return (
    <div className={s.credits}>
      {credits.length > 0 && (
        <>
          <h2>Car pictures and 3D models</h2>
          <ul>
            {credits.map((c) => (
              <li key={c.source}>
                “
                <a href={c.source} target="_blank" rel="noopener noreferrer">
                  {c.title}
                </a>
                ” by {c.author}, licensed under{' '}
                <a href={c.licenseUrl} target="_blank" rel="noopener noreferrer">
                  {c.license}
                </a>
                {c.recolored ? ', with the paint color changed' : ''}.
              </li>
            ))}
          </ul>
          <p>Car makers’ names and badges belong to their owners. The models were cleaned up and made smaller for the web. Pictures are for illustration only.
            {credits.some((c) => c.license.includes('SA')) && ' Pictures made from a CC BY-SA model are shared under that same license.'}
          </p>
        </>
      )}
      <PoweredBy />
    </div>
  );
}
