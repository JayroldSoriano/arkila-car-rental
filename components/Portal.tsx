import type { CSSProperties } from 'react';

/** Text color that stays readable on the business's brand color. */
export function onColor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const [r, g, b] = [16, 8, 0].map((sh) => {
    const v = ((n >> sh) & 255) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 3.6 ? '#fff' : '#14161a';
}

/** Wraps a tenant's pages and applies that business's brand colour to buttons, badges and accents. */
export default function Portal({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <div className="portal" style={{ '--accent': color, '--on-accent': onColor(color) } as CSSProperties}>
      {children}
    </div>
  );
}

export function PoweredBy() {
  return <span className="tiny muted">Booking portal powered by Garahe</span>;
}
