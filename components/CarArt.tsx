import type { CarType } from '@/lib/types';

/** Side-profile illustration tinted with the car's paint colour (stand-in for owner photos). */
const BODIES: Record<CarType, { body: string; glass: string; wheels: [number, number] }> = {
  Sedan: {
    body: 'M18 92 C18 80 26 74 40 72 L78 68 C92 52 110 42 138 40 L196 40 C220 40 238 50 256 66 L290 70 C304 72 312 80 312 92 L312 100 C312 104 309 106 305 106 L25 106 C21 106 18 104 18 100 Z',
    glass: 'M96 68 C108 54 122 48 140 47 L170 47 L170 68 Z M178 47 L198 47 C214 47 228 54 242 68 L178 68 Z',
    wheels: [78, 252],
  },
  Hatchback: {
    body: 'M22 92 C22 80 30 74 44 72 L80 66 C94 50 112 40 140 38 L222 38 C242 38 262 52 280 70 L296 74 C304 78 308 84 308 92 L308 100 C308 104 305 106 301 106 L29 106 C25 106 22 104 22 100 Z',
    glass: 'M98 66 C110 52 124 45 142 45 L178 45 L178 66 Z M186 45 L220 45 C236 45 252 56 264 66 L186 66 Z',
    wheels: [80, 248],
  },
  SUV: {
    body: 'M16 90 C16 76 24 68 40 66 L72 62 C84 42 98 30 128 30 L236 30 C254 30 268 42 280 60 L298 64 C308 68 314 76 314 88 L314 100 C314 104 311 106 307 106 L23 106 C19 106 16 104 16 100 Z',
    glass: 'M88 62 C98 44 110 37 130 37 L172 37 L172 62 Z M180 37 L232 37 C246 37 258 46 266 62 L180 62 Z',
    wheels: [76, 254],
  },
  MPV: {
    body: 'M18 92 C18 78 26 70 42 68 L70 64 C86 44 104 32 134 32 L250 32 C266 32 278 44 288 62 L300 66 C308 70 312 78 312 90 L312 100 C312 104 309 106 305 106 L25 106 C21 106 18 104 18 100 Z',
    glass: 'M86 64 C100 46 114 39 136 39 L176 39 L176 64 Z M184 39 L216 39 L216 64 L184 64 Z M224 39 L248 39 C262 39 272 50 278 64 L224 64 Z',
    wheels: [76, 254],
  },
  Pickup: {
    body: 'M14 90 C14 76 22 68 38 66 L70 62 C82 42 96 30 124 30 L178 30 C190 30 196 36 198 48 L198 62 L306 62 C312 62 316 66 316 72 L316 100 C316 104 313 106 309 106 L21 106 C17 106 14 104 14 100 Z',
    glass: 'M86 62 C96 44 108 37 126 37 L150 37 L150 62 Z M158 37 L178 37 C186 37 190 42 190 50 L190 62 L158 62 Z',
    wheels: [74, 258],
  },
  Van: {
    body: 'M14 94 C14 80 20 66 32 54 C46 40 64 24 96 24 L298 24 C308 24 314 30 314 40 L314 100 C314 104 311 106 307 106 L21 106 C17 106 14 104 14 100 Z',
    glass: 'M44 56 C56 42 72 32 96 32 L112 32 L112 58 L44 58 Z M122 32 L170 32 L170 58 L122 58 Z M180 32 L228 32 L228 58 L180 58 Z M238 32 L300 32 L300 58 L238 58 Z',
    wheels: [72, 262],
  },
};

export default function CarArt({ type, color, width = '86%' }: { type: CarType; color: string; width?: string }) {
  const b = BODIES[type] ?? BODIES.Sedan;
  const id = `g${color.replace('#', '')}${type}`;
  return (
    <svg viewBox="0 0 330 130" style={{ width, height: 'auto' }} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="1" />
          <stop offset="1" stopColor={color} stopOpacity="0.82" />
        </linearGradient>
      </defs>
      <ellipse cx="165" cy="118" rx="150" ry="7" fill="#000" opacity="0.12" />
      <path d={b.body} fill={`url(#${id})`} stroke="rgba(0,0,0,.25)" strokeWidth="1.2" />
      <path d={b.body} fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="1" transform="translate(0,-1)" />
      <path d={b.glass} fill="#1d2630" opacity="0.88" />
      <path d="M30 84 L300 84" stroke="rgba(0,0,0,.12)" strokeWidth="1.5" />
      {b.wheels.map((x) => (
        <g key={x}>
          <circle cx={x} cy="104" r="19" fill="#1a1d21" />
          <circle cx={x} cy="104" r="10" fill="#b9bfc6" />
          <circle cx={x} cy="104" r="3" fill="#6b737c" />
        </g>
      ))}
      <rect x="296" y="76" width="12" height="6" rx="2" fill="#ffd9a8" />
      <rect x="20" y="78" width="8" height="6" rx="2" fill="#e2463a" />
    </svg>
  );
}
