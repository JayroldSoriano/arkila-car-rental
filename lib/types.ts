import type { TurnInfo } from './turn';

export type CarType = 'Sedan' | 'Hatchback' | 'SUV' | 'MPV' | 'Pickup' | 'Van';

export type BookingSource = 'web' | 'messenger' | 'walk-in' | 'phone' | 'maintenance' | 'google';
export type BookingStatus = 'pending' | 'confirmed' | 'cancelled';

/** One rental business. Each tenant gets its own portal, its own data document and its own admin login. */
export interface Tenant {
  id: string;
  slug: string; // portal address: /<slug> or <slug>.<root domain>
  name: string;
  tagline: string;
  city: string;
  messengerUsername: string; // m.me/<username>
  phone: string;
  brandColor: string; // hex, themes the portal
  bufferHours: number; // cleaning / handover gap between bookings
  depositPct: number;
  isDemo: boolean;
  pinSalt: string;
  pinHash: string;
  createdAt: string;
  google?: GoogleLink | null;
  /** What renters must submit before booking online (owner-defined). Empty or missing = none. */
  requirements?: Requirement[];
  /** Rental agreement renters sign online before a booking request. Missing or disabled = no contract step. */
  contract?: ContractTemplate | null;
}

export type RequirementKind = 'file' | 'text' | 'date';

/** One item an owner asks renters for, e.g. "Driver's license (front)" as a file upload. */
export interface Requirement {
  id: string;
  title: string;
  kind: RequirementKind;
  help: string;
  required: boolean;
  /** Only asked for self-drive rentals (not when the renter books with a driver). */
  selfDriveOnly: boolean;
}

export interface ContractTemplate {
  enabled: boolean;
  title: string;
  /** Plain text with {{placeholders}}; see lib/requirements.ts CONTRACT_FIELDS. */
  body: string;
  version: number;
  updatedAt: string;
}

/** A tenant's connection to the owner's Google Calendar. Secrets never leave the server. */
export interface GoogleLink {
  email: string;
  refreshTokenEnc: string; // AES-256-GCM encrypted
  calendarId: string; // the dedicated "Garahe" calendar the app created
  calendarName: string;
  connectedAt: string;
  syncToken: string | null; // incremental sync cursor for pulling owner edits
  channel: { id: string; resourceId: string; expiration: number } | null; // push-notification channel
  lastPushAt: string | null;
  lastPullAt: string | null;
  lastError: string | null;
}

/** Owner-facing summary of the Google link (no secrets). */
export interface GoogleStatus {
  configured: boolean; // server has Google OAuth credentials
  connected: boolean;
  email?: string;
  calendarName?: string;
  connectedAt?: string;
  lastPushAt?: string | null;
  lastPullAt?: string | null;
  lastError?: string | null;
  liveUpdates?: boolean; // Google push channel active
  pendingPush?: number;
}

export interface SyncIssue {
  eventId: string;
  summary: string;
  start: string | null;
  message: string;
  at: string;
  kind?: 'action' | 'info'; // info notes clear themselves after a few days
  /** Owner event that couldn't become a booking yet; retried on every sync (e.g. once a clash is freed). */
  retry?: { summary: string; start: string; end: string; description: string } | null;
}

/** Tenant fields safe to send to the public portal. */
export type PublicTenant = Omit<Tenant, 'pinSalt' | 'pinHash' | 'google'>;

export interface Car {
  id: string;
  name: string; // e.g. "Toyota Vios 1.3 XLE"
  year: number;
  type: CarType;
  transmission: 'Automatic' | 'Manual';
  fuel: 'Gasoline' | 'Diesel' | 'Hybrid' | 'Electric';
  seats: number;
  color: string; // hex, used to tint the illustration
  colorName: string;
  ratePerDay: number; // self-drive, PHP
  driverRatePerDay: number | null; // extra per day with driver, null = not offered
  features: string[];
  model3dUrl: string | null;
  model3dIsSample: boolean;
  /** Photos of the real car, all the way around, that renters can drag. Set only by the turn route. */
  turn?: TurnInfo | null;
  active: boolean;
  createdAt: string;
}

export interface Booking {
  id: string; // short reference shown to customer, e.g. AR-7K3Q
  carId: string;
  start: string; // ISO with offset
  end: string;
  customerName: string;
  customerPhone: string;
  source: BookingSource;
  status: BookingStatus;
  withDriver: boolean;
  notes: string;
  total: number;
  createdAt: string;
  updatedAt: string;
  /** Google Calendar link. owned = the event was created by the owner in Google, not by Garahe. */
  gcal?: { eventId: string; owned: boolean; syncedAt: string } | null;
  gcalDirty?: boolean; // changed in Garahe, not yet pushed to Google
  /** Renter account that made a web booking. */
  renterId?: string | null;
  /** The rental agreement signed for this booking; the full signed copy is a private file. */
  contract?: SignedContractRef | null;
}

export interface SignedContractRef {
  key: string; // private file with the signed copy (text, signature image, audit details)
  title: string;
  version: number;
  signerName: string;
  signedAt: string;
  sha256: string; // of the agreement text as signed
}

/** A file a renter uploaded. Stored privately; only the renter and the owner can open it. */
export interface RenterFile {
  key: string;
  name: string;
  type: string;
  size: number;
}

export interface RenterDoc {
  value?: string; // text and date requirements
  file?: RenterFile; // file requirements
  updatedAt: string;
}

/** A renter's account with one business. Saved documents are reused on their next booking. */
export interface Renter {
  id: string;
  name: string;
  phone: string; // normalized, e.g. 09171234567
  pwSalt: string;
  pwHash: string;
  createdAt: string;
  consentAt: string; // agreed to the business storing their documents (Data Privacy Act)
  docs: Record<string, RenterDoc>; // by requirement id
  failedLogins?: number;
  lockedUntil?: string | null;
}

/** What the owner and the renter themselves may see about an account (no password data). */
export type PublicRenter = Omit<Renter, 'pwSalt' | 'pwHash' | 'failedLogins' | 'lockedUntil'>;

/** Everything one tenant owns lives in one document, so tenants can never see each other's data. */
export interface TenantDb {
  version: number;
  tenant: Tenant;
  cars: Car[];
  bookings: Booking[];
  syncIssues?: SyncIssue[]; // Google events the app could not turn into bookings
  renters?: Renter[]; // renter accounts with this business only
}

/** What the public is allowed to see about a booking: no names or phones. */
export interface BusyRange {
  carId: string;
  start: string;
  end: string; // includes buffer
  status: 'pending' | 'confirmed';
}
