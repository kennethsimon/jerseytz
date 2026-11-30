'use client';

import { useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { normalizeSearch } from '../../lib/search';
import { faqCategories, type FaqCategory } from '../../lib/support/content';
import { Action, Breadcrumb, Intro, SectionLinks } from './SupportPage';

export function HelpCenter({ managedCategories }: { managedCategories?: readonly FaqCategory[] }) {
  const activeCategories = managedCategories?.length ? managedCategories : faqCategories;
  const [query, setQuery] = useState('');
  const terms = normalizeSearch(query).split(' ').filter(Boolean);
  const searching = terms.length > 0;
  const results = activeCategories.map(category => ({
    ...category,
    entries: category.entries.filter(entry => {
      const text = normalizeSearch([category.title, entry.question, entry.answer, entry.keywords].join(' '));
      return terms.every(term => text.includes(term));
    }),
  })).filter(category => category.entries.length);
  const count = results.reduce((sum, category) => sum + category.entries.length, 0);

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: activeCategories.flatMap(cat =>
      cat.entries.map(entry => ({
        '@type': 'Question',
        name: entry.question,
        acceptedAnswer: { '@type': 'Answer', text: entry.answer },
      })),
    ),
  };

  return <div className="shell support-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
    <Breadcrumb title="Help Center" />
    <Intro title="How can we help?" kicker="Help Center">
      <p>Find answers about jerseys, sizing, printing and the checkout preview.</p>
      <label className="support-search">
        <Search size={20} aria-hidden="true" />
        <span className="support-visually-hidden">Search help articles</span>
        <input type="search" placeholder="Search sizes, delivery, returns…" value={query} maxLength={100} onChange={event => setQuery(event.target.value)} />
      </label>
    </Intro>
    <div className="support-columns">
      {results.length > 0 && <SectionLinks sections={results} label="Browse topics" />}
      <div className="support-reading">
        <div aria-live="polite">{searching && <p className="support-search-count">{count} {count === 1 ? 'answer' : 'answers'} found</p>}</div>
        {count === 0 && <div className="support-notice">Try a topic such as sizing, printing or delivery.</div>}
        {results.map(({ id, title, entries }) => <section className="support-faq" id={id} key={id}>
          <h2>{title}</h2>
          {entries.map(({ question, answer, link }) => <details key={question}>
            <summary>{question}<ChevronDown size={17} aria-hidden="true" /></summary>
            <div><p>{answer}</p>{link && <Action {...link} />}</div>
          </details>)}
        </section>)}
        <section className="support-callout">
          <h2>Still need help?</h2>
          <p>Find contact options and see which details to have ready.</p>
          <Action primary href="/contact" label="Contact JerseyTZ" />
        </section>
      </div>
    </div>
  </div>;
}
