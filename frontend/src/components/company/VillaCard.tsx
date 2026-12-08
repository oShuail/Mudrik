'use client';
// One villa from a design office's own work: the photo (or a drawn front in its look) and the facts.
import type {ReactNode} from 'react';
import VillaFacade from './VillaFacade';
import {COMPANY_TEXT} from '../../lib/companyText';
import {num} from '../../lib/scope';
import {workImageUrl, type VillaWork} from '../../lib/studio';
import {usePanelText} from '../../lib/usePlatformLang';

export default function VillaCard({work, slug, bust, children}: {work: VillaWork; slug: string; bust?: string; children?: ReactNode}) {
  const {lang} = usePanelText();
  const w = COMPANY_TEXT[lang].works;
  return (
    <article className="mk-card mk-work" data-style={work.style}>
      <div className="mk-work-art">
        {work.has_image
          ? <img src={workImageUrl(slug, work.id, bust)} alt={work.title} loading="lazy" />
          : <VillaFacade style={work.style} floors={work.floors} />}
        <span className="mk-work-style">{w.styles[work.style]}</span>
      </div>
      <div className="mk-work-body">
        <h3><bdi>{work.title}</bdi></h3>
        <p className="mk-muted"><bdi>{[work.district, work.city].filter(Boolean).join('، ')}</bdi>{work.year ? <> · <bdi>{work.year}</bdi></> : null}</p>
        <ul className="mk-work-facts">
          <li><bdi>{num(work.built_area_m2, lang)}</bdi> {w.m2}</li>
          <li>{w.floorsN(work.floors)}</li>
          {work.bedrooms != null && <li>{w.rooms(work.bedrooms)}</li>}
          <li data-status={work.status}>{w.statuses[work.status]}</li>
        </ul>
        {work.extras.length > 0 && <p className="mk-work-extras">{work.extras.map(x => <span key={x}><bdi>{x}</bdi></span>)}</p>}
        {children}
      </div>
    </article>
  );
}

