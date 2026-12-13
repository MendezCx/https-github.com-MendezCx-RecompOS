import React from 'react';
import { X } from 'lucide-react';

export const inputCls =
  'w-full px-2.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500';

export function Card({ title, right, children, className = '' }) {
  return (
    <div className={`bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3 ${className}`}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{title}</h2>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

export function NumField({ label, value, onChange, step, placeholder }) {
  return (
    <label className="text-[11px] text-zinc-400 block">
      {label}
      <input
        type="number"
        step={step}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        className={`${inputCls} mt-1`}
      />
    </label>
  );
}

const variants = {
  primary: 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950',
  ghost: 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100',
  outline: 'bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-300',
  danger: 'bg-rose-500 hover:bg-rose-400 text-white'
};
export function Btn({ variant = 'ghost', className = '', children, ...rest }) {
  return (
    <button
      type="button"
      {...rest}
      className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50 ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 px-3 pb-3">
      <div className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-2xl bg-zinc-900 border border-zinc-700 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">{title}</h3>
          {onClose && (
            <button onClick={onClose} aria-label="Close" className="p-1 text-zinc-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <div className="flex gap-1 overflow-x-auto pb-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
            value === o.id
              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const Empty = ({ children }) => <p className="text-xs text-zinc-500 py-2">{children}</p>;
