import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight } from 'lucide-react';
import type { InformationPage, SupportLink } from '../../lib/support/content';

export function Breadcrumb({ title }: { title: string }) {
  return <nav className="support-breadcrumb" aria-label="Breadcrumb">
    <Link href="/">Home</Link><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">{title}</span>
  </nav>;
}

export function Intro({ title, kicker, children }: { title: string; kicker: string; children: ReactNode }) {
  return <header className="support-intro">
    <p className="support-kicker">{kicker}</p>
    <h1>{title}</h1>
    <div className="support-lede">{children}</div>
  </header>;
}

export function Action({ href, label, primary = false }: SupportLink & { primary?: boolean }) {
  return <Link className={primary ? 'support-button' : 'support-action'} href={href}>{label}<ArrowRight size={16} aria-hidden="true" /></Link>;
}

export function SectionLinks({ sections, label = 'On this page' }: { sections: readonly { id: string; title: string }[]; label?: string }) {
  return <nav aria-label={label} className="support-index">
    <p>{label}</p>
    <ul>{sections.map(({ id, title }) => <li key={id}><a href={`#${id}`}>{title}<ChevronRight aria-hidden="true" size={14} /></a></li>)}</ul>
  </nav>;
}

export function Information({ content, topics }: { content: InformationPage; topics?: ReactNode }) {
  return <div className="shell support-page">
    <Breadcrumb title={content.title} />
    <Intro title={content.title} kicker={content.kicker}><p>{content.intro}</p></Intro>
    <div className="support-columns">
      <SectionLinks sections={content.sections} />
      <div className="support-reading">
        {content.notice && <p className="support-notice">{content.notice}</p>}
        {content.sections.map(({ id, title, body, link }) => <section id={id} key={id}>
          <h2>{title}</h2>
          {body.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          {link && <Action {...link} />}
        </section>)}
        {topics}
      </div>
    </div>
  </div>;
}
