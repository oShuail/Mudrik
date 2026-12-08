'use client';
// What the company builds and does not build, for the AI assistant in every client chat.
import CompanyFrame from '../../../components/company/CompanyFrame';
import ContextEditor from '../../../components/platform/ContextEditor';
import Icon from '../../../components/platform/Icon';
import {COMPANY_TEXT} from '../../../lib/companyText';
import {saveContext} from '../../../lib/studio';
import {useShellLang} from '../../../lib/usePlatformLang';

function Tips() {
  const {lang} = useShellLang();
  const k = COMPANY_TEXT[lang].ai;
  return (
    <aside className="mk-card mk-how-card">
      <h2 className="mk-card-title"><Icon name="spark" size={18} />{k.tips}</h2>
      <ol>{k.tipItems.map(x => <li key={x}>{x}</li>)}</ol>
    </aside>
  );
}

export default function AiPage() {
  return (
    <CompanyFrame active="companyAi" page="ai">
      {({profile, reload}) => (
        <div className="mk-works-layout">
          <div className="mk-works-main">
            <ContextEditor value={profile.context} editable={profile.role === 'admin'}
              onSave={async v => { await saveContext(v); reload(); }} />
          </div>
          <Tips />
        </div>
      )}
    </CompanyFrame>
  );
}
