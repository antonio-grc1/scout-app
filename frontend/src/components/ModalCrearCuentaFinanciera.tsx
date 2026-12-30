import React, { useState, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { traducirErrorAmigable, formatearMoneda } from '../lib/formatters';
import { Button } from './ui/Button';
import { Drawer } from './ui/Drawer';
import { Input, Select } from './ui/Input';
import { ModalConfirmacion } from './ModalConfirmacion';
import { Landmark, Wallet, Trash2, Building2 } from 'lucide-react';

export interface CuentaFinancieraItem {
  id: number;
  nombre: string;
  tipo: 'CAJA_EFECTIVO' | 'BANCO';
  unidadId?: number | null;
  unidad?: { id: number; nombre: string } | null;
  activa: boolean;
  saldoActual: number;
  alias?: string | null;
  cbu?: string | null;
  titular?: string | null;
  mostrarEnMisCuotas?: boolean;
}

export interface ModalCrearCuentaFinancieraProps {
  abierto: boolean;
  onCerrar: () => void;
  onCuentaCreada: (nuevaCuenta?: any) => void;
  cuentaAEditar?: CuentaFinancieraItem | null;
  unidades?: Array<{ id: number; nombre: string; activa?: boolean }>;
  onCuentaEliminada?: (cuenta: CuentaFinancieraItem, eliminadoPermanente: boolean) => void;
  onToast?: (texto: string, tipo?: 'exito' | 'error') => void;
}

export const ModalCrearCuentaFinanciera: React.FC<ModalCrearCuentaFinancieraProps> = ({
  abierto,
  onCerrar,
  onCuentaCreada,
  cuentaAEditar,
  unidades: unidadesProp,
  onCuentaEliminada,
  onToast,
}) => {
  const queryClient = useQueryClient();
  const esModoEdicion = Boolean(cuentaAEditar);
  // El backend rechaza eliminar/archivar una cuenta con saldo distinto de $0.
  const tieneSaldo =
    esModoEdicion && Math.round(Number(cuentaAEditar?.saldoActual ?? 0) * 100) !== 0;
  const asignaciones = useAuthStore((s) => s.asignaciones);
  const tienePermisoGlobal = useAuthStore((s) => s.tienePermisoGlobal);
  const obtenerUnidadesConPermiso = useAuthStore((s) => s.obtenerUnidadesConPermiso);
  const esGlobalCuentas = tienePermisoGlobal(['caja.editar', 'caja.editar']);
  const unidadesPermitidasIds = useMemo(
    () => obtenerUnidadesConPermiso(['caja.editar', 'caja.editar']),
    [asignaciones, obtenerUnidadesConPermiso],
  );

  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState<'CAJA_EFECTIVO' | 'BANCO'>('BANCO');
  const [unidadId, setUnidadId] = useState<string>('');
  const [unidadesCargadas, setUnidadesCargadas] = useState<
    Array<{ id: number; nombre: string; activa?: boolean }>
  >([]);
  const [activa, setActiva] = useState<boolean>(true);
  const [alias, setAlias] = useState('');
  const [cbu, setCbu] = useState('');
  const [titular, setTitular] = useState('');
  const [mostrarEnMisCuotas, setMostrarEnMisCuotas] = useState<boolean>(true);
  const [guardando, setGuardando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [modalConfirmarEliminar, setModalConfirmarEliminar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!abierto) return;
    if (Array.isArray(unidadesProp) && unidadesProp.length > 0) {
      setUnidadesCargadas(unidadesProp);
      return;
    }
    api
      .get('/organizacion/unidades')
      .then((res) => {
        if (Array.isArray(res.data)) setUnidadesCargadas(res.data);
      })
      .catch(() => {
        // Fallback desde asignaciones del usuario si no tiene organizacion.ver
      });
  }, [abierto, unidadesProp]);

  const unidadesDisponibles = useMemo(() => {
    const base = (
      unidadesProp && unidadesProp.length > 0 ? unidadesProp : unidadesCargadas
    ).filter((u) => u.activa !== false);

    if (esGlobalCuentas) return base;

    if (base.length > 0) {
      const filtradas = base.filter((u) => unidadesPermitidasIds.includes(u.id));
      if (filtradas.length > 0) return filtradas;
    }

    const desdeAsigs = new Map<number, string>();
    for (const a of asignaciones) {
      if (unidadesPermitidasIds.includes(a.unidadId)) {
        desdeAsigs.set(a.unidadId, a.unidadNombre);
      }
    }
    return Array.from(desdeAsigs.entries()).map(([id, nom]) => ({ id, nombre: nom }));
  }, [unidadesProp, unidadesCargadas, esGlobalCuentas, unidadesPermitidasIds, asignaciones]);

  useEffect(() => {
    if (abierto) {
      if (cuentaAEditar) {
        setNombre(cuentaAEditar.nombre);
        setTipo(cuentaAEditar.tipo);
        setUnidadId(cuentaAEditar.unidadId ? String(cuentaAEditar.unidadId) : '');
        setActiva(cuentaAEditar.activa);
        setAlias(cuentaAEditar.alias ?? '');
        setCbu(cuentaAEditar.cbu ?? '');
        setTitular(cuentaAEditar.titular ?? '');
        setMostrarEnMisCuotas(
          cuentaAEditar.tipo === 'BANCO' ? (cuentaAEditar.mostrarEnMisCuotas ?? true) : true,
        );
      } else {
        setNombre('');
        setTipo('BANCO');
        setUnidadId('');
        setActiva(true);
        setAlias('');
        setCbu('');
        setTitular('');
        setMostrarEnMisCuotas(true);
      }
      setError(null);
    }
    // Solo al abrir: si dependiera de unidadesDisponibles, la llegada de /organizacion/unidades
    // borraba lo que el usuario ya había escrito.
  }, [abierto, cuentaAEditar]);

  // Preseleccionar la unidad cuando llegan las unidades, sin tocar el resto del formulario.
  useEffect(() => {
    if (!abierto || cuentaAEditar || esGlobalCuentas || unidadesDisponibles.length === 0) return;
    setUnidadId((prev) => prev || String(unidadesDisponibles[0].id));
  }, [abierto, cuentaAEditar, esGlobalCuentas, unidadesDisponibles]);

  if (!abierto) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nombreLimpio = nombre.trim();
    if (!nombreLimpio || nombreLimpio.length < 2) {
      setError('Ingresá un nombre identificatorio para la cuenta (mínimo 2 caracteres).');
      return;
    }
    if (!esGlobalCuentas && !unidadId) {
      setError('Seleccioná la rama a la que pertenece esta cuenta.');
      return;
    }

    const unidadIdPayload = esGlobalCuentas
      ? unidadId
        ? Number(unidadId)
        : null
      : Number(unidadId);

    // Una caja de efectivo no recibe transferencias: si cambia de tipo, los datos se borran.
    const datosTransferencia =
      tipo === 'BANCO'
        ? {
            alias: alias.trim(),
            cbu: cbu.trim(),
            titular: titular.trim(),
            mostrarEnMisCuotas,
          }
        : { alias: null, cbu: null, titular: null, mostrarEnMisCuotas: false };

    setGuardando(true);
    setError(null);

    try {
      if (esModoEdicion && cuentaAEditar) {
        const res = await api.patch(`/tesoreria/cuentas/${cuentaAEditar.id}`, {
          nombre: nombreLimpio,
          tipo,
          unidadId: unidadIdPayload,
          activa,
          ...datosTransferencia,
        });
        void queryClient.invalidateQueries({ queryKey: ['datos-para-pagar'] });

        if (onToast) {
          onToast(`Cuenta "${nombreLimpio}" actualizada con éxito.`);
        }
        onCuentaCreada(res.data);
      } else {
        const res = await api.post('/tesoreria/cuentas', {
          nombre: nombreLimpio,
          tipo,
          unidadId: unidadIdPayload,
          ...datosTransferencia,
        });
        void queryClient.invalidateQueries({ queryKey: ['datos-para-pagar'] });

        if (onToast) {
          onToast(`Cuenta "${nombreLimpio}" creada con éxito.`);
        }
        onCuentaCreada(res.data);
      }
      onCerrar();
    } catch (err: any) {
      const accion = esModoEdicion ? 'modificar' : 'crear';
      const msg = traducirErrorAmigable(err, `No se pudo ${accion} la cuenta financiera.`);
      setError(msg);
      if (onToast) {
        onToast(msg, 'error');
      }
    } finally {
      setGuardando(false);
    }
  };

  const handleEliminarCuenta = async () => {
    if (!cuentaAEditar) return;
    setEliminando(true);
    setError(null);

    try {
      const res = await api.delete(`/tesoreria/cuentas/${cuentaAEditar.id}`);
      const eliminadoPermanente = Boolean(res.data?.eliminadoPermanente);
      void queryClient.invalidateQueries({ queryKey: ['datos-para-pagar'] });

      setModalConfirmarEliminar(false);
      onCerrar();
      if (onCuentaEliminada) {
        onCuentaEliminada(cuentaAEditar, eliminadoPermanente);
      } else if (onToast) {
        onToast(
          eliminadoPermanente
            ? `Cuenta "${cuentaAEditar.nombre}" eliminada exitosamente.`
            : `Cuenta "${cuentaAEditar.nombre}" desactivada exitosamente (conserva historial de movimientos).`,
        );
      }
    } catch (err: any) {
      const msg = traducirErrorAmigable(err, 'No se pudo eliminar la cuenta financiera.');
      setError(msg);
      if (onToast) {
        onToast(msg, 'error');
      }
    } finally {
      setEliminando(false);
    }
  };

  return (
    <>
      <Drawer
        abierto={abierto}
        onCerrar={onCerrar}
        bloqueado={guardando || eliminando || modalConfirmarEliminar}
        mode="sheet"
        maxWidthClass="sm:max-w-md"
        titulo={esModoEdicion ? 'Editar cuenta financiera' : 'Nueva cuenta financiera'}
        subtitulo={
          esModoEdicion
            ? 'Modifica los datos de la cuenta o gestiona su estado.'
            : 'Creá una cuenta para registrar movimientos de caja o banco.'
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2.5 w-full">
            {esModoEdicion ? (
              <div className="flex flex-col gap-1 min-w-0">
                <Button
                  type="button"
                  variant="danger-ghost"
                  size="sm"
                  onClick={() => setModalConfirmarEliminar(true)}
                  disabled={guardando || eliminando || tieneSaldo}
                  aria-describedby={tieneSaldo ? 'cuenta-eliminar-motivo' : undefined}
                  className="gap-1.5 self-start"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Eliminar</span>
                </Button>
                {tieneSaldo && (
                  <span id="cuenta-eliminar-motivo" className="text-xs text-ink-muted">
                    Para eliminarla, primero transferí el saldo a otra cuenta.
                  </span>
                )}
              </div>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={onCerrar}
                disabled={guardando || eliminando}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                form="form-cuenta-financiera"
                variant="primary"
                size="md"
                loading={guardando}
                loadingText={esModoEdicion ? 'Guardando...' : 'Creando...'}
                disabled={eliminando}
              >
                {esModoEdicion ? 'Guardar cambios' : 'Crear cuenta'}
              </Button>
            </div>
          </div>
        }
      >
        <form id="form-cuenta-financiera" onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Nombre de la cuenta"
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Ej. MercadoPago Grupo, Banco Galicia..."
            disabled={guardando || eliminando}
            autoFocus={!esModoEdicion}
            helperText="Nombre visible para identificar la cuenta en arqueos y cobros."
          />

          <Select
            label="Tipo de cuenta"
            required
            value={tipo}
            onChange={(e) => setTipo(e.target.value as 'CAJA_EFECTIVO' | 'BANCO')}
            disabled={guardando || eliminando}
            leftIcon={tipo === 'BANCO' ? <Landmark className="w-4 h-4" /> : <Wallet className="w-4 h-4" />}
            helperText={
              tipo === 'BANCO'
                ? 'Cuenta bancaria o billetera virtual (transferencias, depósitos).'
                : 'Caja chica física o efectivo en mano para gastos diarios.'
            }
          >
            <option value="BANCO">Cuenta bancaria / billetera virtual</option>
            <option value="CAJA_EFECTIVO">Caja chica / efectivo físico</option>
          </Select>

          {tipo === 'BANCO' && (
            <fieldset className="p-3.5 rounded-xl border border-rule space-y-3.5">
              <legend className="px-1 text-xs font-bold text-ink-2">
                Para recibir transferencias (opcional)
              </legend>
              <p className="text-[13px] text-ink-muted">
                Datos bancarios de la cuenta. Podés elegir si se muestran a las familias en Mis
                cuotas con botón para copiarlos.
              </p>
              <Input
                label="Alias"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder="Ej. scouts.juan.xxiii"
                maxLength={20}
                autoCapitalize="none"
                autoComplete="off"
                disabled={guardando || eliminando}
              />
              <Input
                label="CBU o CVU"
                value={cbu}
                onChange={(e) => setCbu(e.target.value)}
                placeholder="22 números"
                inputMode="numeric"
                maxLength={30}
                autoComplete="off"
                disabled={guardando || eliminando}
              />
              <Input
                label="Titular"
                value={titular}
                onChange={(e) => setTitular(e.target.value)}
                placeholder="A nombre de quién figura al transferir"
                maxLength={150}
                autoComplete="off"
                disabled={guardando || eliminando}
              />
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-paper-2 border border-rule cursor-pointer">
                <input
                  type="checkbox"
                  checked={mostrarEnMisCuotas}
                  onChange={(e) => setMostrarEnMisCuotas(e.target.checked)}
                  disabled={guardando || eliminando}
                  className="mt-0.5 w-4 h-4 rounded text-brand focus:ring-brand accent-brand"
                />
                <span className="text-[13px] text-ink">
                  <strong>Mostrar en Mis cuotas</strong>
                  <span className="block text-xs text-ink-muted mt-0.5">
                    {mostrarEnMisCuotas
                      ? alias.trim() || cbu.trim()
                        ? 'Las familias verán el alias, CBU/CVU y titular de esta cuenta en Mis cuotas.'
                        : 'Cargá al menos un alias o CBU/CVU para que la cuenta aparezca en Mis cuotas.'
                      : 'Los datos quedan guardados en la cuenta, pero no se muestran en Mis cuotas.'}
                  </span>
                </span>
              </label>
            </fieldset>
          )}

          {esGlobalCuentas ? (
            <Select
              label="Sección"
              value={unidadId}
              onChange={(e) => setUnidadId(e.target.value)}
              disabled={guardando || eliminando}
              leftIcon={<Building2 className="w-4 h-4" />}
            >
              <option value="">General del grupo (central)</option>
              {unidadesDisponibles.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.nombre}
                </option>
              ))}
            </Select>
          ) : unidadesDisponibles.length > 1 ? (
            <Select
              label="Rama de la cuenta"
              required
              value={unidadId}
              onChange={(e) => setUnidadId(e.target.value)}
              disabled={guardando || eliminando}
              leftIcon={<Building2 className="w-4 h-4" />}
              helperText="Esta cuenta operará exclusivamente en la rama seleccionada."
            >
              {unidadesDisponibles.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.nombre}
                </option>
              ))}
            </Select>
          ) : (
            unidadesDisponibles.length === 1 && (
              <div className="p-3 rounded-xl bg-paper-2 border border-rule text-xs flex items-center justify-between text-ink-2">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Building2 className="w-4 h-4 text-brand" />
                  <span>Alcance:</span>
                </span>
                <span className="font-bold text-ink">{unidadesDisponibles[0].nombre}</span>
              </div>
            )
          )}

          {esModoEdicion && (
            <Select
              label="Estado de la cuenta"
              required
              value={activa ? 'ACTIVA' : 'INACTIVA'}
              onChange={(e) => setActiva(e.target.value === 'ACTIVA')}
              disabled={guardando || eliminando}
              helperText={
                activa
                  ? 'La cuenta está habilitada para cobros, egresos y transferencias.'
                  : 'La cuenta no recibirá nuevos movimientos pero conservará su historial contable.'
              }
            >
              <option value="ACTIVA">Activa</option>
              <option value="INACTIVA">Inactiva (deshabilitada)</option>
            </Select>
          )}

          {esModoEdicion && cuentaAEditar && (
            <div className="p-3.5 rounded-xl bg-paper-2 border border-rule text-sm flex justify-between items-center text-ink-2">
              <span>Saldo actual:</span>
              <span className="font-bold text-ink">{formatearMoneda(cuentaAEditar.saldoActual)}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 font-medium"
            >
              {error}
            </div>
          )}
        </form>
      </Drawer>

      {modalConfirmarEliminar && cuentaAEditar && (
        <ModalConfirmacion
          abierto={modalConfirmarEliminar}
          onCerrar={() => !eliminando && setModalConfirmarEliminar(false)}
          onConfirmar={handleEliminarCuenta}
          titulo="Eliminar cuenta financiera"
          tipo="peligro"
          textoConfirmar={eliminando ? 'Eliminando...' : 'Sí, eliminar cuenta'}
          textoCancelar="Cancelar"
          cargando={eliminando}
          mensaje={
            <div className="space-y-3">
              <p className="text-sm text-ink leading-relaxed">
                ¿Estás seguro de que deseas eliminar o desactivar la cuenta{' '}
                <strong className="text-ink font-bold">"{cuentaAEditar.nombre}"</strong>?
              </p>
              <p className="text-xs text-ink-muted leading-relaxed">
                Para poder eliminarla, el saldo debe ser exactamente $0,00. Si la cuenta ya tiene movimientos contables registrados, se archivará como inactiva para preservar el libro diario.
              </p>
            </div>
          }
        />
      )}
    </>
  );
};
