import type { CSSProperties } from 'react';

/** Wraps a tenant's pages and applies that business's brand colour to buttons, badges and accents. */
export default function Portal({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <div className="portal" style={{ '--accent': color } as CSSProperties}>
      {children}
    </div>
  );
}

export function PoweredBy() {
  return (
    <span className="tiny muted">Booking portal powered by Garahe</span>
  );
}
