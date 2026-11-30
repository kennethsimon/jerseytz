'use client';

import { useState } from 'react';
import { measurements, measurementUnits, sizingBrands, tapeFit, verifiedSizeCharts, type SizeAudience, type VerifiedSizeChart } from '../../lib/sizing';
import { Breadcrumb, Intro, SectionLinks } from './SupportPage';

const sections = [
  { id: 'measure', title: 'How to measure' },
  { id: 'fit', title: 'Jersey fit' },
  { id: 'brand', title: 'Brand measurements' },
];

export function SizeGuide({ managedCharts }: { managedCharts?: readonly VerifiedSizeChart[] }) {
  const [brand, setBrand] = useState('');
  const [audience, setAudience] = useState<SizeAudience>('adult');
  const sourceCharts = managedCharts?.length ? managedCharts : verifiedSizeCharts;
  const charts = sourceCharts.filter(chart => chart.brand === brand && chart.audience === audience);

  return <div className="shell support-page">
    <Breadcrumb title="Size guide" />
    <Intro title="Find your jersey fit" kicker="Jersey size guide"><p>Have a soft tape measure and a jersey you already wear comfortably to hand.</p></Intro>
    <div className="support-columns">
      <SectionLinks sections={sections} />
      <div className="support-reading">
        <section id="measure">
          <h2>How to measure</h2>
          <p>Measure over a thin layer. {tapeFit}</p>
          <dl className="support-measurements">{Object.values(measurements).map(({ label, instruction }) => <div key={label}><dt>{label}</dt><dd>{instruction}</dd></div>)}</dl>
        </section>
        <section id="fit">
          <h2>Jersey fit</h2>
          <p>Jersey cuts vary by brand, season and edition. Player editions may sit closer to the body than fan editions. Check the product’s listed edition and compare it with a jersey you like.</p>
          <p>For youth jerseys, measure the wearer and refer to the brand’s youth chart for the exact shirt when available.</p>
        </section>
        <section id="brand">
          <h2>Brand measurements</h2>
          <div className="support-form-grid">
            <label className="support-field">Brand<select value={brand} onChange={event => setBrand(event.target.value)}><option value="">Choose a brand</option>{sizingBrands.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <label className="support-field">Sizing<select value={audience} onChange={event => setAudience(event.target.value === 'youth' ? 'youth' : 'adult')}><option value="adult">Adult</option><option value="youth">Youth</option></select></label>
          </div>
          <div aria-live="polite">
            {charts.length === 0 ? <p className="support-notice">{brand ? 'A verified chart for this selection is unavailable.' : 'Choose a brand and sizing group to check for a verified chart.'} Use a verified manufacturer chart for the exact edition when available.</p> :
              charts.map(chart => {
                const hasWaist = chart.rows.some(row => row.waist);
                const hasLength = chart.rows.some(row => row.length);
                return <div className="support-chart" key={chart.edition}>
                  <table><caption>{chart.edition} · {measurementUnits[chart.unit]}</caption>
                    <thead><tr><th scope="col">Size</th><th scope="col">Chest</th>{hasWaist && <th scope="col">Waist</th>}{hasLength && <th scope="col">Jersey length</th>}</tr></thead>
                    <tbody>{chart.rows.map(row => <tr key={row.size}><th scope="row">{row.size}</th><td>{row.chest}</td>{hasWaist && <td>{row.waist ?? '—'}</td>}{hasLength && <td>{row.length ?? '—'}</td>}</tr>)}</tbody>
                  </table>
                  <a href={chart.source}>Manufacturer source</a>
                </div>;
              })}
          </div>
        </section>
      </div>
    </div>
  </div>;
}
