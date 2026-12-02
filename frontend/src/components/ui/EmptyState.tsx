import React from 'react';
import { cn } from '../../lib/utils';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  compact = false,
  className,
}) => (
  <div
    className={cn(
      'rounded-2xl border border-rule bg-paper-2/60 text-center flex flex-col items-center justify-center',
      compact ? 'px-4 py-6 gap-2' : 'px-6 py-10 gap-3',
      className,
    )}
  >
    {icon && (
      <div
        aria-hidden="true"
        className={cn(
          'rounded-2xl bg-surface border border-rule text-ink-muted inline-flex items-center justify-center shrink-0',
          compact ? 'w-10 h-10' : 'w-12 h-12',
        )}
      >
        {icon}
      </div>
    )}
    <div className="space-y-1 max-w-md">
      <p className={cn('font-extrabold text-ink', compact ? 'text-sm' : 'text-base')}>{title}</p>
      {description && (
        <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">{description}</p>
      )}
    </div>
    {action && <div className="pt-1 flex flex-wrap items-center justify-center gap-2">{action}</div>}
  </div>
);
