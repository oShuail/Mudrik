'use client';
// 3.2: the prototype iframe. Shows the coffee fixture until the parent page sends a spec.
import {useEffect, useLayoutEffect, useState} from 'react';
import fixture from '../../../../contracts/example_spec.json';
import Prototype from '../../components/Prototype';
import type {AppSpec} from '../../lib/contracts';
import {isToPreview, type FromPreview} from '../../lib/previewBridge';

/** Logical width of the phone the prototype is laid out for (iPhone 12 to 15 size). */
const PHONE_WIDTH = 390;

export default function Preview() {
  const [spec, setSpec] = useState<AppSpec>(fixture as AppSpec);
  const [editMode, setEditMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [goto, setGoto] = useState<{screen: string; n: number} | undefined>(undefined);

  // The app is designed for a real 390 px wide phone. Frames narrower than that (the client stage shrinks the
  // phone to fit short screens) scale the whole app down instead of squeezing a phone layout into fewer pixels.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add('p-frame');
    const fit = () => root.style.setProperty('--pz', String(Math.min(1, window.innerWidth / PHONE_WIDTH)));
    fit();
    window.addEventListener('resize', fit);
    return () => { window.removeEventListener('resize', fit); root.classList.remove('p-frame'); root.style.removeProperty('--pz'); };
  }, []);

  useEffect(() => {
    const post = (msg: FromPreview) => {
      if (window.parent !== window) window.parent.postMessage(msg, window.location.origin);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !isToPreview(event.data)) return;
      setSpec(event.data.spec);
      setEditMode(event.data.editMode);
      setSelectedId(event.data.selectedId);
      if (event.data.goto) setGoto(event.data.goto);
    };
    window.addEventListener('message', onMessage);
    post({type: 'mudrik:ready'});
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const onSelect = (componentId: string) => {
    setSelectedId(componentId);
    if (window.parent !== window) {
      window.parent.postMessage({type: 'mudrik:select', componentId} satisfies FromPreview, window.location.origin);
    }
  };

  return <Prototype spec={spec} editMode={editMode} selectedId={selectedId} onSelect={onSelect} goto={goto} />;
}
