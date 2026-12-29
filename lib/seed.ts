import 'server-only';
import type { Booking, Car, Tenant, TenantDb } from './types';
import { addDays, manilaToday, rentalDays, toIso } from './time';
import { hashPin } from './pin';
import { defaultContract, SUGGESTED_REQUIREMENTS } from './requirements';

export const SAMPLE_MODEL = '/models/car-concept.glb';
export const DEMO_PIN = '1234';

export function makeRef(): string {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)];
  return `AR-${s}`;
}

type CarSpec = Omit<Car, 'createdAt' | 'active' | 'model3dUrl' | 'model3dIsSample'>;
const mkCar = (c: CarSpec, now: string): Car => ({ ...c, createdAt: now, active: true, model3dUrl: SAMPLE_MODEL, model3dIsSample: true });

const SAKAY_CARS: CarSpec[] = [
  { id: 'car_vios', name: 'Toyota Vios 1.3 XLE', year: 2024, type: 'Sedan', transmission: 'Automatic', fuel: 'Gasoline', seats: 5, color: '#c9ccd1', colorName: 'Silver', ratePerDay: 1800, driverRatePerDay: 1000, features: ['Apple CarPlay', 'Dashcam', 'Easytrip RFID'] },
  { id: 'car_city', name: 'Honda City RS', year: 2023, type: 'Sedan', transmission: 'Automatic', fuel: 'Gasoline', seats: 5, color: '#d63b2f', colorName: 'Ignite Red', ratePerDay: 2200, driverRatePerDay: 1000, features: ['Android Auto', 'Reverse camera', 'Autosweep RFID'] },
  { id: 'car_xpander', name: 'Mitsubishi Xpander GLS', year: 2024, type: 'MPV', transmission: 'Automatic', fuel: 'Gasoline', seats: 7, color: '#f2f2ef', colorName: 'White Pearl', ratePerDay: 2800, driverRatePerDay: 1200, features: ['7 seats', 'Roof AC vents', 'Dashcam'] },
  { id: 'car_fortuner', name: 'Toyota Fortuner 2.8 Q 4x2', year: 2023, type: 'SUV', transmission: 'Automatic', fuel: 'Diesel', seats: 7, color: '#2b2e33', colorName: 'Attitude Black', ratePerDay: 4200, driverRatePerDay: 1500, features: ['Diesel', 'Power tailgate', '360° camera'] },
  { id: 'car_hiace', name: 'Toyota Hiace GL Grandia', year: 2022, type: 'Van', transmission: 'Automatic', fuel: 'Diesel', seats: 12, color: '#e9e9e4', colorName: 'White', ratePerDay: 5500, driverRatePerDay: 1500, features: ['12 seats', 'Rear AC', 'Ideal for airport runs'] },
  { id: 'car_navara', name: 'Nissan Navara VL 4x4', year: 2023, type: 'Pickup', transmission: 'Automatic', fuel: 'Diesel', seats: 5, color: '#8a5a2b', colorName: 'Copper Brown', ratePerDay: 3800, driverRatePerDay: null, features: ['4x4', 'Tonneau cover', 'Tow hitch'] },
  // One car per make-and-model file in lib/fleetModels.ts, so the fleet showcase demo shows every real model.
  { id: 'car_camry', name: 'Toyota Camry 2.5 V', year: 2022, type: 'Sedan', transmission: 'Automatic', fuel: 'Gasoline', seats: 5, color: '#c0c4c9', colorName: 'Silver Metallic', ratePerDay: 4500, driverRatePerDay: 1500, features: ['Leather seats', 'Executive ride', 'Wedding car ready'] },
  { id: 'car_civic', name: 'Honda Civic RS Turbo', year: 2023, type: 'Sedan', transmission: 'Automatic', fuel: 'Gasoline', seats: 5, color: '#c4c7cb', colorName: 'Lunar Silver', ratePerDay: 3000, driverRatePerDay: 1200, features: ['Turbo', 'Honda Sensing', 'Apple CarPlay'] },
  { id: 'car_corolla', name: 'Toyota Corolla Altis 1.6 V', year: 2021, type: 'Sedan', transmission: 'Automatic', fuel: 'Gasoline', seats: 5, color: '#b3261e', colorName: 'Red Mica', ratePerDay: 2400, driverRatePerDay: 1000, features: ['Big trunk', 'Cruise control', 'Dashcam'] },
  { id: 'car_hilux', name: 'Toyota Hilux Conquest 2.8 4x4', year: 2023, type: 'Pickup', transmission: 'Automatic', fuel: 'Diesel', seats: 5, color: '#1f2124', colorName: 'Attitude Black', ratePerDay: 3800, driverRatePerDay: null, features: ['4x4', 'Roll bar', 'Bed liner'] },
  { id: 'car_innova', name: 'Toyota Innova 2.8 G', year: 2023, type: 'MPV', transmission: 'Automatic', fuel: 'Diesel', seats: 8, color: '#1f2124', colorName: 'Attitude Black', ratePerDay: 3200, driverRatePerDay: 1200, features: ['8 seats', 'Diesel', 'Rear AC'] },
  { id: 'car_mirage', name: 'Mitsubishi Mirage GLS', year: 2023, type: 'Hatchback', transmission: 'Automatic', fuel: 'Gasoline', seats: 5, color: '#1c1d20', colorName: 'Black Mica', ratePerDay: 1500, driverRatePerDay: 900, features: ['Fuel-efficient', 'Easy to park', 'Bluetooth'] },
  { id: 'car_outlander', name: 'Mitsubishi Outlander ES', year: 2024, type: 'SUV', transmission: 'Automatic', fuel: 'Gasoline', seats: 7, color: '#232529', colorName: 'Black Diamond', ratePerDay: 3800, driverRatePerDay: 1500, features: ['7 seats', 'Panoramic roof', 'Apple CarPlay'] },
  { id: 'car_terra', name: 'Nissan Terra VL 4x4', year: 2023, type: 'SUV', transmission: 'Automatic', fuel: 'Diesel', seats: 7, color: '#8a6a3f', colorName: 'Bronze', ratePerDay: 4000, driverRatePerDay: 1500, features: ['Diesel', 'Around View Monitor', 'Roof rails'] },
];

const BAYANI_CARS: CarSpec[] = [
  { id: 'car_wigo', name: 'Toyota Wigo 1.0 G', year: 2024, type: 'Hatchback', transmission: 'Automatic', fuel: 'Gasoline', seats: 5, color: '#f2c230', colorName: 'Yellow', ratePerDay: 1400, driverRatePerDay: 900, features: ['Fuel-efficient', 'Bluetooth', 'Easy to park'] },
  { id: 'car_ertiga', name: 'Suzuki Ertiga GLX', year: 2023, type: 'MPV', transmission: 'Automatic', fuel: 'Gasoline', seats: 7, color: '#6b7a8f', colorName: 'Magma Grey', ratePerDay: 2300, driverRatePerDay: 1100, features: ['7 seats', 'Dual AC', 'Dashcam'] },
  { id: 'car_innova', name: 'Toyota Innova 2.8 E', year: 2023, type: 'MPV', transmission: 'Manual', fuel: 'Diesel', seats: 8, color: '#e7e7e2', colorName: 'Freedom White', ratePerDay: 3000, driverRatePerDay: 1200, features: ['8 seats', 'Diesel', 'Great for island tours'] },
  { id: 'car_montero', name: 'Mitsubishi Montero Sport GLS', year: 2024, type: 'SUV', transmission: 'Automatic', fuel: 'Diesel', seats: 7, color: '#1f3b5c', colorName: 'Deep Blue', ratePerDay: 4000, driverRatePerDay: 1500, features: ['Diesel', 'Hill descent', 'Roof rails'] },
  { id: 'car_ranger', name: 'Ford Ranger XLT 4x2', year: 2023, type: 'Pickup', transmission: 'Automatic', fuel: 'Diesel', seats: 5, color: '#9a2f24', colorName: 'Sunset Red', ratePerDay: 3500, driverRatePerDay: null, features: ['Bed liner', 'Tow bar', 'Mountain trips'] },
];

type BookingSpec = [carId: string, startDay: number, startTime: string, endDay: number, endTime: string, name: string, source: Booking['source'], status: Booking['status'], notes?: string];

const SAKAY_BOOKINGS: BookingSpec[] = [
  ['car_vios', 0, '08:00', 3, '08:00', 'Mika Reyes', 'messenger', 'confirmed', 'Pickup at SM Bicutan. Paid 30% via GCash.'],
  ['car_vios', 5, '10:00', 7, '10:00', 'Paolo Santos', 'web', 'pending'],
  ['car_city', 1, '09:00', 2, '09:00', 'Ana Lim', 'walk-in', 'confirmed'],
  ['car_xpander', 2, '06:00', 6, '20:00', 'Dela Cruz family', 'messenger', 'confirmed', 'Baguio trip. With child seat.'],
  ['car_fortuner', 0, '09:00', 1, '18:00', 'PMS service', 'maintenance', 'confirmed', '10,000 km service at Toyota Sucat'],
  ['car_fortuner', 4, '07:00', 9, '07:00', 'Jerome Tan', 'phone', 'confirmed'],
  ['car_hiace', 3, '04:00', 3, '22:00', 'Villanueva wedding', 'web', 'confirmed'],
  ['car_hiace', 8, '05:00', 10, '21:00', 'Company outing (Bea)', 'messenger', 'pending'],
  ['car_navara', 6, '08:00', 8, '08:00', 'Carlo Mendoza', 'web', 'confirmed'],
];

const BAYANI_BOOKINGS: BookingSpec[] = [
  ['car_innova', 1, '07:00', 4, '19:00', 'Oslob tour group (Rica)', 'messenger', 'confirmed', 'Whale shark tour. Pickup at Mactan airport.'],
  ['car_wigo', 2, '10:00', 5, '10:00', 'Joshua Uy', 'web', 'pending'],
  ['car_montero', 0, '08:00', 2, '08:00', 'Liza Abellana', 'walk-in', 'confirmed'],
  ['car_ertiga', 6, '06:00', 8, '18:00', 'Moalboal trip (Ken)', 'phone', 'confirmed'],
  ['car_ranger', 3, '09:00', 3, '17:00', 'Brake check', 'maintenance', 'confirmed'],
];

function buildBookings(specs: BookingSpec[], cars: Car[], now: string): Booking[] {
  const today = manilaToday();
  const rate = Object.fromEntries(cars.map((c) => [c.id, c.ratePerDay]));
  return specs.map(([carId, sd, st, ed, et, customerName, source, status, notes = '']) => {
    const start = toIso(addDays(today, sd), st);
    const end = toIso(addDays(today, ed), et);
    return {
      id: makeRef(),
      carId,
      start,
      end,
      customerName,
      customerPhone: source === 'maintenance' ? '' : '0917 ' + String(1000000 + Math.floor(Math.random() * 8999999)).replace(/(\d{3})(\d{4})/, '$1 $2'),
      source,
      status,
      withDriver: false,
      notes,
      total: source === 'maintenance' ? 0 : rentalDays(start, end) * rate[carId],
      createdAt: now,
      updatedAt: now,
    };
  });
}

/**
 * Sample cars added to the Sakay demo after its document was first saved. The store shows them on top of
 * that document, so the demo keeps its bookings and nobody has to reset it.
 */
export function newDemoCars(db: TenantDb): Car[] {
  if (db.tenant.slug !== 'sakay-rentals' || !db.tenant.isDemo) return [];
  return SAKAY_CARS.filter((c) => !db.cars.some((x) => x.id === c.id)).map((c) => mkCar(c, db.tenant.createdAt));
}

/** Sample fleet a new tenant can start from (no bookings). */
export function sampleFleet(): Car[] {
  const now = new Date().toISOString();
  return SAKAY_CARS.slice(0, 4).map((c) => mkCar(c, now));
}

export function seedDemoTenant(slug: string): TenantDb | null {
  const now = new Date().toISOString();
  const base = (t: Omit<Tenant, 'pinSalt' | 'pinHash' | 'createdAt' | 'isDemo'>): Tenant => ({
    ...t,
    ...hashPin(DEMO_PIN),
    isDemo: true,
    createdAt: now,
    // Demo portals show the requirements and agreement steps with the suggested Philippine set.
    requirements: SUGGESTED_REQUIREMENTS.map((r, i) => ({ ...r, id: `rq_demo${i + 1}` })),
    contract: defaultContract(),
  });
  if (slug === 'sakay-rentals') {
    const cars = SAKAY_CARS.map((c) => mkCar(c, now));
    return {
      version: 2,
      tenant: base({ id: 'tn_sakay', slug, name: 'Sakay Car Rentals', tagline: 'Self-drive and with-driver rentals around Metro Manila', city: 'Parañaque City', messengerUsername: 'sakayrentals.demo', phone: '0917 555 0142', brandColor: '#ff5a1f', bufferHours: 2, depositPct: 30 }),
      cars,
      bookings: buildBookings(SAKAY_BOOKINGS, cars, now),
    };
  }
  if (slug === 'bayani-rentals') {
    const cars = BAYANI_CARS.map((c) => mkCar(c, now));
    return {
      version: 2,
      tenant: base({ id: 'tn_bayani', slug, name: 'Bayani Car Rentals Cebu', tagline: 'Airport pickups and island-tour vans across Cebu', city: 'Cebu City', messengerUsername: 'bayanirentals.demo', phone: '0918 555 0199', brandColor: '#0f8b8d', bufferHours: 3, depositPct: 20 }),
      cars,
      bookings: buildBookings(BAYANI_BOOKINGS, cars, now),
    };
  }
  return null;
}
