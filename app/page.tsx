import Link from 'next/link';
import TopBar from '@/components/TopBar';
import CarArt from '@/components/CarArt';

/** Garahe's own page, for rental owners. Renters never land here: they arrive on a business's portal link. */
export default function Landing() {
  return (
    <>
      <TopBar title="Garahe" right={<><Link className="btn sm ghost" href="/dashboard">Owner login</Link><Link className="btn sm dark" href="/signup">Create your portal</Link></>} />
      <main className="wrap">
        <section className="lhero">
          <div>
            <span className="pill accent">For car rental businesses in the Philippines</span>
            <h1 className="mt16">Your own booking site. Your fleet only.</h1>
            <p className="mt16">
              Get a branded booking portal for your rental business and share its link on Facebook, Instagram and TikTok.
              Renters who open it see only your cars, your rates and your open dates. Messenger and walk-in deals go on
              the same calendar, so a car can never be booked twice.
            </p>
            <div className="row wraps mt24">
              <Link className="btn primary" href="/signup">Create your portal, free</Link>
              <Link className="btn" href="/dashboard">I already have one</Link>
            </div>
          </div>
          <div className="card pad" style={{ background: 'linear-gradient(180deg,#fff, #f1f2f4)' }}>
            <div className="small muted">yourbusiness.garahe.co</div>
            <CarArt type="SUV" color="#0f8b8d" width="100%" />
            <div className="row between mt12">
              <div>
                <div className="bold">Your cars, your brand</div>
                <div className="small muted">No other businesses on your page</div>
              </div>
              <span className="pill good">Available</span>
            </div>
          </div>
        </section>

        <section className="feat mt16">
          <div className="card pad">
            <h3>One portal per business</h3>
            <p className="muted small">Each business gets its own address, colours, fleet, bookings and admin PIN. Nothing is shared between businesses.</p>
          </div>
          <div className="card pad">
            <h3>No double bookings</h3>
            <p className="muted small">Portal requests, Messenger deals, walk-ins and maintenance all pass one overlap check, with your turnaround buffer.</p>
          </div>
          <div className="card pad">
            <h3>360° car viewing</h3>
            <p className="muted small">Renters drag to spin the car, switch paint colours and view it in AR on their phone.</p>
          </div>
        </section>

        <section className="card pad mt24">
          <h2 style={{ fontSize: 22 }}>See two example portals</h2>
          <p className="small muted mt8">Two separate fictional businesses. Each link shows only that business's fleet. Admin PIN for both demos: 1234.</p>
          <div className="grid2 mt16">
            <div className="card pad" style={{ boxShadow: 'none' }}>
              <div className="row"><span className="logo" style={{ background: '#ff5a1f' }}>SC</span><div><div className="bold">Sakay Car Rentals</div><div className="tiny muted">Parañaque · 14 cars</div></div></div>
              <div className="row wraps mt12"><Link className="btn sm" href="/sakay-rentals">Renter portal</Link><Link className="btn sm ghost" href="/sakay-rentals/admin">Admin</Link></div>
            </div>
            <div className="card pad" style={{ boxShadow: 'none' }}>
              <div className="row"><span className="logo" style={{ background: '#0f8b8d' }}>BC</span><div><div className="bold">Bayani Car Rentals Cebu</div><div className="tiny muted">Cebu City · 5 cars</div></div></div>
              <div className="row wraps mt12"><Link className="btn sm" href="/bayani-rentals">Renter portal</Link><Link className="btn sm ghost" href="/bayani-rentals/admin">Admin</Link></div>
            </div>
          </div>
        </section>
      </main>
      <footer className="wrap footer">
        Garahe MVP demo · Sample businesses, fleets and bookings are fictional ·
        3D model “CarConcept” by Eric Chadwick / Darmstadt Graphics Group, CC BY 4.0, via Khronos glTF Sample Assets.
      </footer>
    </>
  );
}
