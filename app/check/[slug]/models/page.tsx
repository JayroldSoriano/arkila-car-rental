'use client';

import { useEffect, useState } from 'react';
import { loadModelViewer } from '@/components/FleetModel';
import { FLEET_MODELS } from '@/lib/fleetModels';

/** Check page: opens every make-and-model file in the real viewer, one at a time, and lists what came back. */
export default function Page() {
  const [rows, setRows] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    const add = (t: string) => alive && setRows((r) => [...r, t]);
    (async () => {
      add(`3D drawing: ${document.createElement('canvas').getContext('webgl2') ? 'yes' : 'none'}`);
      await loadModelViewer();
      for (const m of FLEET_MODELS) {
        if (!alive) return;
        const mv = document.createElement('model-viewer') as HTMLElement & {
          src: string;
          getDimensions(): { x: number; y: number; z: number };
          model?: { materials: { name: string }[] };
        };
        mv.style.cssText = 'display:block;width:320px;height:200px';
        mv.setAttribute('loading', 'eager');
        document.body.appendChild(mv);
        const at = performance.now();
        const got = await new Promise<string>((done) => {
          mv.addEventListener('load', () => {
            const d = mv.getDimensions();
            done(`loaded, ${d.x.toFixed(2)} x ${d.y.toFixed(2)} x ${d.z.toFixed(2)} m, ${mv.model?.materials.length ?? 0} materials`);
          });
          mv.addEventListener('error', () => done('FAILED'));
          setTimeout(() => done('TIMED OUT'), 30000);
          mv.src = m.file;
        });
        mv.remove();
        add(`${m.key}: ${got}, ${Math.round(performance.now() - at)} ms`);
      }
      add('done');
    })();
    return () => {
      alive = false;
    };
  }, []);
  return (
    <ul style={{ padding: 24, lineHeight: 1.7 }}>
      {rows.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ul>
  );
}
