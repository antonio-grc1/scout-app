import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Check, KeyRound } from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { obtenerRutaInicialUsuario } from '../lib/permisos';
import { traducirErrorAmigable } from '../lib/formatters';
import { validarNuevaContrasena } from '../lib/formValidation';
import { ThemeToggle } from '../components/ThemeToggle';
import { Button } from '../components/ui/Button';
import { BotonVerContrasena } from '../components/ui/BotonVerContrasena';

/** Destino del enlace que llega por correo al usar "¿Olvidaste tu contraseña?". */
export const RestablecerClave: React.FC = () => {
  const [searchParams] = useSearchParams();
  // Se lee una sola vez y se quita de la barra de direcciones (no queda en el historial).
  const [token] = useState(() => searchParams.get('token') ?? '');
  const [claveNueva, setClaveNueva] = useState('');
  const [claveRepetir, setClaveRepetir] = useState('');
  const [mostrarNueva, setMostrarNueva] = useState(false);
  const [mostrarRepetir, setMostrarRepetir] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const setSesion = useAuthStore((s) => s.setSesion);
  const navigate = useNavigate();

  useEffect(() => {
    if (searchParams.has('token')) navigate('/restablecer-clave', { replace: true });
  }, [searchParams, navigate]);

  const reglaLargoOk = claveNueva.length >= 8;
  const reglaCoincideOk = claveNueva.length > 0 && claveNueva === claveRepetir;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const errorClave = validarNuevaContrasena({ nueva: claveNueva, repetir: claveRepetir });
    if (errorClave) {
      setError(errorClave);
      return;
    }
    setCargando(true);
    try {
      const res = await api.post(
        '/auth/restablecer-clave',
        { token, claveNueva },
        { timeout: 45000 },
      );
      setSesion(res.data);
      navigate(obtenerRutaInicialUsuario({ autenticado: true, requiereCambioClave: false }), {
        replace: true,
      });
    } catch (err: any) {
      setError(traducirErrorAmigable(err, 'No se pudo cambiar la contraseña. Intentá nuevamente.'));
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col">
      <div className="absolute top-4 right-4 z-20">
        <ThemeToggle variant="segmented" />
      </div>
      <div className="flex-1 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="sm:mx-auto sm:w-full sm:max-w-md w-full s-anim-view">
          <div className="s-card py-7 px-6 sm:px-8 rounded-2xl">
            <div className="flex items-center gap-2.5 mb-3">
              <KeyRound className="w-5 h-5 text-brand shrink-0" />
              <h1 className="text-xl sm:text-2xl font-extrabold text-ink">Elegí una nueva contraseña</h1>
            </div>

            {!token ? (
              <div className="space-y-4">
                <div role="alert" className="s-badge-err p-3.5 rounded-xl text-sm font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>El enlace está incompleto. Abrilo de nuevo desde el correo o pedí uno nuevo.</span>
                </div>
                <Link to="/login" className="block text-center text-sm font-bold text-brand hover:underline min-h-[44px] leading-[44px]">
                  Ir al inicio de sesión
                </Link>
              </div>
            ) : (
              <form className="space-y-4" onSubmit={handleSubmit}>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Definí una contraseña personal de al menos 8 caracteres. Al guardarla vas a entrar
                  directamente y se cerrarán las sesiones abiertas en otros dispositivos.
                </p>

                {error && (
                  <div role="alert" className="s-badge-err p-3.5 rounded-xl text-sm font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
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

                <div className="s-panel rounded-xl p-3.5 space-y-2 text-[13px]">
                  {[
                    [reglaLargoOk, 'Mínimo 8 caracteres'],
                    [reglaCoincideOk, 'Ambas contraseñas coinciden'],
                  ].map(([ok, texto]) => (
                    <div
                      key={String(texto)}
                      className={`flex items-center gap-2 ${ok ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-ink-muted'}`}
                    >
                      {ok ? <Check className="w-3.5 h-3.5 shrink-0" /> : <span className="w-3.5 text-center">○</span>}
                      <span>{texto}</span>
                    </div>
                  ))}
                </div>

                <Button
                  type="submit"
                  disabled={cargando || !reglaLargoOk || !reglaCoincideOk}
                  loading={cargando}
                  variant="primary"
                  size="lg"
                  className="w-full"
                >
                  {cargando ? 'Guardando…' : 'Guardar y entrar'}
                </Button>
                <Link to="/login" className="block text-center text-sm font-semibold text-ink-muted hover:text-ink min-h-[44px] leading-[44px]">
                  ← Volver al inicio de sesión
                </Link>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
