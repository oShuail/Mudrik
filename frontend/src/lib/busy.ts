// A count of API requests in flight, so the shell can show a progress bar while anything loads.
type Listener = (n: number) => void;
let inflight = 0;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach(l => l(inflight));

export function onBusy(l: Listener): () => void {
  listeners.add(l);
  l(inflight);
  return () => { listeners.delete(l); };
}

/** fetch, counted. Every API helper (lib/api.ts, lib/brief.ts, lib/studio.ts) goes through this. */
export function trackedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  inflight += 1;
  emit();
  return fetch(input, init).finally(() => { inflight = Math.max(0, inflight - 1); emit(); });
}
