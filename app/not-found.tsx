import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="wrap" style={{ maxWidth: 520, paddingTop: 96, textAlign: 'center' }}>
      <h1 style={{ fontSize: 28 }}>This page isn't available</h1>
      <p className="muted mt12">The rental portal or car you're looking for doesn't exist or is no longer listed. Check the link the business shared with you.</p>
      <Link className="btn mt24" href="/">Go to home</Link>
    </main>
  );
}
