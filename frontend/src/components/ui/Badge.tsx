import React from 'react';
import { BarChart2, Sparkles } from 'lucide-react';

export type BadgeVariant =
  | 'default'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'measured'
  | 'ai';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-[#1C202B] text-gray-300 border-[#2A303E]',
  accent: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30',
  success: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
  warning: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  danger: 'bg-red-500/10 text-red-300 border-red-500/30',
  measured: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30',
  ai: 'bg-violet-500/10 text-violet-300 border-violet-500/30',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'default',
  className = '',
  children,
  ...props
}) => (
  <span
    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-4 ${variantClasses[variant]} ${className}`}
    {...props}
  >
    {variant === 'measured' && <BarChart2 className="h-3 w-3" />}
    {variant === 'ai' && <Sparkles className="h-3 w-3" />}
    {children}
  </span>
);
