import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import {
  AlarmClock,
  Search,
  QrCode,
  Wallet,
  Ticket,
  FileText,
  Repeat,
  Shield,
  User,
  Palette,
  ArrowRight,
  Users,
  Bell,
  BookOpen,
  Calendar,
  ClipboardCheck,
  Compass,
  HelpCircle,
  History,
  Plus,
  Receipt,
  Tent,
  CreditCard,
  Award,
  Package,
  UploadCloud,
} from 'lucide-react';
import { api } from '../../api/client';
import { useCapabilities, useActiveUnitStore } from '../../core/capabilities';
import { useModalOverlay } from '../../hooks/useModalOverlay';
import { tienePermisoConAlcance } from '../../lib/permisos';
import { useAuthStore } from '../../store/authStore';
import { useCicloActivo } from '../../store/cicloStore';
import { useThemeStore } from '../../store/themeStore';
import { normalizarTextoBusqueda } from '../../lib/formatters';

interface CommandPaletteModalProps {
  abierto: boolean;
  onCerrar: () => void;
  onAbrirQr?: () => void;
}

interface MiembroQuickItem {
  id: number;
  nombre: string;
  apellido: string;
  dni: string;
  activo?: boolean;
  tipoMiembro?: string | null;
  asignaciones?: Array<{
    activo?: boolean;
    unidad?: { id: number; nombre: string } | null;
    rol?: { nombre: string; tipoMiembro?: string } | null;
  }>;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  abierto,
  onCerrar,
  onAbrirQr,
}) => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [ignorarFiltroUnidad, setIgnorarFiltroUnidad] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const caps = useCapabilities();
  const usuario = useAuthStore((s) => s.usuario);
  const asignaciones = useAuthStore((s) => s.asignaciones);
  const tienePermisoUnidadOGlobal = useAuthStore((s) => s.tienePermisoUnidadOGlobal);
  const { esHistorico } = useCicloActivo();
  const esProtagonista = usuario?.tipoMiembro !== 'EDUCADOR';
  const queryClient = useQueryClient();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const nombreUnidadActiva = useMemo(() => {
    if (activeUnitId === 'ALL') return null;
    const unidadesOrg = queryClient.getQueryData<Array<{ id: number; nombre: string }>>([
      'unidades-org',
      usuario?.id,
    ]);
    return (
      unidadesOrg?.find((u) => u.id === activeUnitId)?.nombre ??
      asignaciones.find((a) => a.unidadId === activeUnitId)?.unidadNombre ??
      `Unidad #${activeUnitId}`
    );
  }, [activeUnitId, asignaciones, queryClient, usuario?.id]);
  const openCustomizer = useThemeStore((s) => s.openCustomizer);
  const puedeVerComprobantes = tienePermisoConAlcance(
    asignaciones,
    ['cobranzas.ver', 'cobranzas.editar', 'caja.ver', 'caja.editar'],
    'UNIDAD',
  );
  const puedeAccederOrganizacion =
    caps.canViewOrganizacion ||
    caps.canViewRoles ||
    caps.canEditCorreo ||
    caps.canViewAuditoria;

  const { backdropProps, contentProps } = useModalOverlay({
    abierto,
    onCerrar,
  });

  useEffect(() => {
    if (!abierto) {
      setQuery('');
      setDebouncedQuery('');
      setIgnorarFiltroUnidad(false);
      return;
    }
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => clearTimeout(timer);
  }, [abierto]);

  useEffect(() => {
    setIgnorarFiltroUnidad(false);
  }, [activeUnitId]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 180);
    return () => clearTimeout(t);
  }, [query]);

  const unidadFiltroEfectiva = ignorarFiltroUnidad ? 'ALL' : activeUnitId;

  const { data: miembrosData, isFetching } = useQuery({
    queryKey: ['cmdk-miembros', debouncedQuery, unidadFiltroEfectiva, caps.canBajaMiembros],
    enabled: abierto && caps.canViewMiembros && debouncedQuery.length > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, unknown> = {
        porPagina: 25,
        incluirInactivos: caps.canBajaMiembros ? true : undefined,
        q: debouncedQuery,
      };
      if (unidadFiltroEfectiva !== 'ALL') params.unidadId = unidadFiltroEfectiva;
      const res = await api.get('/miembros', { params });
      const items = Array.isArray(res.data?.items)
        ? res.data.items
        : Array.isArray(res.data)
          ? res.data
          : [];
      return items as MiembroQuickItem[];
    },
  });

  const miembrosFiltrados = useMemo(() => {
    if (!debouncedQuery) return [];
    const lista = miembrosData ?? [];
    const q = normalizarTextoBusqueda(query);
    const filtrados = q
      ? lista.filter((m) =>
          normalizarTextoBusqueda(`${m.nombre} ${m.apellido} ${m.dni}`).includes(q),
        )
      : lista;
    return filtrados.slice(0, 7);
  }, [miembrosData, query, debouncedQuery]);

  const acciones = useMemo(() => {
    const items: Array<{
      id: string;
      label: string;
      hint: string;
      icon: React.ReactNode;
      onSelect: () => void;
    }> = [];

    if (caps.canUseQrScanner && onAbrirQr) {
      items.push({
        id: 'qr',
        label: 'Abrir escáner QR universal',
        hint: 'Legajos físicos y Vales de evento',
        icon: <QrCode className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          onAbrirQr();
        },
      });
    }

    if (caps.canTomarAsistencia || caps.canVerAsistenciaUnidad) {
      items.push({
        id: 'asistencia',
        label: caps.canTomarAsistencia && !esHistorico ? 'Tomar asistencia' : 'Ver asistencia de rama',
        hint: 'Pase de lista del sábado y planilla de reuniones',
        icon: <ClipboardCheck className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/asistencia');
        },
      });
    }

    if (caps.canViewCalendario) {
      items.push({
        id: 'calendario',
        label: 'Ir al calendario unificado',
        hint: 'Actividades, campamentos, eventos, cumpleaños y Google Calendar',
        icon: <Calendar className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/calendario');
        },
      });
    }

    if (caps.canEditCalendario && !esHistorico) {
      items.push({
        id: 'calendario-nuevo',
        label: 'Crear nueva actividad en calendario',
        hint: 'Agendar reunión, salida o actividad para tu sección o grupo',
        icon: <Plus className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/calendario?nuevo=1');
        },
      });
    }

    if (caps.canViewBiblioteca) {
      items.push({
        id: 'biblioteca',
        label: 'Ir a la biblioteca de recursos',
        hint: 'Listas de equipo, reglamentos, cancioneros y enlaces',
        icon: <BookOpen className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/biblioteca');
        },
      });
    }

    if (caps.canViewInventario) {
      items.push({
        id: 'inventario',
        label: 'Ir a inventario e intendencia',
        hint: 'Materiales en stock y lista de compras, reposiciones y arreglos',
        icon: <Package className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/inventario');
        },
      });
    }

    if (caps.canViewPrograma) {
      items.push({
        id: 'programa',
        label: 'Ir a ciclos de programa',
        hint: 'Planificación de reuniones, bloques horarios y materiales por sábado',
        icon: <Compass className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/programa');
        },
      });
    }

    if (caps.canEditOrganizacion || caps.canManagePlantillas || caps.canGestionarPlanes) {
      items.push({
        id: 'apertura-ciclo',
        label: 'Asistente de apertura de ciclo',
        hint: 'Preparar pases, fichas médicas, cuotas y comunicado anual',
        icon: <Shield className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/organizacion?tab=apertura');
        },
      });
    }

    if (caps.canSeeTesoreriaGestion) {
      items.push({
        id: 'tesoreria',
        label: 'Ir a tesorería y cobranzas',
        hint: 'Caja, balance, planes, cobranzas y familias',
        icon: <Wallet className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/tesoreria');
        },
      });
    }

    if (puedeVerComprobantes && !esHistorico) {
      items.push({
        id: 'tesoreria-comprobantes',
        label: 'Revisar comprobantes de transferencia',
        hint: 'Aprobar o rechazar pagos informados por las familias',
        icon: <Receipt className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/tesoreria?sub=comprobantes');
        },
      });
    }

    if (caps.canViewEventos) {
      const soloPedidosPropios = caps.esPropio && !caps.canSellEventos;
      items.push({
        id: 'eventos',
        label: soloPedidosPropios ? 'Ir a mis eventos y vales QR' : 'Ir a eventos del grupo',
        hint: soloPedidosPropios
          ? 'Campañas habilitadas, pedidos y vales QR'
          : 'Catálogo en tarjetas, POS y vales QR',
        icon: <Ticket className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate(soloPedidosPropios ? '/mi-espacio?tab=pedidos' : '/eventos');
        },
      });
    }

    if (caps.canViewMiembros) {
      items.push({
        id: 'miembros',
        label: 'Ir al padrón de miembros',
        hint: 'Filtros por sección, bajas y expediente',
        icon: <Users className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/miembros');
        },
      });
    }

    if (caps.canViewProgresionUnidad || caps.canEditProgresion) {
      items.push({
        id: 'progresion',
        label: 'Ir a progresión de rama',
        hint: 'Rastros, Cartas, Fichas, Plan Rover, insignias y validaciones',
        icon: <Award className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/progresion');
        },
      });
    }

    if (caps.canViewLegajosModule) {
      items.push({
        id: 'legajos',
        label: 'Ir a legajos y plantillas',
        hint: 'Cumplimiento anual, salud, colaboradores y editor PDF',
        icon: <FileText className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/legajos');
        },
      });
    }

    if (caps.canViewPases) {
      items.push({
        id: 'pases',
        label: 'Ir a pases de rama',
        hint: 'Pases por camada y solicitudes entre secciones',
        icon: <Repeat className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/pases');
        },
      });
    }

    if (puedeAccederOrganizacion) {
      items.push({
        id: 'organizacion',
        label: 'Ir a organización y roles',
        hint: 'Ramas, secciones, roles, correo, recordatorios e historial',
        icon: <Shield className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/organizacion');
        },
      });
    }

    if (caps.canEditCorreo) {
      items.push({
        id: 'recordatorios',
        label: 'Configurar recordatorios automáticos',
        hint: 'Avisos programados de cuotas por vencer y legajos pendientes',
        icon: <AlarmClock className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/organizacion?tab=recordatorios');
        },
      });
    }

    if (caps.canViewAuditoria) {
      items.push({
        id: 'auditoria',
        label: 'Ver historial de cambios (auditoría)',
        hint: 'Registro de cobros, cargos, caja, roles y contraseñas',
        icon: <History className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/organizacion?tab=historial');
        },
      });
    }

    if (esProtagonista) {
      items.push({
        id: 'mi-progresion',
        label: 'Ir a mi progresión personal',
        hint: 'Mis etapas, Rastros, Cartas, Fichas, Plan Rover e insignias',
        icon: <Award className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/mi-espacio?tab=progresion');
        },
      });
      items.push({
        id: 'mi-asistencia',
        label: 'Ver mi asistencia',
        hint: 'Porcentaje y listado de reuniones del ciclo',
        icon: <ClipboardCheck className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/mi-espacio?tab=asistencia');
        },
      });
    }

    items.push({
      id: 'mi-espacio',
      label: 'Ir a mi espacio personal',
      hint: 'Mi legajo, cuotas, recibos, vales y perfil',
      icon: <User className="w-4 h-4 text-brand shrink-0" />,
      onSelect: () => {
        onCerrar();
        navigate('/mi-espacio');
      },
    });

    if (!esHistorico) {
      items.push({
        id: 'informar-transferencia',
        label: 'Informar transferencia de cuotas',
        hint: 'Subir comprobante de pago en Mi espacio → Mis cuotas',
        icon: <UploadCloud className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/mi-espacio?tab=cuotas');
        },
      });
    }

    if (caps.canViewAvisos) {
      items.push({
        id: 'avisos',
        label: 'Ir a avisos y comunicados',
        hint: 'Bandeja de avisos recibidos y enviados',
        icon: <Bell className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/avisos');
        },
      });
    }

    if (caps.canSendAvisos && !esHistorico) {
      items.push({
        id: 'avisos-nuevo',
        label: 'Enviar nuevo aviso',
        hint: 'Redactar comunicado para tu sección o todo el grupo',
        icon: <Plus className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/avisos?nuevo=1');
        },
      });
    }

    if (caps.canViewCampamentos) {
      items.push({
        id: 'campamentos',
        label: 'Ir a campamentos',
        hint: 'Ver invitaciones, confirmar asistencia y gestionar salidas',
        icon: <Tent className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/campamentos');
        },
      });
    }

    if (caps.canEditCampamentos && !esHistorico) {
      items.push({
        id: 'campamentos-nuevo',
        label: 'Crear nuevo campamento',
        hint: 'Publicar salida con fecha, lugar, costo e invitados',
        icon: <Plus className="w-4 h-4 text-brand shrink-0" />,
        onSelect: () => {
          onCerrar();
          navigate('/campamentos?nuevo=1');
        },
      });
    }

    items.push({
      id: 'ayuda',
      label: 'Centro de ayuda y guías de uso',
      hint: 'Paso a paso para familias, protagonistas, educadores y cooperadora',
      icon: <HelpCircle className="w-4 h-4 text-brand shrink-0" />,
      onSelect: () => {
        onCerrar();
        navigate('/ayuda');
      },
    });

    items.push({
      id: 'tema',
      label: 'Apariencia (claro / oscuro)',
      hint: 'Cambiar tema visual y escala tipográfica',
      icon: <Palette className="w-4 h-4 text-brand shrink-0" />,
      onSelect: () => {
        onCerrar();
        openCustomizer();
      },
    });

    const q = normalizarTextoBusqueda(query);
    if (!q) return items;
    return items.filter((it) => normalizarTextoBusqueda(`${it.label} ${it.hint}`).includes(q));
  }, [
    caps,
    esProtagonista,
    esHistorico,
    puedeVerComprobantes,
    puedeAccederOrganizacion,
    query,
    onAbrirQr,
    onCerrar,
    navigate,
    openCustomizer,
  ]);

  // Navegación con teclado: ↑/↓ mueven la opción activa y Enter la ejecuta (patrón combobox/listbox)
  const offsetAcciones = caps.canViewMiembros ? miembrosFiltrados.length : 0;
  const totalOpciones = offsetAcciones + acciones.length;
  const [activo, setActivo] = useState(0);
  const listaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setActivo(0);
  }, [query, abierto]);
  useEffect(() => {
    listaRef.current
      ?.querySelector(`#cmdk-opcion-${activo}`)
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [activo]);

  const onKeyDownBuscador = (e: React.KeyboardEvent) => {
    if (totalOpciones === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActivo((i) => (i + 1) % totalOpciones);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((i) => (i - 1 + totalOpciones) % totalOpciones);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      listaRef.current?.querySelector<HTMLElement>(`#cmdk-opcion-${Math.min(activo, totalOpciones - 1)}`)?.click();
    }
  };

  if (!abierto) return null;

  return createPortal(
    <div
      className="s-anim-backdrop fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-start pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-20 justify-center p-3 sm:p-4"
      role="presentation"
      {...backdropProps}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscador rápido"
        className="s-anim-modal-pop w-full sm:max-w-xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-6rem)] flex flex-col rounded-2xl overflow-hidden bg-surface text-ink border border-rule shadow-2xl"
        {...contentProps}
      >
        <div className="px-4 py-3.5 border-b border-rule flex items-center gap-3 shrink-0">
          <Search className="w-[18px] h-[18px] text-brand shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            role="combobox"
            aria-label="Buscar miembro, DNI o acción"
            aria-expanded="true"
            aria-controls="cmdk-lista"
            aria-autocomplete="list"
            aria-activedescendant={totalOpciones > 0 ? `cmdk-opcion-${Math.min(activo, totalOpciones - 1)}` : undefined}
            onKeyDown={onKeyDownBuscador}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              caps.canViewMiembros
                ? 'Buscar miembro, DNI o acción rápida…'
                : 'Buscar acción o módulo rápido…'
            }
            className="flex-1 min-w-0 bg-transparent outline-none text-base text-ink placeholder:text-ink-muted"
          />
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar buscador"
            className="s-btn-sec text-xs font-bold px-3 min-h-[36px] rounded-lg cursor-pointer shrink-0"
          >
            Esc
          </button>
        </div>

        {caps.canViewMiembros && activeUnitId !== 'ALL' && (
          <div className="px-4 py-2 border-b border-rule bg-paper/50 flex items-center justify-between gap-2 text-xs shrink-0">
            <span className="text-ink-muted truncate">
              {ignorarFiltroUnidad
                ? 'Buscando en todo el grupo'
                : `Filtrando por: ${nombreUnidadActiva}`}
            </span>
            <button
              type="button"
              onClick={() => setIgnorarFiltroUnidad((v) => !v)}
              className="font-bold text-brand hover:underline cursor-pointer shrink-0"
            >
              {ignorarFiltroUnidad ? `Solo ${nombreUnidadActiva}` : 'Buscar en todo el grupo'}
            </button>
          </div>
        )}

        <div
          id="cmdk-lista"
          ref={listaRef}
          role="listbox"
          aria-label="Resultados"
          className="p-2.5 max-h-[55dvh] sm:max-h-[420px] flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2.5"
        >
          {caps.canViewMiembros && (
            <div className="space-y-1">
              <div className="px-3 pt-1 text-xs uppercase font-bold tracking-wider text-ink-muted flex items-center justify-between">
                <span>Miembros</span>
                {isFetching && <span className="text-xs lowercase font-medium">buscando…</span>}
              </div>

              {miembrosFiltrados.length > 0 ? (
                miembrosFiltrados.map((m, idxM) => {
                  const asigActiva =
                    m.asignaciones?.find((a) => a.activo !== false) ?? m.asignaciones?.[0];
                  const esEducador =
                    m.tipoMiembro === 'EDUCADOR' ||
                    m.asignaciones?.some(
                      (a) => a.activo !== false && a.rol?.tipoMiembro === 'EDUCADOR',
                    );
                  const puedeVerFicha = tienePermisoUnidadOGlobal('legajos.ver');
                  const puedeVerProgresion =
                    !esEducador && caps.hasAnyPermiso('progresion.ver', 'progresion.editar');
                  const abrirTab = (tab?: 'cuotas' | 'ficha' | 'progresion') => {
                    onCerrar();
                    navigate(tab ? `/miembros/${m.id}?tab=${tab}` : `/miembros/${m.id}`);
                  };
                  return (
                    <div
                      key={m.id}
                      id={`cmdk-opcion-${idxM}`}
                      role="option"
                      tabIndex={-1}
                      aria-selected={activo === idxM}
                      onMouseEnter={() => setActivo(idxM)}
                      onClick={() => abrirTab()}
                      className={`group w-full px-3 py-2 rounded-xl text-left text-sm flex items-center justify-between gap-2 hover:bg-brand-soft/45 transition-colors cursor-pointer ${activo === idxM ? 'bg-brand-soft/45' : ''}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-ink truncate">
                            {m.apellido}, {m.nombre}
                          </span>
                          <span className="text-ink-muted s-tabular text-[13px]">DNI {m.dni}</span>
                          {m.activo === false && (
                            <span className="s-badge-err px-2 py-0.5 rounded text-xs font-bold">
                              BAJA
                            </span>
                          )}
                        </div>
                        <span className="block text-xs text-ink-muted truncate">
                          {asigActiva?.unidad?.nombre ?? asigActiva?.rol?.nombre ?? 'Sin unidad'}
                        </span>
                      </div>

                      <div
                        className="hidden sm:flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {caps.canViewCuotas && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => abrirTab('cuotas')}
                            title="Abrir cuotas del miembro"
                            className="px-2 py-1 rounded-lg bg-surface hover:bg-paper-2 border border-rule text-[11px] font-bold text-ink-2 hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <CreditCard className="w-3 h-3 text-brand" />
                            <span>Cuotas</span>
                          </button>
                        )}
                        {puedeVerFicha && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => abrirTab('ficha')}
                            title="Abrir ficha médica del miembro"
                            className="px-2 py-1 rounded-lg bg-surface hover:bg-paper-2 border border-rule text-[11px] font-bold text-ink-2 hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <FileText className="w-3 h-3 text-brand" />
                            <span>Ficha</span>
                          </button>
                        )}
                        {puedeVerProgresion && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => abrirTab('progresion')}
                            title="Abrir progresión del miembro"
                            className="px-2 py-1 rounded-lg bg-surface hover:bg-paper-2 border border-rule text-[11px] font-bold text-ink-2 hover:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Award className="w-3 h-3 text-brand" />
                            <span>Progresión</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : debouncedQuery.length === 0 ? (
                <div className="px-3 py-2 text-xs text-ink-muted">
                  Escribí nombre, apellido o DNI para buscar miembros.
                </div>
              ) : (
                <div className="px-3 py-2.5 text-sm text-ink-muted">
                  Sin coincidencias para tu búsqueda.
                </div>
              )}
            </div>
          )}

          <div className="space-y-1">
            <div className="px-3 pt-1 text-xs uppercase font-bold tracking-wider text-ink-muted">
              Acciones rápidas
            </div>
            {acciones.length > 0 ? (
              acciones.map((acc, idxA) => (
                <button
                  key={acc.id}
                  id={`cmdk-opcion-${offsetAcciones + idxA}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={activo === offsetAcciones + idxA}
                  onClick={acc.onSelect}
                  className={`w-full px-3 py-2.5 rounded-xl text-left text-sm flex items-center justify-between gap-2.5 hover:bg-brand-soft/45 transition-colors cursor-pointer group ${activo === offsetAcciones + idxA ? 'bg-brand-soft/45' : ''}`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {acc.icon}
                    <div className="min-w-0">
                      <div className="font-semibold text-ink truncate">{acc.label}</div>
                      <div className="text-xs text-ink-muted truncate">{acc.hint}</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-brand shrink-0" />
                </button>
              ))
            ) : (
              <div className="px-3 py-2.5 text-sm text-ink-muted">
                No se encontraron acciones para “{query}”.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
