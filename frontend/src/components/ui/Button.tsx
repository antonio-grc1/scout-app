import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'tonal' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost' | 'pill';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  loadingText?: string;
  asChild?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'secondary',
      size = 'md',
      loading = false,
      loadingText,
      asChild = false,
      leftIcon,
      rightIcon,
      disabled,
      children,
      type = 'button',
      ...props
    },
    ref,
  ) => {
    const isDisabled = disabled || loading;

    // Base ergonomic styling (flat crisp controls, zero glow/halo)
    const baseClasses =
      'inline-flex items-center justify-center transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 cursor-pointer select-none outline-none disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed';

    // Variant mapping using dynamic CSS tokens (5-level hierarchy)
    const variantClasses = {
      primary:
        'bg-brand text-brand-contrast border border-amber-700/25 dark:border-amber-400/30 hover:bg-[var(--color-brand-hover)] active:scale-[0.975] shadow-[var(--shadow-btn-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] font-bold',
      tonal:
        'bg-[var(--color-brand-soft)] text-[var(--color-brand-soft-ink)] border border-[var(--color-brand-soft-border)] hover:bg-[var(--color-brand-soft-hover)] active:scale-[0.975] shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] font-bold',
      secondary:
        'bg-surface text-ink border border-[var(--color-rule-btn)] hover:bg-paper-2 hover:border-rule-strong active:bg-paper-3 active:scale-[0.985] shadow-[var(--shadow-btn-sec)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] font-semibold [&>svg:not([class*="text-"])]:text-ink-muted',
      ghost:
        'bg-transparent text-ink-2 border border-transparent hover:text-ink hover:bg-paper-2 active:bg-paper-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] font-semibold shadow-none [&>svg:not([class*="text-"])]:text-ink-muted',
      danger:
        'bg-[var(--s-err-solid)] text-white border border-red-900/25 hover:bg-[var(--s-err-solid-hover)] active:scale-[0.975] shadow-[0_1px_2px_rgba(0,0,0,0.16),inset_0_1px_0_rgba(255,255,255,0.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 font-bold',
      'danger-ghost':
        'bg-transparent text-[var(--s-err-ink)] border border-transparent hover:bg-[var(--s-err-bg)] hover:border-[var(--s-err-border)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 font-semibold shadow-none',
      pill:
        'rounded-full border border-[var(--color-rule-btn)] bg-surface text-ink hover:bg-paper-2 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] font-semibold shadow-none',
    };

    // Size mapping: compact on desktop, guaranteed >=44px touch targets on coarse pointers
    const sizeClasses = {
      sm: 'min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 py-1.5 text-[12.5px] gap-1.5 rounded-[10px]',
      md: 'min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-3.5 py-2 text-[13.5px] gap-2 rounded-[11px]',
      lg: 'min-h-[46px] px-5 py-2.5 text-[15px] gap-2.5 rounded-[13px]',
    };

    const combinedClassName = cn(
      baseClasses,
      variantClasses[variant],
      sizeClasses[size],
      variant === 'pill' && 'rounded-full',
      className,
    );

    const content = (
      <>
        {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />}
        {!loading && leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
        {loading && loadingText ? (
          <span className="whitespace-nowrap">{loadingText}</span>
        ) : (
          children
        )}
        {!loading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
      </>
    );

    // Polymorphic handling for react-router-dom <Link> or custom anchors
    if (asChild && React.isValidElement(children)) {
      const child = children as React.ReactElement<any>;
      return React.cloneElement(child, {
        ...props,
        ...child.props,
        ref,
        className: cn(combinedClassName, child.props.className),
        disabled: isDisabled || child.props.disabled,
        'aria-busy': loading || child.props['aria-busy'],
        'aria-disabled': isDisabled || child.props['aria-disabled'],
        children: (
          <>
            {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />}
            {!loading && leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
            {loading && loadingText ? (
              <span className="whitespace-nowrap">{loadingText}</span>
            ) : (
              child.props.children
            )}
            {!loading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
          </>
        ),
      });
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading ? 'true' : undefined}
        aria-disabled={isDisabled ? 'true' : undefined}
        className={combinedClassName}
        {...props}
      >
        {content}
      </button>
    );
  },
);

Button.displayName = 'Button';
