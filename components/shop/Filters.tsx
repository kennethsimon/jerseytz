import type { FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { filterLabels, type Filter, type FilterOptions, type Filters } from '../../lib/shop';

type Props = {
  options: FilterOptions;
  filters: Filters;
  min?: number;
  max?: number;
  onToggle: (key: Filter, value: string) => void;
  onPrice: (min: string, max: string) => void;
};

export function FilterGroups({ options, filters, min, max, onToggle, onPrice }: Props) {
  function applyPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onPrice(String(data.get('min') ?? ''), String(data.get('max') ?? ''));
  }

  return (
    <div className="shop-filter-groups">
      {(Object.keys(filterLabels) as Filter[]).map(key => (
        <details key={key} open={key === 'category' || key === 'league' || !!filters[key].length ? true : undefined}>
          <summary>
            <span>{filterLabels[key]}{filters[key].length > 0 && <small> ({filters[key].length})</small>}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <div className="shop-filter-options">
            {options[key].length ? options[key].map(([value, label]) => (
              <label key={value}>
                <input type="checkbox" name={key} value={value} checked={filters[key].includes(value)} onChange={() => onToggle(key, value)} />
                {label}
              </label>
            )) : <p className="shop-muted">No teams in this collection yet.</p>}
          </div>
        </details>
      ))}
      <details open={min !== undefined || max !== undefined ? true : undefined}>
        <summary><span>Price (TZS)</span><ChevronDown size={15} aria-hidden="true" /></summary>
        <form className="shop-price" onSubmit={applyPrice} key={`${min}-${max}`}>
          <label>Minimum<input name="min" type="number" inputMode="numeric" min={0} max={Number.MAX_SAFE_INTEGER} defaultValue={min} placeholder="0" /></label>
          <label>Maximum<input name="max" type="number" inputMode="numeric" min={0} max={Number.MAX_SAFE_INTEGER} defaultValue={max} placeholder="Any" /></label>
          <button type="submit" className="shop-outline">Apply price</button>
        </form>
      </details>
    </div>
  );
}
