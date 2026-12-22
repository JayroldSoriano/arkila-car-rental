import type { Metadata } from 'next';
import Link from 'next/link';
import TopBar from '@/components/TopBar';
import OwnerFinder from '@/components/OwnerFinder';

export const metadata: Metadata = { title: 'Owner login — Garahe', robots: { index: false } };

/** Owners log in on their own portal's /admin. This page just takes them there. */
export default function Page() {
  return (
    <>
      <TopBar title="Garahe" right={<Link className="btn sm dark" href="/signup">Create your portal</Link>} />
      <main className="wrap" style={{ maxWidth: 460, marginTop: 64 }}>
        <OwnerFinder />
      </main>
    </>
  );
}
