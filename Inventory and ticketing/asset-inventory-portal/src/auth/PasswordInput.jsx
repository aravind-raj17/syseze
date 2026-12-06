import { useState } from 'react';
import Icon from '../components/ui/Icon';
import { passwordStrength } from '../roleConstants';

export default function PasswordInput({ value, onChange, className, autoComplete = 'current-password', placeholder = '••••••••••', showStrength = false, id }) {
  const [visible, setVisible] = useState(false);
  const strength = passwordStrength(value);
  const bars = ['bg-red-500', 'bg-orange-500', 'bg-amber-400', 'bg-lime-500', 'bg-emerald-500'];
  const labels = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          className={`${className} pr-10`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-200"
          aria-label={visible ? 'Hide password' : 'Show password'}
          tabIndex={-1}
        >
          <Icon name={visible ? 'eyeOff' : 'eye'} className="h-4 w-4" />
        </button>
      </div>
      {showStrength && value && (
        <div className="flex items-center gap-2">
          <div className="flex flex-1 gap-1">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`h-1 flex-1 rounded-full ${i < strength ? bars[strength] : 'bg-white/10'}`} />
            ))}
          </div>
          <span className="text-[11px] text-slate-400">{labels[strength]}</span>
        </div>
      )}
    </div>
  );
}
