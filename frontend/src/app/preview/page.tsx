'use client';
// 3.2: the prototype iframe. Shows the coffee fixture until the parent page sends a spec.
import {useEffect, useState} from 'react';
import fixture from '../../../../contracts/example_spec.json';
import Prototype from '../../components/Prototype';
import type {AppSpec} from '../../lib/contracts';
import {isToPreview, type FromPreview} from '../../lib/previewBridge';

export default function Preview() {
  const [spec, setSpec] = useState<AppSpec>(fixture as AppSpec);
  const [editMode, setEditMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [goto, setGoto] = useState<{screen: string; n: number} | undefined>(undefined);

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
