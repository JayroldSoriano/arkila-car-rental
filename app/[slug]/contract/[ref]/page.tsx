import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { isOwner } from '@/lib/auth';
import { readFile } from '@/lib/files';
import { currentRenter } from '@/lib/renter';
import { readTenant } from '@/lib/store';
import { fmtRange, peso } from '@/lib/time';
import PrintButton from '@/components/PrintButton';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Signed rental agreement', robots: { index: false } };

interface SignedCopy {
  title: string;
  version: number;
  text: string;
  sha256: string;
  signerName: string;
  signatureImage: string;
  signedAt: string;
  renterPhone: string;
  start: string;
  end: string;
  total: number;
  ip: string;
  userAgent: string;
}

/** The signed copy of a booking's agreement. Only the business owner and the renter who signed can open it. */
export default async function Page({ params }: { params: Promise<{ slug: string; ref: string }> }) {
  const { slug, ref } = await params;
  const db = await readTenant(slug);
  const b = db?.bookings.find((x) => x.id === ref);
  if (!db || !b?.contract) notFound();
  const owner = await isOwner(db.tenant);
  const renter = await currentRenter(db);
  if (!owner && !(renter && renter.id === b.renterId)) notFound();

  let copy: SignedCopy;
  try {
    copy = JSON.parse((await readFile(b.contract.key)).toString('utf8')) as SignedCopy;
  } catch {
    notFound();
  }
  const car = db.cars.find((c) => c.id === b.carId);
  const signed = new Date(copy.signedAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'long', timeStyle: 'short' });

  return (
    <main className="contract-doc">
      <div className="contract-bar no-print">
        <span className="small muted">
          Booking {b.id} · {db.tenant.name}
        </span>
        <PrintButton />
      </div>
      <h1>{copy.title}</h1>
      <p className="small muted">
        {car?.name} · {fmtRange(copy.start, copy.end)} · {peso(copy.total)} · version {copy.version}
      </p>
      <div className="contract-text">{copy.text}</div>
      <section className="contract-sign">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={copy.signatureImage} alt={`Signature of ${copy.signerName}`} />
        <div>
          <b>{copy.signerName}</b>
          <div className="small">Renter · {copy.renterPhone}</div>
          <div className="small">Signed electronically on {signed} (Manila time)</div>
        </div>
      </section>
      <p className="tiny muted contract-audit">
        Document fingerprint (SHA-256): {copy.sha256}
        {owner && (
          <>
            <br />
            Signed from IP {copy.ip || 'unknown'} · {copy.userAgent}
          </>
        )}
      </p>
    </main>
  );
}
