// "Like the look of another app?": 1 to 3 reference screenshots, measured into a theme the client
// reviews before it is applied (the impact card shows it). Works before the first prototype too
// (``version`` null): the server keeps the look and proposes it together with the first version.
import {useEffect, useMemo, useState} from 'react';
import {uploadReferences, type SessionView} from '../lib/api';
import {GUIDE_TEXT} from '../lib/guideText';
import {usePanelText} from '../lib/usePlatformLang';

const MAX_FILES = 3;
const MAX_BYTES = 6 * 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export default function ReferenceUpload({sessionId,version,onChange,onNote}: {
  sessionId:string; version:number | null; onChange:(v:SessionView,n:string)=>void; onNote:(s:string)=>void
}) {
  const {lang} = usePanelText();
  const t = GUIDE_TEXT[lang].ref;
  const early = version === null;
  const [files,setFiles] = useState<File[]>([]);
  const [busy,setBusy] = useState(false);
  const [problem,setProblem] = useState('');
  const [saved,setSaved] = useState(0);
  const previews = useMemo(() => files.map(f => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach(u => URL.revokeObjectURL(u)), [previews]);

  const choose = (list: File[]) => {
    if (list.length > MAX_FILES) return setProblem(t.tooMany);
    if (list.some(f => !TYPES.includes(f.type))) return setProblem(t.badType);
    if (list.some(f => f.size > MAX_BYTES)) return setProblem(t.tooBig);
    setProblem(''); setFiles(list);
  };
  return (
    <form className="mk-card mk-ref" data-section="reference-upload" data-early={early ? 'true' : undefined} onSubmit={async e=>{
      e.preventDefault(); setBusy(true); setProblem('');
      try {
        const view = await uploadReferences(sessionId,version,files);
        const n = files.length;
        if (early) { setSaved(n); setFiles([]); }
        onChange(view, early ? t.saved(n) : t.review);
      }
      catch(err) { const m = err instanceof Error ? err.message : String(err); setProblem(m); onNote(m); } finally { setBusy(false); }
    }}>
      <div><strong>{t.title}</strong><p className="mk-muted">{saved && !files.length ? t.saved(saved) : t.body}</p></div>
      {files.length > 0 && (
        <ul className="mk-ref-thumbs" aria-label={t.chosen(files.length)}>
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <img src={previews[i]} alt="" />
              <button type="button" aria-label={`${t.remove}: ${f.name}`} title={t.remove} onClick={() => choose(files.filter((_, j) => j !== i))}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="mk-ref-row">
        <label className="mk-btn mk-btn-ghost mk-btn-sm mk-upload">
          {files.length ? t.chosen(files.length) : t.pick}
          <input type="file" multiple hidden accept="image/png,image/jpeg,image/webp" onChange={e=>{ choose(Array.from(e.target.files ?? [])); e.target.value = ''; }}/>
        </label>
        <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" disabled={busy || !files.length}>{early ? t.goEarly : t.go}</button>
      </div>
      {problem && <p role="alert" className="mk-note">{problem}</p>}
    </form>
  );
}
