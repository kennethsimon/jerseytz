'use client';

import { useState, type KeyboardEvent } from 'react';
import type { Range, RevenuePoint } from '../lib/dashboard';
import { DataTable } from './Tables';
import { formatDate, formatMoney, formatMonth, formatPeriod } from '../lib/format';

const width = 1000;
const height = 240;

function upperBound(value: number) {
  if (!value) return 4_000;
  const roughStep = value / 4;
  const power = 10 ** Math.floor(Math.log10(roughStep));
  const step = [1, 2, 2.5, 5, 10].find(factor => factor * power >= roughStep) ?? 10;
  return step * power * 4;
}

function axisLabel(value: number) {
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toPrecision(3))}m`;
  if (value >= 1_000) return `${Number((value / 1_000).toPrecision(3))}k`;
  return String(value);
}

export function RevenueChart({ series, aggregation }: { series: readonly RevenuePoint[]; aggregation: Range['aggregation'] }) {
  const [hover, setHover] = useState<number>();
  const [focus, setFocus] = useState<number>();
  const [tabStop, setTabStop] = useState(0);
  const active = hover ?? focus;
  const ceiling = upperBound(Math.max(0, ...series.map(point => point.revenue)));
  const segment = width / Math.max(series.length, 1);
  const points = series.map((point, index) => ({ x: segment * (index + .5), y: height - point.revenue / ceiling * height }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(' ');
  const activePoint = active === undefined ? undefined : points[active];
  const activeValue = active === undefined ? undefined : series[active];
  const step = Math.max(1, Math.ceil(series.length / 6));
  const labels = series.length < 8 ? series.map((_, index) => index)
    : series.map((_, index) => index).filter(index => index === 0 || index === series.length - 1 ||
      (index % step === 0 && index < series.length - step / 2));
  const label = (point: RevenuePoint) => aggregation === 'month' ? formatMonth(point.start) : formatDate(point.start);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const positions: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: series.length - 1 };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    setHover(undefined);
    const next = Math.max(0, Math.min(positions[event.key], series.length - 1));
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
  }

  return <><div className="admin-chart" role="group" aria-label="Revenue over time in Tanzanian shillings">
    <div className="admin-chart-y" aria-hidden="true">{[4, 3, 2, 1, 0].map(tick => <span key={tick}>{axisLabel(ceiling * tick / 4)}</span>)}</div>
    <div className="admin-chart-plot">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {[0, 1, 2, 3, 4].map(tick => <line key={tick} className="admin-chart-grid" x1={0} x2={width} y1={tick * height / 4} y2={tick * height / 4} vectorEffect="non-scaling-stroke" />)}
        {series.length > 0 && <polygon className="admin-chart-area" points={`${points[0].x},${height} ${line} ${points.at(-1)?.x},${height}`} />}
        <polyline className="admin-chart-line" points={line} vectorEffect="non-scaling-stroke" />
        {activePoint && <line className="admin-chart-crosshair" x1={activePoint.x} x2={activePoint.x} y1={activePoint.y} y2={height} vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="admin-chart-targets" style={{ gridTemplateColumns: `repeat(${Math.max(series.length, 1)}, minmax(0, 1fr))` }}>
        {series.map((point, index) => <button key={point.start} type="button"
          style={{ '--point-y': `${points[index].y / height * 100}%` } as React.CSSProperties}
          data-active={active === index || undefined} tabIndex={index === tabStop ? 0 : -1}
          onPointerEnter={() => setHover(index)} onPointerLeave={() => setHover(undefined)}
          onFocus={() => { setFocus(index); setTabStop(index); }} onBlur={() => setFocus(undefined)}
          onKeyDown={event => moveFocus(event, index)}
          aria-label={`${formatPeriod(point.start, point.end)}, ${formatMoney(point.revenue)} revenue`} />)}
      </div>
      {activeValue && activePoint && <div className="admin-chart-tooltip" aria-hidden="true"
        style={{ left: `${activePoint.x / width * 100}%`, top: `${activePoint.y / height * 100}%` }}
        data-left={activePoint.x < 240 || undefined} data-right={activePoint.x > 760 || undefined}>
        <span>{formatPeriod(activeValue.start, activeValue.end)}</span><strong>{formatMoney(activeValue.revenue)}</strong>
      </div>}
      <div className="admin-chart-x" aria-hidden="true">{labels.map(index => <span key={index}
        className={index === 0 ? 'admin-axis-first' : index === series.length - 1 ? 'admin-axis-last' : undefined}
        style={{ left: `${points[index].x / width * 100}%` }}>{label(series[index])}</span>)}</div>
    </div>
  </div>
    <details className="admin-chart-data">
      <summary>View revenue data</summary>
      <DataTable label="Revenue data" columns={['Period', 'Revenue (TZS)']}>
        {series.map(point => <tr key={point.start}>
          <th scope="row">{formatPeriod(point.start, point.end)}</th>
          <td>{formatMoney(point.revenue)}</td>
        </tr>)}
      </DataTable>
    </details>
  </>;
}
