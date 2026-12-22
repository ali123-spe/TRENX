import React from 'react';
import { AlertCircle, CloudOff, Inbox } from 'lucide-react';

export const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div className={`animate-pulse rounded bg-[#1C202B] ${className}`} />
);

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => (
  <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#252B3B] bg-[#0C0E14] px-6 py-12 text-center">
    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-[#252B3B] bg-[#141720] text-gray-400">
      {icon ?? <Inbox className="h-5 w-5" />}
    </div>
    <h4 className="text-sm font-medium text-gray-200">{title}</h4>
    <p className="mt-1 max-w-md text-xs text-gray-400">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  title = 'Request failed',
  message,
  onRetry,
}) => (
  <div className="flex items-start justify-between gap-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
    <div className="flex items-start gap-2.5">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
      <div>
        <p className="font-medium text-red-300">{title}</p>
        <p className="mt-0.5 text-red-200/80">{message}</p>
      </div>
    </div>
    {onRetry && (
      <button
        onClick={onRetry}
        className="shrink-0 rounded border border-red-500/40 px-2.5 py-1 text-xs font-medium text-red-200 hover:bg-red-500/20"
      >
        Retry
      </button>
    )}
  </div>
);

export interface UnavailableBannerProps {
  reason: string;
  retrievedAt?: string;
}

export const UnavailableBanner: React.FC<UnavailableBannerProps> = ({ reason, retrievedAt }) => (
  <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
    <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
    <div>
      <p className="font-medium text-amber-300">Live Trends Data Unavailable</p>
      <p className="mt-0.5 text-amber-200/80">{reason}</p>
      {retrievedAt && (
        <p className="mt-1 font-mono text-[11px] text-amber-300/70">
          Last checked: {new Date(retrievedAt).toLocaleString()}
        </p>
      )}
    </div>
  </div>
);
