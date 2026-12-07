'use client';
// The client's prototype in a device frame. It is the same /preview renderer the workspace uses:
// the App Spec goes in over postMessage, taps in edit mode come back as a selected component id.
import {useCallback, useEffect, useRef} from 'react';
import type {AppSpec} from '../../lib/contracts';
import {isFromPreview, type ToPreview} from '../../lib/previewBridge';

export type Device = 'phone' | 'tablet';

export default function PhonePreview({spec, device = 'phone', editMode = false, selectedId = null, onSelect, title}: {
  spec: AppSpec | null; device?: Device; editMode?: boolean; selectedId?: string | null;
  onSelect?: (id: string) => void; title: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);

  const push = useCallback(() => {
    if (!spec || !frame.current?.contentWindow) return;
    const msg: ToPreview = {type: 'mudrik:spec', spec, editMode, selectedId};
    frame.current.contentWindow.postMessage(msg, window.location.origin);
  }, [spec, editMode, selectedId]);

  useEffect(() => { push(); }, [push]);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.origin !== window.location.origin || !isFromPreview(event.data)) return;
      if (event.data.type === 'mudrik:ready') push();
      else onSelect?.(event.data.componentId);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [push, onSelect]);

  return (
    <div className={`mk-device mk-device-${device}`}>
      <iframe ref={frame} className="phone" title={title} src="/preview" onLoad={push} />
    </div>
  );
}
