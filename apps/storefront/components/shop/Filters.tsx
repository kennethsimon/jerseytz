import { useId, useState, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { filterLabels, type FacetCounts, type Filter, type FilterOptions, type Filters } from '../../lib/shop';

type Props = {
  options: FilterOptions;
  groups: Filter[];
  counts: FacetCounts;
  teamLabel: string;
  filters: Filters;
  min?: number;
  max?: number;
  onToggle: (key: Filter, value: string) => void;
  onPrice: (min: string, max: string) => void;
};

export function FilterGroups({ options, groups, counts, teamLabel, filters, min, max, onToggle, onPrice }: Props) {
  const facetId = useId();
  const [expanded, setExpanded] = useState<Partial<Record<Filter | 'price', boolean>>>({});

  function applyPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onPrice(String(data.get('min') ?? ''), String(data.get('max') ?? ''));
  }

  return (
    <div className="shop-filter-groups">
      {groups.map(key => (
        <details key={key} open={expanded[key] ?? (key === groups[0] || !!filters[key].length)}>
          <summary onClick={event => {
            event.preventDefault();
            const open = !event.currentTarget.parentElement?.hasAttribute('open');
            setExpanded(previous => ({ ...previous, [key]: open }));
          }}>
            <span>{key === 'team' ? teamLabel : filterLabels[key]}{filters[key].length > 0 && <small> ({filters[key].length})</small>}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <div className="shop-filter-options">
            {options[key].length ? options[key].map(([value, label]) => {
              const count = counts.get(key)?.get(value) ?? 0;
              const countId = `${facetId}-${key}-${value}`;
              return (
                <label key={value}>
                  <input type="checkbox" name={key} value={value} checked={filters[key].includes(value)} aria-describedby={countId} onChange={() => onToggle(key, value)} />
                  {label}
                  <small id={countId} className="shop-facet-count" aria-hidden="true" aria-label={`${count} matching ${count === 1 ? 'jersey' : 'jerseys'}`}>{count}</small>
                </label>
              );
            }) : <p className="shop-muted">No teams in this collection yet.</p>}
          </div>
        </details>
      ))}
      <details open={expanded.price ?? (min !== undefined || max !== undefined)}>
        <summary onClick={event => {
          event.preventDefault();
          const open = !event.currentTarget.parentElement?.hasAttribute('open');
          setExpanded(previous => ({ ...previous, price: open }));
        }}><span>Price (TZS)</span><ChevronDown size={15} aria-hidden="true" /></summary>
        <form className="shop-price" onSubmit={applyPrice} key={`${min}-${max}`}>
          <label>Minimum<input name="min" type="number" inputMode="numeric" min={0} max={Number.MAX_SAFE_INTEGER} defaultValue={min} placeholder="0" /></label>
          <label>Maximum<input name="max" type="number" inputMode="numeric" min={0} max={Number.MAX_SAFE_INTEGER} defaultValue={max} placeholder="Any" /></label>
          <button type="submit" className="shop-outline">Apply price</button>
        </form>
      </details>
    </div>
  );
}
