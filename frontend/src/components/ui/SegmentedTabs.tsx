import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface SegmentedTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface SegmentedTabsProps<T extends string = string> {
  items: readonly SegmentedTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  className?: string;
  /** 'rail': riel contenedor con pastilla activa (nivel 1). 'underline': subrayado limpio (nivel 2). */
  variant?: 'rail' | 'underline';
}

export function SegmentedTabs<T extends string = string>({
  items,
  activeId,
  onChange,
  ariaLabel = 'Secciones',
  className,
  variant = 'rail',
}: SegmentedTabsProps<T>) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [scrollState, setScrollState] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });

  const actualizarScroll = useCallback(() => {
    const list = listRef.current;
    const wrapper = wrapperRef.current;
    if (!list || !wrapper) return;
    // Comparar contra el contenedor externo evita oscilaciones al mostrar/ocultar las flechas.
    const hasOverflow = list.scrollWidth > wrapper.clientWidth + 2;
    const canScrollLeft = hasOverflow && list.scrollLeft > 2;
    const canScrollRight =
      hasOverflow && list.scrollLeft + list.clientWidth < list.scrollWidth - 2;
    setScrollState((prev) =>
      prev.hasOverflow === hasOverflow &&
      prev.canScrollLeft === canScrollLeft &&
      prev.canScrollRight === canScrollRight
        ? prev
        : { hasOverflow, canScrollLeft, canScrollRight },
    );
  }, []);

  useEffect(() => {
    const list = listRef.current;
    const wrapper = wrapperRef.current;
    if (!list || !wrapper) return;

    const raf = requestAnimationFrame(actualizarScroll);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(actualizarScroll) : null;
    ro?.observe(wrapper);
    ro?.observe(list);
    window.addEventListener('resize', actualizarScroll);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', actualizarScroll);
    };
  }, [actualizarScroll, items]);

  // La pestaña activa siempre queda visible cuando la franja se desplaza horizontalmente.
  // Solo se mueve la franja: scrollIntoView también desplazaba la página en vertical.
  useEffect(() => {
    const list = listRef.current;
    const boton = refs.current[activeId];
    if (list && boton) {
      const l = list.getBoundingClientRect();
      const b = boton.getBoundingClientRect();
      if (b.left < l.left) list.scrollLeft += b.left - l.left;
      else if (b.right > l.right) list.scrollLeft += b.right - l.right;
    }
    const raf = requestAnimationFrame(actualizarScroll);
    return () => cancelAnimationFrame(raf);
  }, [activeId, actualizarScroll]);

  const desplazar = (direccion: -1 | 1) => {
    const list = listRef.current;
    if (!list) return;
    const paso = Math.max(180, Math.round(list.clientWidth * 0.65));
    list.scrollBy({ left: direccion * paso, behavior: 'smooth' });
  };

  // Patrón WAI-ARIA de pestañas: ←/→ (y ↑/↓) cambian de pestaña, Inicio/Fin van a los extremos.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const habilitadas = items.filter((i) => !i.disabled);
    if (habilitadas.length === 0) return;
    const idx = Math.max(0, habilitadas.findIndex((i) => i.id === activeId));
    let destino: SegmentedTabItem<T> | undefined;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') destino = habilitadas[(idx + 1) % habilitadas.length];
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
      destino = habilitadas[(idx - 1 + habilitadas.length) % habilitadas.length];
    else if (e.key === 'Home') destino = habilitadas[0];
    else if (e.key === 'End') destino = habilitadas[habilitadas.length - 1];
    if (!destino) return;
    e.preventDefault();
    onChange(destino.id);
    refs.current[destino.id]?.focus();
  };

  const maskImage =
    scrollState.canScrollLeft && scrollState.canScrollRight
      ? 'linear-gradient(to right, transparent, #000 18px, #000 calc(100% - 18px), transparent)'
      : scrollState.canScrollLeft
        ? 'linear-gradient(to right, transparent, #000 18px, #000)'
        : scrollState.canScrollRight
          ? 'linear-gradient(to right, #000, #000 calc(100% - 18px), transparent)'
          : undefined;

  const esUnderline = variant === 'underline';

  return (
    <div
      ref={wrapperRef}
      className={cn(
        'relative flex items-center gap-1 min-w-0 max-w-full',
        !esUnderline && 'w-fit',
        className,
      )}
    >
      {scrollState.hasOverflow && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Desplazar pestañas hacia la izquierda"
          disabled={!scrollState.canScrollLeft}
          onClick={() => desplazar(-1)}
          className="hidden sm:inline-flex s-btn-ghost w-8 h-9 rounded-lg items-center justify-center shrink-0 cursor-pointer disabled:opacity-30 disabled:cursor-default"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      )}

      <div
        ref={listRef}
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        onScroll={actualizarScroll}
        style={maskImage ? { WebkitMaskImage: maskImage, maskImage } : undefined}
        className={cn(
          'flex flex-nowrap overflow-x-auto min-w-0 flex-1 no-scrollbar',
          esUnderline
            ? 'border-b border-rule gap-5'
            : 'bg-paper-2 border border-rule p-1 rounded-[13px] gap-1',
        )}
      >
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              ref={(el) => {
                refs.current[item.id] = el;
              }}
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              disabled={item.disabled}
              onClick={() => onChange(item.id)}
              className={cn(
                'inline-flex items-center gap-2 whitespace-nowrap cursor-pointer select-none transition-[background-color,color,box-shadow,border-color] duration-150 shrink-0 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]',
                esUnderline
                  ? cn(
                      'relative min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-0.5 py-2 text-[13.5px]',
                      active
                        ? 'text-ink font-bold after:content-[""] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full after:bg-brand'
                        : 'text-ink-muted hover:text-ink font-semibold',
                    )
                  : cn(
                      'min-h-[34px] [@media(pointer:coarse)]:min-h-[42px] px-3.5 py-1.5 rounded-[9px] text-[13px]',
                      active
                        ? 'bg-surface text-ink font-bold shadow-[var(--shadow-tab-active)]'
                        : 'bg-transparent text-ink-muted hover:text-ink font-semibold',
                    ),
              )}
            >
              {item.icon && (
                <span
                  className={cn(
                    'shrink-0 inline-flex',
                    active && 'text-[var(--color-brand-ink)]',
                  )}
                >
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
              {item.badge !== undefined && item.badge !== null && (
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-full text-[11px] font-extrabold s-tabular leading-none',
                    active
                      ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand-soft-ink)]'
                      : 'bg-paper-3 text-ink-2',
                  )}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {scrollState.hasOverflow && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Desplazar pestañas hacia la derecha"
          disabled={!scrollState.canScrollRight}
          onClick={() => desplazar(1)}
          className="hidden sm:inline-flex s-btn-ghost w-8 h-9 rounded-lg items-center justify-center shrink-0 cursor-pointer disabled:opacity-30 disabled:cursor-default"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
