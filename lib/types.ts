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
}

/** Everything one tenant owns lives in one document, so tenants can never see each other's data. */
export interface TenantDb {
  version: number;
  tenant: Tenant;
  cars: Car[];
  bookings: Booking[];
  syncIssues?: SyncIssue[]; // Google events the app could not turn into bookings
}

/** What the public is allowed to see about a booking: no names or phones. */
export interface BusyRange {
  carId: string;
  start: string;
  end: string; // includes buffer
  status: 'pending' | 'confirmed';
}
