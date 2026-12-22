import React, { useState, useRef, useEffect } from 'react';
import { validarNuevaContrasena } from '../lib/formValidation';
import { BotonVerContrasena } from '../components/ui/BotonVerContrasena';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { obtenerRutaInicialUsuario } from '../lib/permisos';
import { traducirErrorAmigable } from '../lib/formatters';
import { ThemeToggle } from '../components/ThemeToggle';
import { AppShell } from '../components/layout/AppShell';
import { Button } from '../components/ui/Button';
import { KeyRound, AlertCircle, CheckCircle2, ArrowLeft, Check } from 'lucide-react';

export const CambiarClave: React.FC = () => {
  const [claveActual, setClaveActual] = useState('');
  const [claveNueva, setClaveNueva] = useState('');
  const [claveRepetir, setClaveRepetir] = useState('');
  const [mostrarActual, setMostrarActual] = useState(false);
  const [mostrarNueva, setMostrarNueva] = useState(false);
  const [mostrarRepetir, setMostrarRepetir] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const {
    usuario,
    requiereCambioClave,
    setRequiereCambioClave,
    setSesion,
    logout,
    cuentasGuardadas,
    cargarCuentasGuardadas,
    salirDeEstaCuenta,
  } = useAuthStore();
  const navigate = useNavigate();
  const redirectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (requiereCambioClave) {
      void cargarCuentasGuardadas();
    }
  }, [requiereCambioClave, cargarCuentasGuardadas]);

  useEffect(() => {
    return () => {
      if (redirectTimeoutRef.current) {
        clearTimeout(redirectTimeoutRef.current);
      }
    };
  }, []);

  // Sin .trim(): el login y el backend no recortan la contraseña; recortarla acá guardaba una
  // clave distinta de la tipeada (con un espacio al final, después no coincidía al ingresar).
  const actual = claveActual;
  const nueva = claveNueva;
  const repetir = claveRepetir;

  // El modo (obligatorio o normal) queda fijo desde que se guarda hasta redirigir: antes el store
  // pasaba a "no obligatorio" al instante y la pantalla cambiaba de layout durante 900ms.
  const [obligatorioAlGuardar, setObligatorioAlGuardar] = useState<boolean | null>(null);
  const obligatorio = obligatorioAlGuardar ?? requiereCambioClave;

  const reglaLargoOk = nueva.length >= 8;
  const reglaDistintaOk =
    nueva.length > 0 &&
    nueva !== (usuario?.dni || '') &&
    (requiereCambioClave || nueva !== actual);
  const reglaCoincideOk = nueva.length > 0 && nueva === repetir;
  const formularioValido =
    (requiereCambioClave || actual.length > 0) &&
    reglaLargoOk &&
    reglaDistintaOk &&
    reglaCoincideOk;

  const rutaDestino = () =>
    obtenerRutaInicialUsuario({
      autenticado: useAuthStore.getState().autenticado,
      requiereCambioClave: false,
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setExito(null);

    if (!requiereCambioClave && !actual) {
      setError('Ingresá tu contraseña actual.');
      return;
    }
    const errorClave = validarNuevaContrasena({
      nueva,
      repetir,
      actual: requiereCambioClave ? undefined : actual,
      dni: usuario?.dni,
    });
    if (errorClave) {
      setError(errorClave);
      return;
    }

    setCargando(true);
    try {
      const res = await api.post('/auth/cambiar-clave', {
        ...(requiereCambioClave ? {} : { claveActual: actual }),
        claveNueva: nueva,
      });

      setObligatorioAlGuardar(requiereCambioClave);
      const payload = res.data;
      if (payload?.usuario && Array.isArray(payload?.asignaciones)) {
        setSesion({
          usuario: payload.usuario,
          requiereCambioClave: Boolean(payload.requiereCambioClave),
          asignaciones: payload.asignaciones,
        });
      }
      setRequiereCambioClave(false);
      setExito('Contraseña actualizada correctamente.');

      if (redirectTimeoutRef.current) {
        clearTimeout(redirectTimeoutRef.current);
      }
      redirectTimeoutRef.current = setTimeout(() => {
        navigate(rutaDestino(), { replace: true });
      }, 900);
    } catch (err: any) {
      setError(traducirErrorAmigable(err, 'Error al actualizar la contraseña.'));
    } finally {
      setCargando(false);
    }
  };

  const cardContenido = (
    <div className="sm:mx-auto sm:w-full sm:max-w-md w-full s-anim-view">
      <div className="s-card py-7 px-6 sm:px-8 rounded-2xl">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-5 h-5 text-brand shrink-0" />
            <h1 className="text-xl sm:text-2xl font-extrabold text-ink truncate">
              {obligatorio ? 'Cambio obligatorio de contraseña' : 'Cambiar contraseña'}
            </h1>
          </div>

          {!obligatorio && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              onClick={() =>
                (window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate('/mi-espacio?tab=perfil')
              }
            >
              Volver
            </Button>
          )}
        </div>

        <div
          className={`${
            obligatorio ? 's-badge-warn rounded-xl p-3.5 text-sm font-medium' : 'text-sm text-ink-muted'
          } mb-5 leading-relaxed`}
        >
          {obligatorio
            ? 'Ingresaste con contraseña temporal o alta inicial. Por seguridad, definí una contraseña personal de al menos 8 caracteres para continuar.'
            : 'Ingresá tu contraseña actual y definí una nueva contraseña personal de al menos 8 caracteres.'}
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          {error && (
            <div
              role="alert"
              className="s-badge-err p-3.5 rounded-xl text-sm font-semibold flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {exito && (
            <div
              role="status"
              className="s-badge-ok p-3.5 rounded-xl text-sm font-bold flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{exito}</span>
            </div>
          )}

          {!obligatorio && (
            <div>
              <label htmlFor="clave-actual" className="block text-sm font-semibold text-ink">
                Contraseña actual
              </label>
              <div className="mt-1.5 relative">
                <input
                  id="clave-actual"
                  type={mostrarActual ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={claveActual}
                  onChange={(e) => setClaveActual(e.target.value)}
                  placeholder="••••••••"
                  className="s-input w-full min-h-[46px] pl-3.5 pr-12 py-2.5 rounded-xl text-base sm:text-[15px]"
                />
                <BotonVerContrasena visible={mostrarActual} onToggle={() => setMostrarActual((x) => !x)} etiqueta="contraseña actual" />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="clave-nueva" className="block text-sm font-semibold text-ink">
              Nueva contraseña
            </label>
            <div className="mt-1.5 relative">
              <input
                id="clave-nueva"
                type={mostrarNueva ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={claveNueva}
                onChange={(e) => setClaveNueva(e.target.value)}
                placeholder="••••••••"
                className="s-input w-full min-h-[46px] pl-3.5 pr-12 py-2.5 rounded-xl text-base sm:text-[15px]"
              />
              <BotonVerContrasena visible={mostrarNueva} onToggle={() => setMostrarNueva((x) => !x)} etiqueta="nueva contraseña" />
            </div>
          </div>

          <div>
            <label htmlFor="clave-repetir" className="block text-sm font-semibold text-ink">
              Repetir nueva contraseña
            </label>
            <div className="mt-1.5 relative">
              <input
                id="clave-repetir"
                type={mostrarRepetir ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={claveRepetir}
                onChange={(e) => setClaveRepetir(e.target.value)}
                placeholder="••••••••"
                className="s-input w-full min-h-[46px] pl-3.5 pr-12 py-2.5 rounded-xl text-base sm:text-[15px]"
              />
              <BotonVerContrasena visible={mostrarRepetir} onToggle={() => setMostrarRepetir((x) => !x)} etiqueta="repetición de contraseña" />
            </div>
          </div>

          {/* Lista de verificación en vivo */}
          <div className="s-panel rounded-xl p-3.5 space-y-2 text-[13px]">
            <div
              className={`flex items-center gap-2 ${
                reglaLargoOk ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-ink-muted'
              }`}
            >
              {reglaLargoOk ? <Check className="w-3.5 h-3.5 shrink-0" /> : <span className="w-3.5 text-center">○</span>}
              <span>Mínimo 8 caracteres</span>
            </div>
            <div
              className={`flex items-center gap-2 ${
                reglaDistintaOk ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-ink-muted'
              }`}
            >
              {reglaDistintaOk ? <Check className="w-3.5 h-3.5 shrink-0" /> : <span className="w-3.5 text-center">○</span>}
              <span>Distinta a tu DNI y contraseña actual</span>
            </div>
            <div
              className={`flex items-center gap-2 ${
                reglaCoincideOk ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-ink-muted'
              }`}
            >
              {reglaCoincideOk ? <Check className="w-3.5 h-3.5 shrink-0" /> : <span className="w-3.5 text-center">○</span>}
              <span>Ambas contraseñas coinciden</span>
            </div>
          </div>

          <Button
            type="submit"
            disabled={cargando || !formularioValido}
            loading={cargando}
            variant="primary"
            size="lg"
            className="w-full"
          >
            {cargando ? 'Guardando…' : 'Confirmar nueva contraseña'}
          </Button>
          {obligatorio && (
            <div className="space-y-1 pt-1">
              {cuentasGuardadas.length > 1 && (
                <button
                  type="button"
                  onClick={async () => {
                    const { cambioASiguiente } = await salirDeEstaCuenta();
                    navigate(cambioASiguiente ? '/inicio' : '/login', { replace: true });
                  }}
                  className="w-full min-h-[42px] text-sm font-bold text-brand hover:underline cursor-pointer"
                >
                  Volver a otra cuenta
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/login', { replace: true });
                }}
                className="w-full min-h-[40px] text-sm font-semibold text-ink-muted hover:text-ink underline underline-offset-2 cursor-pointer"
              >
                {cuentasGuardadas.length > 1 ? 'Cerrar todas las sesiones' : 'Cerrar sesión'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );

  if (!obligatorio) {
    return (
      <AppShell title="Cambiar contraseña">
        <div className="py-4 sm:py-8 flex justify-center">{cardContenido}</div>
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col">
      <div className="absolute top-4 right-4 z-20">
        <ThemeToggle variant="segmented" />
      </div>
      <div className="flex-1 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
        {cardContenido}
      </div>
    </div>
  );
};
