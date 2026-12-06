import { useState } from 'react';
import Icon from './Icon';

const LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

export default function StarRating({ value = 0, onChange, size = 'h-8 w-8', readOnly = false }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex items-center gap-3">
      <div className="flex gap-1" onMouseLeave={() => setHover(0)} role={readOnly ? 'img' : 'radiogroup'} aria-label={`${value} out of 5 stars`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            disabled={readOnly}
            role={readOnly ? undefined : 'radio'}
            aria-checked={readOnly ? undefined : value === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onMouseEnter={() => !readOnly && setHover(n)}
            onClick={() => onChange?.(n)}
            className={`transition ${readOnly ? 'cursor-default' : 'hover:scale-110'} ${n <= shown ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600'}`}
          >
            <Icon name="star" className={size} fill={n <= shown ? 'currentColor' : 'none'} />
          </button>
        ))}
      </div>
      {!readOnly && shown > 0 && <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{LABELS[shown]}</span>}
    </div>
  );
}
