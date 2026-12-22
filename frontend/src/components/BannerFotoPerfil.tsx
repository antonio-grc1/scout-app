import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, X } from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { useOfflineStore } from '../store/offlineStore';
import { fotoPerfilPospuesta } from '../lib/fotoPerfil';
import { ModalFotoMiembro } from './ModalFotoMiembro';
import { Button } from './ui/Button';

const clavePospuesto = (usuarioId: number) => `scout_foto_banner_pospuesto_${usuarioId}`;

function leerPospuesto(usuarioId: number): boolean {
  try {
    return fotoPerfilPospuesta(localStorage.getItem(clavePospuesto(usuarioId)));
  } catch {
    return false;
  }
}

interface PerfilFoto {
  id: number;
  nombre?: string | null;
  apellido?: string | null;
  fotoArchivoId?: number | null;
}

/**
 * Cartel de Inicio que invita a quien todavía no tiene foto de perfil (incluidas las cuentas
 * nuevas) a agregarla. Abre el mismo recorte que Mi espacio; "Ahora no" lo oculta unos días.
 */
export const BannerFotoPerfil: React.FC = () => {
  const usuarioId = useAuthStore((s) => s.usuario?.id);
  const isOnline = useOfflineStore((s) => s.isOnline);
  const queryClient = useQueryClient();
  const [modalAbierto, setModalAbierto] = useState(false);
  const [pospuesto, setPospuesto] = useState(() => (usuarioId ? leerPospuesto(usuarioId) : false));

  useEffect(() => {
    setPospuesto(usuarioId ? leerPospuesto(usuarioId) : false);
    setModalAbierto(false);
  }, [usuarioId]);

  const perfilQuery = useQuery({
    queryKey: ['mi-perfil-foto', usuarioId],
    enabled: Boolean(usuarioId) && !pospuesto,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => (await api.get<PerfilFoto>('/miembros/mi-perfil')).data,
  });
  const perfil = perfilQuery.data;

  const posponer = () => {
    if (!usuarioId) return;
    try {
      localStorage.setItem(clavePospuesto(usuarioId), String(Date.now()));
    } catch {
      /* sin persistencia: se oculta solo en esta visita */
    }
    setPospuesto(true);
  };

  // Se mantiene montado mientras el modal está abierto, aunque la foto ya se haya guardado.
  if (!modalAbierto && (pospuesto || !isOnline || !perfil || perfil.fotoArchivoId)) return null;

  return (
    <>
      {!perfil?.fotoArchivoId && (
        <div className="s-panel rounded-2xl border border-brand/35 bg-brand-soft/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-ink">Sumá tu foto de perfil</div>
              <p className="text-xs text-ink-muted mt-0.5">
                Ayuda a que los educadores y el resto del grupo te reconozcan.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            <button
              type="button"
              onClick={posponer}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-ink-muted hover:text-ink hover:bg-paper-3 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Ahora no
            </button>
            <Button type="button" variant="primary" size="sm" onClick={() => setModalAbierto(true)}>
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Agregar foto
            </Button>
          </div>
        </div>
      )}
      {perfil && (
        <ModalFotoMiembro
          abierto={modalAbierto}
          onCerrar={() => setModalAbierto(false)}
          miembro={perfil}
          esPropio
          onCambio={(fotoArchivoId) => {
            queryClient.setQueryData<PerfilFoto>(['mi-perfil-foto', usuarioId], (prev) =>
              prev ? { ...prev, fotoArchivoId } : prev,
            );
            void useAuthStore.getState().refrescarSesionDesdeServidor();
          }}
        />
      )}
    </>
  );
};
