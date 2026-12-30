import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Compass, Plus, ArrowLeft } from 'lucide-react';
import { calcularEdadAlCorte30Junio, traducirErrorAmigable } from '../lib/formatters';
import {
  enviarPreinscripcionPublica,
  obtenerInfoPublicaPreinscripcion,
} from '../services/preinscripciones.service';
import { BrandLogo, Button, Input, Textarea } from '../components/ui';

export const PreinscripcionPublicaPage: React.FC = () => {
  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [dni, setDni] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [nombreResponsable, setNombreResponsable] = useState('');
  const [telefonoContacto, setTelefonoContacto] = useState('');
  const [emailContacto, setEmailContacto] = useState('');
  const [observacionesFamilia, setObservacionesFamilia] = useState('');
  const [sitioWeb, setSitioWeb] = useState('');
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [enviadoInfo, setEnviadoInfo] = useState<{
    nombre: string;
    ramaSugeridaNombre: string | null;
  } | null>(null);

  const infoQuery = useQuery({
    queryKey: ['preinscripcion-publico-info'],
    staleTime: 1000 * 60 * 10,
    queryFn: obtenerInfoPublicaPreinscripcion,
  });

  const ramaSugerida = useMemo(() => {
    if (!fechaNacimiento || !infoQuery.data?.ramas?.length) return null;
    const edad = calcularEdadAlCorte30Junio(fechaNacimiento, infoQuery.data.cicloAnio);
    if (edad === null || edad < 3 || edad > 99) return null;
    return (
      infoQuery.data.ramas.find((r) => edad >= r.edadMinima && edad <= r.edadMaxima) ?? null
    );
  }, [fechaNacimiento, infoQuery.data]);

  const enviarMutation = useMutation({
    mutationFn: () =>
      enviarPreinscripcionPublica({
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        dni: dni.trim() || null,
        fechaNacimiento,
        nombreResponsable: nombreResponsable.trim(),
        telefonoContacto: telefonoContacto.trim(),
        emailContacto: emailContacto.trim() || null,
        observacionesFamilia: observacionesFamilia.trim() || null,
        ...(sitioWeb ? { sitioWeb } : {}),
      }),
    onSuccess: (res) => {
      setErrorForm(null);
      setEnviadoInfo({
        nombre: `${nombre.trim()} ${apellido.trim()}`,
        ramaSugeridaNombre: res.ramaSugeridaNombre,
      });
    },
    onError: (err) => {
      setErrorForm(
        traducirErrorAmigable(err, 'No pudimos enviar la solicitud. Revisá los datos e intentá de nuevo.'),
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm(null);
    if (nombre.trim().length < 2 || apellido.trim().length < 2) {
      setErrorForm('Ingresá nombre y apellido del aspirante.');
      return;
    }
    if (!fechaNacimiento) {
      setErrorForm('Indicá la fecha de nacimiento.');
      return;
    }
    if (nombreResponsable.trim().length < 2) {
      setErrorForm('Ingresá el nombre del adulto responsable.');
      return;
    }
    if (telefonoContacto.trim().length < 6) {
      setErrorForm('Ingresá un teléfono o WhatsApp válido.');
      return;
    }
    enviarMutation.mutate();
  };

  const preinscribirOtroHermano = () => {
    // Mantiene los datos del adulto responsable para agilizar la carga de hermanos.
    setNombre('');
    setDni('');
    setFechaNacimiento('');
    setObservacionesFamilia('');
    setErrorForm(null);
    setEnviadoInfo(null);
  };

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col justify-center py-8 px-4 sm:px-6">
      <div className="max-w-xl w-full mx-auto space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <BrandLogo size="lg" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink">
            Pre-inscripción Scout
          </h1>
          <p className="text-sm text-ink-muted max-w-md mx-auto">
            Completá los datos para sumarte al Grupo Scout Juan XXIII. El equipo educativo se va a comunicar con vos para confirmar vacante y horarios.
          </p>
        </div>

        <div className="s-card rounded-3xl p-6 sm:p-8 shadow-sm">
          {enviadoInfo ? (
            <div className="text-center space-y-5 py-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-extrabold text-ink">¡Solicitud recibida!</h2>
                <p className="text-sm text-ink-2">
                  Registramos la pre-inscripción de <strong>{enviadoInfo.nombre}</strong>.
                  {enviadoInfo.ramaSugeridaNombre ? (
                    <>
                      {' '}
                      Según su edad, la rama sugerida es{' '}
                      <strong className="text-brand">{enviadoInfo.ramaSugeridaNombre}</strong>.
                    </>
                  ) : null}
                </p>
                <p className="text-xs text-ink-muted">
                  Nos pondremos en contacto por teléfono o email a la brevedad.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
                <Button type="button" variant="secondary" onClick={preinscribirOtroHermano}>
                  <Plus className="w-4 h-4" />
                  <span>Pre-inscribir otro hermano/a</span>
                </Button>
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-brand text-brand-contrast text-sm font-bold hover:opacity-95 transition"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Ir al inicio de sesión</span>
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorForm && (
                <div
                  role="alert"
                  className="s-badge-err p-3.5 rounded-xl text-sm font-semibold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorForm}</span>
                </div>
              )}

              {/* Campo honeypot invisible */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="sitioWeb">Sitio web</label>
                <input
                  id="sitioWeb"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={sitioWeb}
                  onChange={(e) => setSitioWeb(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-brand">
                  Datos del aspirante
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Nombre"
                  required
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej: Sofía"
                />
                <Input
                  label="Apellido"
                  required
                  value={apellido}
                  onChange={(e) => setApellido(e.target.value)}
                  placeholder="Ej: Pérez"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Fecha de nacimiento"
                  type="date"
                  required
                  value={fechaNacimiento}
                  onChange={(e) => setFechaNacimiento(e.target.value)}
                />
                <Input
                  label="DNI (opcional)"
                  inputMode="numeric"
                  value={dni}
                  onChange={(e) => setDni(e.target.value.replace(/\D/g, '').slice(0, 11))}
                  placeholder="Solo números"
                />
              </div>

              {ramaSugerida && (
                <div className="rounded-xl bg-brand/10 border border-brand/30 px-3.5 py-2.5 flex items-center gap-2 text-sm">
                  <Compass className="w-4 h-4 text-brand shrink-0" />
                  <span className="text-ink">
                    Rama sugerida según edad:{' '}
                    <strong className="text-brand">{ramaSugerida.nombre}</strong>{' '}
                    <span className="text-xs text-ink-muted">
                      ({ramaSugerida.edadMinima} a {ramaSugerida.edadMaxima} años)
                    </span>
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-rule space-y-1">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-brand">
                  Datos de contacto (familia)
                </h2>
              </div>

              <Input
                label="Nombre y apellido del adulto responsable"
                required
                value={nombreResponsable}
                onChange={(e) => setNombreResponsable(e.target.value)}
                placeholder="Ej: Marta Gómez"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Teléfono / WhatsApp"
                  type="tel"
                  required
                  value={telefonoContacto}
                  onChange={(e) => setTelefonoContacto(e.target.value)}
                  placeholder="Ej: 11 5555 1234"
                />
                <Input
                  label="Email (opcional)"
                  type="email"
                  value={emailContacto}
                  onChange={(e) => setEmailContacto(e.target.value)}
                  placeholder="familia@email.com"
                />
              </div>

              <Textarea
                label="Consultas u observaciones (opcional)"
                rows={3}
                maxLength={600}
                value={observacionesFamilia}
                onChange={(e) => setObservacionesFamilia(e.target.value)}
                placeholder="Si tiene hermanos en el grupo, alergias importantes o alguna consulta, contanos brevemente."
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                loading={enviarMutation.isPending}
                disabled={enviarMutation.isPending}
              >
                {enviarMutation.isPending ? 'Enviando solicitud…' : 'Enviar pre-inscripción'}
              </Button>

              <p className="text-center text-xs text-ink-muted pt-1">
                ¿Ya formás parte del grupo?{' '}
                <Link to="/login" className="font-bold text-brand hover:underline">
                  Ingresá con tu DNI
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
