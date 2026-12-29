'use client';

import { useParams } from 'next/navigation';
import { useRef, useState } from 'react';

/** Check page: plays touch swipes and taps on the real landing page, at phone size, and lists what happened. */
export default function Page() {
  const { slug } = useParams<{ slug: string }>();
  const frame = useRef<HTMLIFrameElement>(null);
  const [rows, setRows] = useState<string[]>([]);

  async function play() {
    const w = frame.current!.contentWindow as Window & typeof globalThis;
    const doc = w.document;
    const add = (t: string) => setRows((r) => [...r, t]);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // Made-up pointers can't be captured; the deck works the same without it.
    w.Element.prototype.setPointerCapture = () => {};
    const deck = doc.querySelector('[aria-roledescription=carousel]') as HTMLElement;
    const where = () => [...deck.querySelectorAll('p')].map((p) => p.textContent).find((t) => / of /.test(t ?? ''));
    const button = () => [...deck.querySelectorAll('button')].at(-1) as HTMLButtonElement;
    const fire = (el: Element, type: string, x: number, y: number) =>
      el.dispatchEvent(new w.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
    let opened = 0;
    doc.addEventListener('click', (e) => {
      if ((e.target as Element).closest('a') && !e.defaultPrevented) opened++;
      if ((e.target as Element).closest('a')) e.preventDefault();
    });
    const at = (x: number, y: number) => doc.elementFromPoint(x, y)!;
    // Like a phone: a swipe ends without a click, a tap ends with one.
    const swipe = async (dx: number) => {
      const el = at(195, 330);
      fire(el, 'pointerdown', 195, 330);
      for (let i = 1; i <= 8; i++) {
        await wait(16);
        fire(el, 'pointermove', 195 + (dx * i) / 8, 330 + i);
      }
      fire(el, 'pointerup', 195 + dx, 338);
      await wait(900);
    };
    const tap = async (el: Element, x: number, y: number) => {
      fire(el, 'pointerdown', x, y);
      await wait(40);
      fire(el, 'pointerup', x, y);
      el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y }));
      await wait(700);
    };

    add(`screen ${w.innerWidth} x ${w.innerHeight}`);
    add(`start: ${where()}`);
    await swipe(-150);
    add(`after swipe left: ${where()}, car pages opened: ${opened}`);
    await swipe(-150);
    add(`after swipe left: ${where()}, car pages opened: ${opened}`);
    await swipe(150);
    add(`after swipe right: ${where()}, car pages opened: ${opened}`);
    add(`button before the tap: ${button().textContent}`);
    await tap(button(), 60, 500);
    add(`button after one tap: ${button().textContent}`);
    await swipe(-150);
    await tap(at(195, 330), 195, 330);
    add(`one tap on the car after a swipe: ${where()}, car pages opened: ${opened}`);
    add('done');
  }

  return (
    <div style={{ display: 'flex', gap: 16, padding: 8 }}>
      <iframe ref={frame} src={`/${slug}`} title="Landing page" style={{ width: 390, height: 780, border: 0, flex: 'none' }} />
      <div>
        <button className="btn" onClick={play}>
          Play
        </button>
        <ol style={{ lineHeight: 1.7 }}>
          {rows.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
