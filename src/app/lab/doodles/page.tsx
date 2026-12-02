import { notFound } from 'next/navigation';
import { LANDING_RUNNERS } from '@/data/landingRunners';

// Dev-only: every landing-page runner on its own, large, with its redrawn frames shuffling and
// its side-to-side rock, to judge how each haircut sits on the head. Not part of the product.
// (Drawings: scripts/landing-doodles.mjs. Motion: .boil and .runner__rock in globals.css.)
export default function DoodleLabPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  const others = ['me', 'me-cut', 'barber', 'bubble-want', 'bubble-heard', 'dot', 'cursor-hand', 'cursor-grab', 'cursor-scissors', 'cursor-snip', 'cursor-thumb'];
  return (
    <main className="doodle-lab">
      <h1>Walkers and their haircuts</h1>
      <p>Top row: moving as on the page (three redraws in turn, rocking). Bottom row: the same, standing still, to check the fit.</p>
      {[true, false].map((moving) => (
        <div key={String(moving)} className="doodle-lab__row">
          {LANDING_RUNNERS.map((runner, k) => (
            <figure key={runner.strip}>
              <span className="doodle-lab__runner" style={{ '--i': k } as React.CSSProperties}>
                <span className={moving ? 'runner__rock' : undefined} style={{ display: 'block', width: '100%', height: '100%' }}>
                  <span className="boil" style={{ '--strip': `url(/landing_doodles/${runner.strip}.webp)`, backgroundImage: `url(/landing_doodles/${runner.strip}.webp)`, ...(moving ? {} : { animation: 'none' }) } as React.CSSProperties} />
                </span>
              </span>
              <figcaption><b>{k + 1}. {runner.hair}</b><span>{runner.view}</span></figcaption>
            </figure>
          ))}
        </div>
      ))}
      <h2>The rest of the cast</h2>
      <div className="doodle-lab__row">
        {others.map((name) => (
          <figure key={name}>
            <span className="doodle-lab__other"><span className="boil" style={{ '--strip': `url(/landing_doodles/${name}.webp)`, backgroundImage: `url(/landing_doodles/${name}.webp)` } as React.CSSProperties} /></span>
            <figcaption><b>{name}</b></figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}
