import { type ReactNode, type ButtonHTMLAttributes } from 'react';
import { X } from 'lucide-react';
import { useCloseOnBack } from '@/lib/backStack';
import { useI18n } from '@/i18n';
import { labelOf } from '@/i18n/text';

// ---------- Modal ----------
interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** `lg` is 768 px and `wide` 1024. `full` nearly fills the screen and leaves scrolling to its contents. */
  size?: 'sm' | 'md' | 'lg' | 'wide' | 'xl' | 'full';
  subtitle?: string;
  /** Beside the title: a coloured dot, say. */
  leading?: ReactNode;
  badge?: string;
}

export function Modal({ open, onClose, title, children, size = 'md', subtitle, leading, badge }: ModalProps) {
  useCloseOnBack(open, onClose);
  if (!open) return null;
  const maxWidth = size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-3xl' : size === 'wide' ? 'max-w-5xl' : size === 'xl' ? 'max-w-7xl' : 'max-w-xl';
  const full = size === 'full';

  // `!m-0`: inside a `space-y-*` parent it would get that gap as a margin, and a strip of the page would stay undimmed.
  return (
    <div className={`fixed inset-0 z-50 !m-0 flex items-center justify-center ${full ? 'sm:p-4' : 'p-4'}`}>
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        className={
          full
            ? 'relative flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-[94vh] sm:max-w-[1500px] sm:rounded-2xl'
            : `relative w-full ${maxWidth} max-h-[95vh] overflow-y-auto rounded-2xl bg-white shadow-2xl`
        }
      >
        <div className="sticky top-0 flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 bg-white px-6 py-4 z-10">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {leading}
              <h2 className="truncate text-lg font-semibold text-slate-900">{title}</h2>
              {badge && <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">{badge}</span>}
            </div>
            {subtitle && <p className="mt-0.5 truncate text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={20} />
          </button>
        </div>
        <div className={full ? 'min-h-0 flex-1' : 'px-6 py-5'}>{children}</div>
      </div>
    </div>
  );
}

// ---------- Button ----------
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export function Button({ variant = 'primary', size = 'md', className = '', children, ...props }: ButtonProps) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
  const sizes = size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-4 py-2.5 text-sm';
  const variants = {
    primary: 'bg-sky-600 text-white hover:bg-sky-700 focus:ring-sky-500',
    secondary: 'bg-slate-100 text-slate-700 hover:bg-slate-200 focus:ring-slate-400',
    ghost: 'text-slate-600 hover:bg-slate-100 focus:ring-slate-400',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 focus:ring-rose-500',
  };
  return (
    <button className={`${base} ${sizes} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}

// ---------- Badge ----------
const badgeColors: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  paid: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  completed: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  pending: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  partial: 'bg-orange-50 text-orange-700 ring-orange-600/20',
  overdue: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  free: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  unpaid: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  overpaid: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  noTariff: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  inactive: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  notStarted: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  ended: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  withdrawn: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  graduated: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  beginner: 'bg-teal-50 text-teal-700 ring-teal-600/20',
  intermediate: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  advanced: 'bg-rose-50 text-rose-700 ring-rose-600/20',
};

export function Badge({ status, label }: { status: string; label?: string }) {
  const { t } = useI18n();
  const color = badgeColors[status] ?? 'bg-slate-100 text-slate-600 ring-slate-500/20';
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${color}`}>
      {label ?? labelOf(t.status, status)}
    </span>
  );
}

// ---------- Input ----------
interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  /** A short line under the field; an error takes its place. */
  hint?: string;
}

export function Input({ label, error, hint, className = '', ...props }: InputProps) {
  return (
    <div>
      {label && <label className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>}
      <input
        className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 ${error ? 'border-rose-400' : ''} ${className}`}
        {...props}
      />
      {error ? (
        <p className="mt-1 text-xs text-rose-600">{error}</p>
      ) : (
        hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  children: ReactNode;
}

export function Select({ label, error, className = '', children, ...props }: SelectProps) {
  return (
    <div>
      {label && <label className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>}
      <select
        className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 ${error ? 'border-rose-400' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export function Textarea({ label, error, className = '', ...props }: TextareaProps) {
  return (
    <div>
      {label && <label className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>}
      <textarea
        className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 ${error ? 'border-rose-400' : ''} ${className}`}
        {...props}
      />
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

// ---------- Switch ----------
interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

/** On or off, at once: what it switches is done when it is pressed, not on a save. */
export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-sky-600' : 'bg-slate-300'
      }`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-[#fff] shadow transition ${checked ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
    </button>
  );
}

// ---------- Empty State ----------
export function EmptyState({ icon, title, description }: { icon: ReactNode; title: string; description: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="mb-4 rounded-full bg-slate-100 p-4 text-slate-400">{icon}</div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>
    </div>
  );
}

// ---------- Loading Spinner ----------
export function Spinner() {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-sky-600" />
    </div>
  );
}

// ---------- Page Header ----------
export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
