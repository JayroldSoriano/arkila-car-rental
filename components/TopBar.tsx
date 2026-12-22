import Link from 'next/link';

export default function TopBar({ title, href = '/', right, color }: { title: string; href?: string; right?: React.ReactNode; color?: string }) {
  const initials = title
    .split(/\s+/)
    .filter((w) => /^[A-Za-z0-9]/.test(w))
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <header className="topbar">
      <div className="wrap">
        <Link href={href || '/'} className="brand">
          <span className="logo" style={color ? { background: color } : undefined}>{initials}</span>
          <span className="brandname">{title}</span>
        </Link>
        <div className="row">{right}</div>
      </div>
    </header>
  );
}
