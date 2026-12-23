/**
 * Renter requirements and the rental agreement. Shared by the server (which enforces them on every
 * web booking) and the browser (which shows the same checks and the same agreement text before signing).
 */
import type { ContractTemplate, PublicTenant, Renter, RenterDoc, Requirement, Tenant } from './types';
import { dateOf, fmtDate, fmtTime, manilaToday, peso, timeOf } from './time';

/** "+63 917 123 4567", "639171234567", "0917-123-4567" -> "09171234567". Returns '' when it isn't a PH mobile number. */
export function normalizePhone(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.startsWith('63')) d = '0' + d.slice(2);
  else if (d.startsWith('9') && d.length === 10) d = '0' + d;
  return /^09\d{9}$/.test(d) ? d : '';
}

export const PASSWORD_MIN = 8;

type WithRules = Pick<Tenant | PublicTenant, 'requirements' | 'contract'>;

export function contractOn(t: WithRules): boolean {
  return !!t.contract?.enabled && !!t.contract.body.trim();
}

/** Web bookings need a renter account when the business asks for documents or a signed agreement. */
export function needsAccount(t: WithRules): boolean {
  return (t.requirements?.length ?? 0) > 0 || contractOn(t);
}

/** Requirements that apply to this booking (self-drive-only items are skipped when renting with a driver). */
export function applicable(t: WithRules, withDriver: boolean): Requirement[] {
  return (t.requirements ?? []).filter((r) => !(withDriver && r.selfDriveOnly));
}

export function isDone(r: Requirement, doc: RenterDoc | undefined): boolean {
  if (!doc) return false;
  return r.kind === 'file' ? !!doc.file : !!doc.value?.trim();
}

/** Required items this renter still has to submit for this booking. */
export function missingFor(t: WithRules, docs: Renter['docs'] | undefined, withDriver: boolean): Requirement[] {
  return applicable(t, withDriver).filter((r) => r.required && !isDone(r, docs?.[r.id]));
}

/** Common Philippine self-drive requirements, offered to owners as a starting point. */
export const SUGGESTED_REQUIREMENTS: Omit<Requirement, 'id'>[] = [
  { title: "Driver's license (front)", kind: 'file', help: 'Non-professional or professional, not expired. Photo or scan.', required: true, selfDriveOnly: true },
  { title: "Driver's license (back)", kind: 'file', help: 'Shows your restriction codes.', required: true, selfDriveOnly: true },
  { title: 'Second valid government ID', kind: 'file', help: 'Passport, PhilSys National ID, UMID, SSS, PRC or postal ID.', required: true, selfDriveOnly: false },
  { title: 'Proof of billing', kind: 'file', help: 'Electricity, water or internet bill from the last 3 months, in your name or an immediate family member’s.', required: true, selfDriveOnly: true },
  { title: 'Selfie holding your license', kind: 'file', help: 'Your face and the license both clearly visible.', required: false, selfDriveOnly: true },
  { title: 'Facebook profile link', kind: 'text', help: 'Helps the owner verify you.', required: false, selfDriveOnly: false },
];

/** Placeholders an owner can use in the agreement; they are filled in for each booking. */
export const CONTRACT_FIELDS = {
  business: 'Business name',
  renter: 'Renter’s full name',
  phone: 'Renter’s mobile number',
  car: 'Car name',
  pickup: 'Pickup date and time',
  return: 'Return date and time',
  service: 'Self-drive or with driver',
  total: 'Rental total',
  deposit: 'Down payment to confirm',
  date: 'Date signed',
} as const;
export type ContractVars = Record<keyof typeof CONTRACT_FIELDS, string>;

const longDate = (date: string) => `${fmtDate(date, true)}, ${date.slice(0, 4)}`;
const when = (iso: string) => `${longDate(dateOf(iso))}, ${fmtTime(timeOf(iso))}`;

/** The booking details that fill the agreement. The browser and the server build it the same way. */
export function contractVars(p: {
  business: string;
  renterName: string;
  phone: string;
  carName: string;
  start: string;
  end: string;
  withDriver: boolean;
  total: number;
  depositPct: number;
  signedAt: number;
}): ContractVars {
  return {
    business: p.business,
    renter: p.renterName,
    phone: p.phone,
    car: p.carName,
    pickup: when(p.start),
    return: when(p.end),
    service: p.withDriver ? 'With driver' : 'Self-drive',
    total: peso(p.total),
    deposit: peso(Math.round((p.total * p.depositPct) / 100)),
    date: longDate(manilaToday(p.signedAt)),
  };
}

export function renderContract(body: string, vars: ContractVars): string {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => (k in vars ? vars[k as keyof ContractVars] : m));
}

export const DEFAULT_CONTRACT_TITLE = 'Vehicle Rental Agreement';

/** A plain-language starting point for Philippine rentals. Owners should adapt it and have it reviewed. */
export const DEFAULT_CONTRACT_BODY = `This agreement is between {{business}} ("Owner") and {{renter}}, mobile {{phone}} ("Renter"), for the rental of the {{car}} ("Vehicle").

1. RENTAL PERIOD. Pickup: {{pickup}}. Return: {{return}}. Service: {{service}}. Returning the Vehicle more than 1 hour late is charged as an extra day unless the Owner agrees otherwise in writing. Extensions must be requested before the return time and depend on availability.

2. PAYMENT. Rental total: {{total}}. A down payment of {{deposit}} confirms the booking; the balance is paid on or before pickup. A refundable security deposit may be collected at pickup and is returned after the Vehicle is checked, less any charges under this agreement.

3. DOCUMENTS. The Renter confirms that the documents submitted are genuine and their own, and will show the original driver's license and ID at pickup. For self-drive rentals, only the Renter, or a driver the Owner approves in writing, may drive the Vehicle, and only with a valid Philippine or acceptable foreign license for this type of vehicle.

4. USE OF THE VEHICLE. The Renter will not: sublease or lend the Vehicle; use it for hire, ride-hailing, racing, towing or carrying goods for business; drive it under the influence of alcohol or drugs; carry more passengers than it is designed for; smoke in it; or use it for any unlawful purpose. Trips outside the area agreed at booking, including by ferry (RoRo), need the Owner's prior consent.

5. FUEL AND CONDITION. The Vehicle is released with the fuel level noted at pickup and must be returned with the same level; missing fuel is charged at pump price plus a refueling fee. The Vehicle must be returned in the same condition, apart from normal wear. Excessive dirt or odor may be charged a cleaning fee.

6. DAMAGE, LOSS AND ACCIDENTS. The Renter is responsible for loss of or damage to the Vehicle, its parts and accessories during the rental, including the insurance participation fee and any amount insurance does not cover, and for the Owner's lost rental days while the Vehicle is being repaired. Any accident, damage or theft must be reported to the Owner immediately, and to the police where required, with a police report or traffic incident report.

7. TRAFFIC VIOLATIONS. The Renter pays all fines, penalties, tolls and parking fees incurred during the rental, including LTO, MMDA and local traffic violations and no-contact apprehensions received after the rental.

8. CANCELLATION. Cancellations and refunds of the down payment follow the Owner's cancellation policy as told to the Renter at booking.

9. DATA PRIVACY. The Renter agrees that the Owner collects and keeps the Renter's name, contact details, ID documents and this agreement to process, verify and enforce this rental, in line with the Data Privacy Act of 2012 (RA 10173). The Renter may ask the Owner to correct or delete their data once it is no longer needed for this rental or required by law.

10. ELECTRONIC SIGNATURE. The parties agree that this agreement is signed electronically and that the electronic signature has the same effect as a handwritten one under the Electronic Commerce Act (RA 8792).

Signed on {{date}}.`;

export function defaultContract(): ContractTemplate {
  return { enabled: true, title: DEFAULT_CONTRACT_TITLE, body: DEFAULT_CONTRACT_BODY, version: 1, updatedAt: new Date().toISOString() };
}
