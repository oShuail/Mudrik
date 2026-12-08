// "Like the look of another app?": 1 to 3 reference screenshots, measured into a theme the client
// reviews before it is applied (the impact card shows it).
import {useState} from 'react';
import {uploadReferences, type SessionView} from '../lib/api';
import {GUIDE_TEXT} from '../lib/guideText';
import {usePanelText} from '../lib/usePlatformLang';

export default function ReferenceUpload({sessionId,version,onChange,onNote}: {
  sessionId:string; version:number; onChange:(v:SessionView,n:string)=>void; onNote:(s:string)=>void
}) {
  const {lang} = usePanelText();
  const t = GUIDE_TEXT[lang].ref;
  const [files,setFiles] = useState<File[]>([]);
  const [busy,setBusy] = useState(false);
  return (
    <form className="mk-card mk-ref" data-section="reference-upload" onSubmit={async e=>{
      e.preventDefault(); setBusy(true);
      try { onChange(await uploadReferences(sessionId,version,files), t.review); }
      catch(err) { onNote(String(err)); } finally { setBusy(false); }
    }}>
      <div><strong>{t.title}</strong><p className="mk-muted">{t.body}</p></div>
      <div className="mk-ref-row">
        <label className="mk-btn mk-btn-ghost mk-btn-sm mk-upload">
          {files.length ? t.chosen(files.length) : t.pick}
          <input type="file" multiple hidden accept="image/png,image/jpeg,image/webp" onChange={e=>setFiles(Array.from(e.target.files ?? []))}/>
        </label>
        <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" disabled={busy || !files.length || files.length > 3}>{t.go}</button>
      </div>
    </form>
  );
}
