'use client';

import { useFormStatus } from 'react-dom';

export function SubmitButton({
  children,
  variant = 'primary',
  size = 'md',
  confirm,
  className,
  name,
  value,
}: {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
  confirm?: string;
  className?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  const base = 'rounded-lg font-semibold transition disabled:opacity-50 disabled:cursor-wait';
  const sizes = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-4 py-2 text-sm';
  const variants = {
    primary: 'bg-brand-strong text-page hover:bg-brand',
    secondary: 'border border-line-soft bg-surface text-fg hover:border-brand hover:text-brand',
    danger: 'bg-danger-warm text-white hover:opacity-90',
    ghost: 'text-brand hover:bg-ok/15',
  };
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      onClick={
        confirm
          ? (e) => {
              if (!window.confirm(confirm)) e.preventDefault();
            }
          : undefined
      }
      className={`${base} ${sizes} ${variants[variant]} ${className ?? ''}`}
    >
      {pending ? '…' : children}
    </button>
  );
}
