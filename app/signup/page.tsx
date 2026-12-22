import type { Metadata } from 'next';
import TopBar from '@/components/TopBar';
import SignupForm from '@/components/SignupForm';

export const metadata: Metadata = { title: 'Create your rental portal — Garahe' };

export default function Page() {
  return (
    <>
      <TopBar title="Garahe" />
      <main className="wrap" style={{ maxWidth: 620, paddingBottom: 64 }}>
        <h1 className="mt32" style={{ fontSize: 30 }}>Create your booking portal</h1>
        <p className="muted mt8">Your portal is a separate site for your business only: your fleet, your rates, your calendar.</p>
        <SignupForm />
      </main>
    </>
  );
}
