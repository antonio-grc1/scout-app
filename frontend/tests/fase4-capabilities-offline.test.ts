import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };
}

let vite: ViteDevServer;

before(async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });

  vite = await createServer({
    root: process.cwd(),
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  });
});

after(async () => {
  await vite?.close();
});

describe('Fase 4: capabilities.ts (multi-rol, alcance UNIDAD y cero hardcoding por nombre)', () => {
  it('deriva capacidades por permisos declarativos sin depender del nombre del rol', async () => {
    const { computeCapabilities } = await vite.ssrLoadModule('/src/core/capabilities.ts');

    // Nombre arbitrario con permisos reales -> habilita exactamente esos permisos
    const capsArbitrario = computeCapabilities([
      {
        unidadId: 3,
        unidadNombre: 'Unidad Scout',
        rol: 'Colaborador Sin Nombre Conocido',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver', 'cobranzas.editar', 'pases.ver', 'pases.editar'],
      },
    ]);

    assert.equal(capsArbitrario.scope, 'UNIDAD');
    assert.equal(capsArbitrario.esUnidad, true);
    assert.equal(capsArbitrario.esGlobal, false);
    assert.equal(capsArbitrario.esMultiRol, true);
    assert.equal(capsArbitrario.canViewMiembros, true);
    assert.equal(capsArbitrario.canCobrar, true);
    assert.equal(capsArbitrario.canViewPases, true);
    assert.equal(capsArbitrario.canExecutePases, true);
    assert.equal(capsArbitrario.canExecuteEgreso, false);
    assert.equal(capsArbitrario.canSeeCajaContabilidad, false);
    assert.equal(capsArbitrario.canManagePlantillas, false);
    assert.equal(capsArbitrario.canEditOrganizacion, false);

    // Nombre privilegiado pero sin permisos -> no habilita acciones administrativas
    const capsSinPermisos = computeCapabilities([
      {
        unidadId: 1,
        unidadNombre: 'Jefatura',
        rol: 'Jefe de Grupo',
        tipoMiembro: 'PROTAGONISTA',
        alcance: 'PROPIO',
        permisos: [],
      },
    ]);

    assert.equal(capsSinPermisos.scope, 'PROPIO');
    assert.equal(capsSinPermisos.esPropio, true);
    assert.equal(capsSinPermisos.esMultiRol, false);
    assert.equal(capsSinPermisos.canViewMiembros, false);
    assert.equal(capsSinPermisos.canSeeTesoreriaGestion, false);
    assert.equal(capsSinPermisos.canEditOrganizacion, false);
    assert.equal(capsSinPermisos.canViewInicio, true);
    assert.equal(capsSinPermisos.canViewMiEspacio, true);
    assert.equal(capsSinPermisos.canViewAvisos, true);
    assert.equal(capsSinPermisos.canViewAvisosEnviados, false);
    assert.equal(capsSinPermisos.canSendAvisos, false);
    assert.equal(capsSinPermisos.canSendAvisosGlobales, false);
  });

  it('calcula capacidades de avisos según permiso y alcance (PROPIO, UNIDAD, GLOBAL)', async () => {
    const { computeCapabilities } = await vite.ssrLoadModule('/src/core/capabilities.ts');

    const capsPropio = computeCapabilities([
      {
        unidadId: 2,
        unidadNombre: 'Manada',
        rol: 'Protagonista',
        tipoMiembro: 'PROTAGONISTA',
        alcance: 'PROPIO',
        permisos: ['avisos.ver'],
      },
    ]);
    assert.equal(capsPropio.canViewAvisos, true);
    assert.equal(capsPropio.canViewAvisosEnviados, false);
    assert.equal(capsPropio.canSendAvisos, false);
    assert.equal(capsPropio.canSendAvisosGlobales, false);

    const capsUnidadSoloLectura = computeCapabilities([
      {
        unidadId: 3,
        unidadNombre: 'Rama Scout',
        rol: 'Colaborador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['avisos.ver'],
      },
    ]);
    assert.equal(capsUnidadSoloLectura.canViewAvisos, true);
    assert.equal(capsUnidadSoloLectura.canViewAvisosEnviados, true);
    assert.equal(capsUnidadSoloLectura.canSendAvisos, false);
    assert.equal(capsUnidadSoloLectura.canSendAvisosGlobales, false);

    const capsUnidadEdicion = computeCapabilities([
      {
        unidadId: 3,
        unidadNombre: 'Rama Scout',
        rol: 'Educador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['avisos.ver', 'avisos.editar'],
      },
    ]);
    assert.equal(capsUnidadEdicion.canViewAvisosEnviados, true);
    assert.equal(capsUnidadEdicion.canSendAvisos, true);
    assert.equal(capsUnidadEdicion.canSendAvisosGlobales, false);

    const capsGlobalEdicion = computeCapabilities([
      {
        unidadId: 1,
        unidadNombre: 'Jefatura',
        rol: 'Jefe de Grupo',
        tipoMiembro: 'EDUCADOR',
        alcance: 'GLOBAL',
        permisos: ['avisos.editar'],
      },
    ]);
    assert.equal(capsGlobalEdicion.canViewAvisos, true);
    assert.equal(capsGlobalEdicion.canViewAvisosEnviados, true);
    assert.equal(capsGlobalEdicion.canSendAvisos, true);
    assert.equal(capsGlobalEdicion.canSendAvisosGlobales, true);
  });

  it('calcula capacidades de campamentos según permiso y alcance (PROPIO, UNIDAD, GLOBAL)', async () => {
    const { computeCapabilities } = await vite.ssrLoadModule('/src/core/capabilities.ts');

    const capsPropio = computeCapabilities([
      {
        unidadId: 2,
        unidadNombre: 'Manada',
        rol: 'Protagonista',
        tipoMiembro: 'PROTAGONISTA',
        alcance: 'PROPIO',
        permisos: ['campamentos.ver'],
      },
    ]);
    assert.equal(capsPropio.canViewCampamentos, true);
    assert.equal(capsPropio.canManageCampamentos, false);
    assert.equal(capsPropio.canEditCampamentos, false);
    assert.equal(capsPropio.canCreateGlobalCampamentos, false);

    const capsUnidadEdicion = computeCapabilities([
      {
        unidadId: 3,
        unidadNombre: 'Rama Scout',
        rol: 'Educador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['campamentos.ver', 'campamentos.editar'],
      },
    ]);
    assert.equal(capsUnidadEdicion.canViewCampamentos, true);
    assert.equal(capsUnidadEdicion.canManageCampamentos, true);
    assert.equal(capsUnidadEdicion.canEditCampamentos, true);
    assert.equal(capsUnidadEdicion.canCreateGlobalCampamentos, false);

    const capsGlobalEdicion = computeCapabilities([
      {
        unidadId: 1,
        unidadNombre: 'Jefatura',
        rol: 'Jefe de Grupo',
        tipoMiembro: 'EDUCADOR',
        alcance: 'GLOBAL',
        permisos: ['campamentos.editar'],
      },
    ]);
    assert.equal(capsGlobalEdicion.canManageCampamentos, true);
    assert.equal(capsGlobalEdicion.canEditCampamentos, true);
    assert.equal(capsGlobalEdicion.canCreateGlobalCampamentos, true);
  });

  it('habilita el panel de progresión de rama solo con alcance UNIDAD o GLOBAL', async () => {
    const { computeCapabilities } = await vite.ssrLoadModule('/src/core/capabilities.ts');

    const capsPropio = computeCapabilities([
      {
        unidadId: 2,
        unidadNombre: 'Manada',
        rol: 'Protagonista',
        tipoMiembro: 'PROTAGONISTA',
        alcance: 'PROPIO',
        permisos: ['progresion.ver'],
      },
    ]);
    assert.equal(capsPropio.canViewProgresionUnidad, false);
    assert.equal(capsPropio.canEditProgresion, false);

    const capsEducador = computeCapabilities([
      {
        unidadId: 3,
        unidadNombre: 'Unidad Scout',
        rol: 'Educador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver', 'progresion.ver', 'progresion.editar'],
      },
    ]);
    assert.equal(capsEducador.canViewProgresionUnidad, true);
    assert.equal(capsEducador.canEditProgresion, true);

    const capsSoloLectura = computeCapabilities([
      {
        unidadId: 3,
        unidadNombre: 'Unidad Scout',
        rol: 'Colaborador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver', 'progresion.ver'],
      },
    ]);
    assert.equal(capsSoloLectura.canViewProgresionUnidad, true);
    assert.equal(capsSoloLectura.canEditProgresion, false);

    // Progresión global sin padrón (p. ej. Tesorería): no hay protagonistas que mostrar.
    const capsSinPadron = computeCapabilities([
      {
        unidadId: 1,
        unidadNombre: 'Jefatura',
        rol: 'Tesorero',
        tipoMiembro: 'EDUCADOR',
        alcance: 'GLOBAL',
        permisos: ['progresion.ver'],
      },
    ]);
    assert.equal(capsSinPadron.canViewProgresionUnidad, false);
  });

  it('progresión y asistencia de un miembro exigen el permiso y el padrón sobre su sección', async () => {
    const { puedeVerDatosDeMiembro } = await vite.ssrLoadModule('/src/lib/permisos.ts');
    const lobato = { asignaciones: [{ activo: true, unidadId: 1 }] };
    const scout = { asignaciones: [{ activo: true, unidadId: 2 }] };
    const educadorScout = [
      { unidadId: 2, alcance: 'UNIDAD', permisos: ['padron.ver', 'progresion.ver'] },
      { unidadId: 9, alcance: 'GLOBAL', permisos: ['progresion.ver'] },
    ];
    assert.equal(puedeVerDatosDeMiembro(educadorScout, ['progresion.ver'], scout), true);
    assert.equal(puedeVerDatosDeMiembro(educadorScout, ['progresion.ver'], lobato), false);

    const tesorero = [{ unidadId: 9, alcance: 'GLOBAL', permisos: ['progresion.ver'] }];
    assert.equal(puedeVerDatosDeMiembro(tesorero, ['progresion.ver'], scout), false);

    const jefe = [{ unidadId: 9, alcance: 'GLOBAL', permisos: ['padron.editar', 'asistencia.ver'] }];
    assert.equal(puedeVerDatosDeMiembro(jefe, ['asistencia.ver'], lobato), true);
  });

  it('aisla capacidades GLOBAL-only en perfiles multi-rol UNIDAD + PROPIO y habilita al combinar GLOBAL', async () => {
    const { computeCapabilities } = await vite.ssrLoadModule('/src/core/capabilities.ts');

    const multiUnidadPropio = computeCapabilities([
      {
        unidadId: 2,
        unidadNombre: 'Manada',
        rol: 'Protagonista',
        tipoMiembro: 'PROTAGONISTA',
        alcance: 'PROPIO',
        permisos: ['legajos.editar', 'eventos.ver'],
      },
      {
        unidadId: 4,
        unidadNombre: 'Caminantes',
        rol: 'Educador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver', 'caja.ver', 'plantillas.editar'],
      },
    ]);

    assert.equal(multiUnidadPropio.scope, 'UNIDAD');
    assert.equal(multiUnidadPropio.canCompleteLegajos, true);
    assert.equal(multiUnidadPropio.canViewMiembros, true);
    // A2: Caja por rama habilita canSeeCajaContabilidad en UNIDAD, pero permisos GLOBAL-only siguen bloqueados
    assert.equal(multiUnidadPropio.canSeeCajaContabilidad, true);
    assert.equal(multiUnidadPropio.canManagePlantillas, false);
    assert.equal(multiUnidadPropio.canEditOrganizacion, false);
    assert.equal(multiUnidadPropio.canEditRoles, false);
    assert.equal(multiUnidadPropio.unidadesAsignadas.length, 2);

    const multiConGlobal = computeCapabilities([
      {
        unidadId: 4,
        unidadNombre: 'Caminantes',
        rol: 'Educador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver'],
      },
      {
        unidadId: 1,
        unidadNombre: 'Jefatura',
        rol: 'Administrador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'GLOBAL',
        permisos: ['caja.ver', 'plantillas.editar', 'organizacion.editar'],
      },
    ]);

    assert.equal(multiConGlobal.scope, 'GLOBAL');
    assert.equal(multiConGlobal.esGlobal, true);
    assert.equal(multiConGlobal.canSeeCajaContabilidad, true);
    assert.equal(multiConGlobal.canManagePlantillas, true);
    assert.equal(multiConGlobal.canEditOrganizacion, true);
    // A5: organizacion.editar no otorga canEditRoles sin roles.editar
    assert.equal(multiConGlobal.canEditRoles, false);
  });

  it('useActiveUnitStore resetea activeUnitId a ALL al cambiar de usuario en authStore', async () => {
    localStorage.clear();
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');
    const { useActiveUnitStore } = await vite.ssrLoadModule('/src/core/capabilities.ts');

    useAuthStore.getState().setSesion({
      accessToken: 'tok-u1',
      usuario: { id: 101, dni: '101', nombre: 'Uno', apellido: 'Test' },
      requiereCambioClave: false,
      asignaciones: [],
    });

    useActiveUnitStore.getState().setActiveUnitId(4);
    assert.equal(useActiveUnitStore.getState().activeUnitId, 4);

    useAuthStore.getState().setSesion({
      accessToken: 'tok-u2',
      usuario: { id: 202, dni: '202', nombre: 'Dos', apellido: 'Test' },
      requiereCambioClave: false,
      asignaciones: [],
    });

    assert.equal(useActiveUnitStore.getState().activeUnitId, 'ALL');
  });

  it('abstrae el alcance en rolPrincipalLabel y oculta selector multi-vista cuando hay 1 sola unidad', async () => {
    const {
      computeCapabilities,
      obtenerUnidadesVisibles,
      obtenerNombreUnidadActiva,
    } = await vite.ssrLoadModule('/src/core/capabilities.ts');

    const capsUnaUnidad = computeCapabilities([
      {
        unidadId: 2,
        unidadNombre: 'Manada',
        rol: 'Educador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver'],
      },
    ]);
    assert.equal(capsUnaUnidad.rolPrincipalLabel, 'Educador');
    assert.equal(capsUnaUnidad.rolPrincipalLabel.includes('Alcance'), false);
    assert.deepEqual(obtenerUnidadesVisibles(capsUnaUnidad), [{ id: 2, nombre: 'Manada' }]);
    assert.equal(obtenerNombreUnidadActiva('ALL', capsUnaUnidad), 'Manada');

    // Con asignación PROPIO en otra unidad + 1 UNIDAD: solo cuenta la unidad de gestión
    const capsMixtoUnaUnidadGestion = computeCapabilities([
      {
        unidadId: 5,
        unidadNombre: 'Rover',
        rol: 'Protagonista',
        tipoMiembro: 'PROTAGONISTA',
        alcance: 'PROPIO',
        permisos: ['legajos.editar'],
      },
      {
        unidadId: 2,
        unidadNombre: 'Manada',
        rol: 'Educador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver'],
      },
    ]);
    assert.deepEqual(obtenerUnidadesVisibles(capsMixtoUnaUnidadGestion), [
      { id: 2, nombre: 'Manada' },
    ]);
    assert.equal(obtenerNombreUnidadActiva('ALL', capsMixtoUnaUnidadGestion), 'Manada');

    // Con 2 unidades de gestión sí habilita selector
    const capsDosUnidades = computeCapabilities([
      {
        unidadId: 2,
        unidadNombre: 'Manada',
        rol: 'Educador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver'],
      },
      {
        unidadId: 3,
        unidadNombre: 'Unidad Scout',
        rol: 'Educador',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver'],
      },
    ]);
    assert.equal(obtenerUnidadesVisibles(capsDosUnidades).length, 2);
    assert.equal(obtenerNombreUnidadActiva('ALL', capsDosUnidades), 'Todas tus unidades');
  });
});

describe('Fase 4: campamentoSync.ts y bloqueo de mutaciones offline en api/client.ts', () => {
  it('sincronizarParaCampamento descarga datos paginados, los guarda en caché y registra timestamp', async () => {
    localStorage.clear();
    const { api } = await vite.ssrLoadModule('/src/api/client.ts');
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');
    const offlineCache = await vite.ssrLoadModule('/src/lib/offlineCache.ts');
    const campamentoSync = await vite.ssrLoadModule('/src/core/offline/campamentoSync.ts');

    offlineCache.limpiarCacheApi();
    await campamentoSync.purgarCampamentoOffline();

    useAuthStore.getState().setSesion({
      accessToken: 'tok-camp',
      usuario: { id: 55, dni: '55', nombre: 'Jefe', apellido: 'Camp' },
      requiereCambioClave: false,
      asignaciones: [],
    });

    const prevAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config: any) => {
      const url = String(config.url || '');
      if (url.startsWith('/miembros?pagina=1')) {
        return {
          data: {
            total: 201,
            items: [{ id: 1, nombre: 'Mateo', apellido: 'Gómez' }],
          },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }
      if (url.startsWith('/miembros?pagina=2')) {
        return {
          data: {
            total: 201,
            items: [{ id: 2, nombre: 'Sofía', apellido: 'Pereyra' }],
          },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }
      if (url.startsWith('/legajos/entregas')) {
        return {
          data: [{ id: 90, usuarioId: 1, estado: 'VALIDADO_FISICO' }],
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }
      if (url.startsWith('/legajos/plantillas')) {
        return {
          data: [{ id: 10, titulo: 'Menores', activa: true }],
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }
      if (url === '/organizacion/unidades') {
        return { data: [{ id: 1, nombre: 'Manada' }], status: 200, statusText: 'OK', headers: {}, config };
      }
      if (url === '/organizacion/ramas') {
        return { data: [{ id: 1, nombre: 'Manada' }], status: 200, statusText: 'OK', headers: {}, config };
      }
      if (url === '/pases/candidatos') {
        return { data: [{ asignacionId: 1 }], status: 200, statusText: 'OK', headers: {}, config };
      }
      return { data: [], status: 200, statusText: 'OK', headers: {}, config };
    };

    try {
      const porcentajes: number[] = [];
      const resumen = await campamentoSync.sincronizarParaCampamento({
        usuarioId: 55,
        onProgreso: (_msg: string, pct: number) => porcentajes.push(pct),
      });

      assert.equal(resumen.totalMiembros, 2);
      assert.equal(resumen.totalEntregas, 1);
      assert.equal(resumen.totalPlantillas, 1);
      assert.ok(resumen.sincronizadoEn > 0);
      assert.equal(porcentajes[porcentajes.length - 1], 100);

      const miembrosCache = offlineCache.obtenerDeCache('/miembros');
      assert.equal(miembrosCache?.data?.items?.length, 2);
      assert.equal(offlineCache.obtenerDeCache('/miembros/2')?.data?.nombre, 'Sofía');
      assert.ok(campamentoSync.obtenerUltimoSyncCampamento(55));
    } finally {
      api.defaults.adapter = prevAdapter;
    }
  });

  it('gestiona borradores locales de legajo, los sincroniza al volver señal y los purga en logout()', async () => {
    localStorage.clear();
    const { api } = await vite.ssrLoadModule('/src/api/client.ts');
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');
    const offlineCache = await vite.ssrLoadModule('/src/lib/offlineCache.ts');
    const campamentoSync = await vite.ssrLoadModule('/src/core/offline/campamentoSync.ts');

    await campamentoSync.purgarCampamentoOffline();
    offlineCache.limpiarCacheApi();

    useAuthStore.getState().setSesion({
      accessToken: 'tok-draft',
      usuario: { id: 77, dni: '77', nombre: 'Ana', apellido: 'Scout' },
      requiereCambioClave: false,
      asignaciones: [],
    });

    const guardado = await campamentoSync.guardarBorradorLegajoLocal({
      ownerUserId: 77,
      usuarioId: 77,
      plantillaId: 5,
      cicloAnio: 2026,
      respuestas: { alergias_detalle: 'Polen', obra_social: 'APROSS' },
    });

    assert.equal(guardado.estadoSync, 'PENDIENTE_SINCRONIZAR');
    const leido = await campamentoSync.obtenerBorradorLegajoLocal({
      ownerUserId: 77,
      usuarioId: 77,
      plantillaId: 5,
      cicloAnio: 2026,
    });
    assert.equal(leido?.respuestas.alergias_detalle, 'Polen');
    assert.equal((await campamentoSync.listarBorradoresLegajoLocales(77)).length, 1);

    // Probar sincronización exitosa contra servidor
    const prevAdapter = api.defaults.adapter;
    const posts: any[] = [];
    api.defaults.adapter = async (config: any) => {
      if (config.method?.toLowerCase() === 'post' && config.url === '/legajos/entregas') {
        posts.push(JSON.parse(config.data));
        return { data: { id: 999 }, status: 201, statusText: 'Created', headers: {}, config };
      }
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
    };

    try {
      const syncRes = await campamentoSync.sincronizarBorradoresLegajoLocales(77);
      assert.deepEqual(syncRes, { sincronizados: 1, fallidos: 0 });
      assert.equal(posts.length, 1);
      assert.equal(posts[0].finalizarParaFirma, false);
      assert.equal(posts[0].respuestas.obra_social, 'APROSS');
      assert.equal((await campamentoSync.listarBorradoresLegajoLocales(77)).length, 0);
    } finally {
      api.defaults.adapter = prevAdapter;
    }

    // Guardar otro borrador + metadata y probar purga completa en logout()
    await campamentoSync.guardarBorradorLegajoLocal({
      ownerUserId: 77,
      usuarioId: 88,
      plantillaId: 5,
      cicloAnio: 2026,
      respuestas: { protagonista_apellidos: 'Ruiz' },
    });
    localStorage.setItem(
      campamentoSync.obtenerClaveSyncCampamento(77),
      JSON.stringify({ sincronizadoEn: Date.now(), totalMiembros: 3, totalEntregas: 1, totalPlantillas: 1 }),
    );
    offlineCache.guardarEnCache('/organizacion/ramas', null, [{ id: 1 }]);

    await useAuthStore.getState().logout();

    assert.equal(campamentoSync.obtenerUltimoSyncCampamento(77), null);
    assert.equal((await campamentoSync.listarBorradoresLegajoLocales(77)).length, 0);
    assert.equal(offlineCache.obtenerTamanoMemoriaCache(), 0);
  });

  it('logout() borra la suscripción push en el servidor pero la conserva en el navegador; al volver a entrar se re-asocia sola', async () => {
    const { api } = await vite.ssrLoadModule('/src/api/client.ts');
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');

    const g = globalThis as any;
    const prevWindow = g.window;
    const navDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    let desuscriptoEnNavegador = false;
    const sub = {
      endpoint: 'https://push.example/abc',
      toJSON: () => ({
        endpoint: 'https://push.example/abc',
        keys: { p256dh: 'p256dh-de-prueba', auth: 'auth-de-prueba' },
      }),
      getKey: () => null,
      unsubscribe: async () => {
        desuscriptoEnNavegador = true;
        return true;
      },
    };
    g.window = { PushManager: class {}, Notification: class {} };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        serviceWorker: {
          getRegistration: async () => ({
            pushManager: { getSubscription: async () => sub },
          }),
        },
      },
    });

    const prevAdapter = api.defaults.adapter;
    const llamadas: Array<{ url: string; data: unknown }> = [];
    api.defaults.adapter = async (config: any) => {
      llamadas.push({ url: config.url, data: config.data ? JSON.parse(config.data) : null });
      return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
    };

    const sesion = (id: number) => ({
      accessToken: 'tok-push',
      usuario: { id, dni: String(id), nombre: 'Leo', apellido: 'Scout' },
      requiereCambioClave: false,
      asignaciones: [],
    });

    try {
      await useAuthStore.getState().logout();
      llamadas.length = 0;

      // Entrar: la suscripción que ya tenía el dispositivo se asocia al usuario.
      useAuthStore.getState().setSesion(sesion(91));
      await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(llamadas.map((l) => l.url), ['/avisos/push/suscribir']);
      assert.deepEqual(llamadas[0].data, sub.toJSON());

      // Refrescar la sesión del mismo usuario no vuelve a enviarla.
      llamadas.length = 0;
      useAuthStore.getState().setSesion({ ...sesion(91), asignaciones: [] });
      await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(llamadas, []);

      // Salir: se borra en el servidor (antes de /auth/logout), no en el navegador.
      await useAuthStore.getState().logout();
      assert.equal(desuscriptoEnNavegador, false);
      assert.deepEqual(
        llamadas.map((l) => l.url),
        ['/avisos/push/desuscribir', '/auth/logout'],
      );
      assert.deepEqual(llamadas[0].data, { endpoint: 'https://push.example/abc' });

      // Entra otra persona en el mismo dispositivo: la suscripción pasa a ser suya.
      llamadas.length = 0;
      useAuthStore.getState().setSesion(sesion(92));
      await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(llamadas.map((l) => l.url), ['/avisos/push/suscribir']);
    } finally {
      api.defaults.adapter = prevAdapter;
      g.window = prevWindow;
      if (navDesc) Object.defineProperty(globalThis, 'navigator', navDesc);
      else delete g.navigator;
    }
  });

  it('logout() cierra la sesión en el servidor antes de limpiar la local (no pisa la cookie de quien entra después)', async () => {
    const { api } = await vite.ssrLoadModule('/src/api/client.ts');
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');

    const prevAdapter = api.defaults.adapter;
    const autenticadoAlLlamar: boolean[] = [];
    let liberarLogout: () => void = () => {};
    api.defaults.adapter = async (config: any) => {
      if (config.url === '/auth/logout') {
        autenticadoAlLlamar.push(useAuthStore.getState().autenticado);
        await new Promise<void>((r) => {
          liberarLogout = r;
        });
      }
      return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
    };

    try {
      useAuthStore.getState().setSesion({
        usuario: { id: 501, dni: '501', nombre: 'Ana', apellido: 'Scout' },
        requiereCambioClave: false,
        asignaciones: [],
      });
      const cierre = useAuthStore.getState().logout();
      // Un segundo toque mientras tanto reutiliza el mismo cierre.
      assert.equal(useAuthStore.getState().logout(), cierre);
      await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(autenticadoAlLlamar, [true]);
      assert.equal(useAuthStore.getState().autenticado, true);

      liberarLogout();
      await cierre;
      assert.equal(useAuthStore.getState().autenticado, false);
    } finally {
      api.defaults.adapter = prevAdapter;
    }
  });

  it('logout() llega al servidor aunque la baja de la suscripción push se cuelgue', async () => {
    const g = globalThis as any;
    const { api } = await vite.ssrLoadModule('/src/api/client.ts');
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');

    const prevAdapter = api.defaults.adapter;
    const navDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const prevWindow = g.window;
    const llamadas: string[] = [];
    const sub = { endpoint: 'https://fcm.googleapis.com/x', toJSON: () => ({}) };
    api.defaults.adapter = (config: any) => {
      llamadas.push(config.url);
      if (config.url === '/avisos/push/desuscribir') {
        return new Promise((_, rechazar) => {
          config.signal?.addEventListener('abort', () => rechazar(new Error('abortado')));
        });
      }
      return Promise.resolve({ data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config });
    };

    try {
      const reg = { pushManager: { getSubscription: async () => sub } };
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { onLine: true, serviceWorker: { ready: Promise.resolve(reg), getRegistration: async () => reg } },
      });
      g.window = { ...(prevWindow ?? {}), PushManager: class {}, Notification: { permission: 'granted' } };
      useAuthStore.setState({
        autenticado: true,
        usuario: { id: 502, dni: '502', nombre: 'Ana', apellido: 'Scout' },
        asignaciones: [],
      });
      await useAuthStore.getState().logout();
      assert.deepEqual(llamadas, ['/avisos/push/desuscribir', '/auth/logout']);
      assert.equal(useAuthStore.getState().autenticado, false);
    } finally {
      api.defaults.adapter = prevAdapter;
      if (navDesc) Object.defineProperty(globalThis, 'navigator', navDesc);
      else delete g.navigator;
      if (prevWindow === undefined) delete g.window;
      else g.window = prevWindow;
    }
  });

  it('cerrarSesionEnTodosLosDispositivos() envía todosLosDispositivos y solo limpia sesión local si el servidor confirma', async () => {
    const g = globalThis as any;
    const { api } = await vite.ssrLoadModule('/src/api/client.ts');
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');

    const prevAdapter = api.defaults.adapter;
    const navDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const prevWindow = g.window;
    const llamadas: Array<{ url: string; data: unknown }> = [];
    let responderError = false;
    const sub = { endpoint: 'https://push.example/todos', toJSON: () => ({}) };

    api.defaults.adapter = async (config: any) => {
      llamadas.push({ url: config.url, data: config.data ? JSON.parse(config.data) : null });
      if (responderError && config.url === '/auth/logout') {
        throw new Error('fallo de red');
      }
      return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
    };

    try {
      const reg = { pushManager: { getSubscription: async () => sub } };
      g.window = { ...(prevWindow ?? {}), PushManager: class {}, Notification: { permission: 'granted' } };

      // Offline: rechaza y conserva sesión local
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { onLine: false, serviceWorker: { getRegistration: async () => reg } },
      });
      useAuthStore.setState({
        autenticado: true,
        usuario: { id: 601, dni: '601', nombre: 'Ana', apellido: 'Scout' },
        asignaciones: [],
      });
      await assert.rejects(
        () => useAuthStore.getState().cerrarSesionEnTodosLosDispositivos(),
        /conexión a internet/i,
      );
      assert.equal(useAuthStore.getState().autenticado, true);
      assert.deepEqual(llamadas, []);

      // Online pero falla el servidor: rechaza y conserva sesión local
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { onLine: true, serviceWorker: { getRegistration: async () => reg } },
      });
      responderError = true;
      await assert.rejects(() => useAuthStore.getState().cerrarSesionEnTodosLosDispositivos());
      assert.equal(useAuthStore.getState().autenticado, true);

      // Online y OK: desuscribe push, envía todosLosDispositivos: true y limpia sesión local
      llamadas.length = 0;
      responderError = false;
      await useAuthStore.getState().cerrarSesionEnTodosLosDispositivos();
      assert.deepEqual(llamadas, [
        { url: '/avisos/push/desuscribir', data: { endpoint: 'https://push.example/todos' } },
        { url: '/auth/logout', data: { todosLosDispositivos: true } },
      ]);
      assert.equal(useAuthStore.getState().autenticado, false);
      assert.deepEqual(useAuthStore.getState().ultimoLogout, { usuarioId: 601 });
    } finally {
      api.defaults.adapter = prevAdapter;
      if (navDesc) Object.defineProperty(globalThis, 'navigator', navDesc);
      else delete g.navigator;
      if (prevWindow === undefined) delete g.window;
      else g.window = prevWindow;
    }
  });

  it('api bloquea mutaciones de servidor cuando !isOnline y muestra aviso claro sin disparar red', async () => {
    const { api } = await vite.ssrLoadModule('/src/api/client.ts');
    const { useOfflineStore } = await vite.ssrLoadModule('/src/store/offlineStore.ts');
    const { useToastStore } = await vite.ssrLoadModule('/src/store/toastStore.ts');

    const prevAdapter = api.defaults.adapter;
    let llamadasRed = 0;
    api.defaults.adapter = async (config: any) => {
      llamadasRed += 1;
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
    };

    try {
      useToastStore.setState({ toast: null });
      useOfflineStore.getState().actualizarEstadoRed(false);

      await assert.rejects(
        () => api.post('/tesoreria/pagos', { monto: 1000 }),
        (err: any) => Boolean(err?.__isOfflineMutationBlocked && err?.__isOfflineFastFail),
      );

      assert.equal(llamadasRed, 0);
      const toast = useToastStore.getState().toast;
      assert.ok(toast);
      assert.equal(toast.tipo, 'advertencia');
      assert.match(toast.texto, /sin conexión/i);

      // /auth/logout no debe quedar bloqueado ni mostrar aviso
      useToastStore.setState({ toast: null });
      await api.post('/auth/logout');
      assert.equal(llamadasRed, 1);
      assert.equal(useToastStore.getState().toast, null);
    } finally {
      api.defaults.adapter = prevAdapter;
      useOfflineStore.setState({
        isOnline: true,
        isUsingCache: false,
        conexionRestablecida: false,
        mostrarBanner: false,
      });
    }
  });

  it('biblioteca offline aísla claves por usuarioId y respeta red online sin servir blob obsoleto', async () => {
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');
    const {
      guardarRecursoEnCacheOffline,
      listarIdsCacheadosOffline,
      obtenerBlobRecursoBiblioteca,
    } = await vite.ssrLoadModule('/src/services/biblioteca.service.ts');
    const { api } = await vite.ssrLoadModule('/src/api/client.ts');

    const storeCaches = new Map<string, Map<string, Response>>();
    const prevCaches = (globalThis as any).caches;
    const prevWindow = (globalThis as any).window;
    const prevAdapter = api.defaults.adapter;

    (globalThis as any).window = prevWindow ?? { location: { origin: 'https://scout.test' } };
    if (!(globalThis as any).window.location) {
      (globalThis as any).window.location = { origin: 'https://scout.test' };
    }
    (globalThis as any).caches = {
      open: async (name: string) => {
        if (!storeCaches.has(name)) storeCaches.set(name, new Map());
        const map = storeCaches.get(name)!;
        return {
          put: async (key: string, res: Response) => {
            map.set(key, res);
          },
          match: async (key: string) => map.get(key),
          delete: async (key: string) => map.delete(key),
          keys: async () => [...map.keys()].map((url) => ({ url })),
        };
      },
      delete: async (name: string) => storeCaches.delete(name),
    };

    let fuenteActual = 'red-v1';
    api.defaults.adapter = async (config: any) => {
      if (config.url === '/biblioteca/42/archivo') {
        return {
          data: new Blob([fuenteActual], { type: 'text/plain' }),
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        };
      }
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
    };

    try {
      useAuthStore.setState({
        autenticado: true,
        usuario: { id: 101, dni: '101', nombre: 'Edu', apellido: 'Uno' },
        asignaciones: [],
      });
      await guardarRecursoEnCacheOffline(42, 'text/plain');
      const idsU1 = await listarIdsCacheadosOffline();
      assert.equal(idsU1.has(42), true);

      // Lo guardado por versiones anteriores (clave sin usuario) se sigue reconociendo.
      const cacheBiblioteca = [...storeCaches.values()][0];
      const origen = (globalThis as any).window.location.origin;
      cacheBiblioteca.set(`${origen}/__biblioteca_offline/77`, new Response('viejo'));
      assert.deepEqual([...(await listarIdsCacheadosOffline())].sort(), [42, 77]);
      assert.equal(cacheBiblioteca.has(`${origen}/__biblioteca_offline/77`), false);

      // Si estando online cambia en servidor, no devuelve el blob viejo de caché
      fuenteActual = 'red-v2';
      const blobNuevo = await obtenerBlobRecursoBiblioteca(42);
      assert.equal(await blobNuevo.text(), 'red-v2');

      // Otro usuario en el mismo dispositivo no hereda la clave cacheada del usuario 101
      useAuthStore.setState({
        autenticado: true,
        usuario: { id: 202, dni: '202', nombre: 'Otro', apellido: 'Dos' },
        asignaciones: [],
      });
      const idsU2 = await listarIdsCacheadosOffline();
      assert.equal(idsU2.has(42), false);
    } finally {
      api.defaults.adapter = prevAdapter;
      (globalThis as any).caches = prevCaches;
      if (!prevWindow) delete (globalThis as any).window;
    }
  });

  it('resuelve listados /miembros y /legajos/entregas desde la caché de 15 días del modo campamento', async () => {
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');
    const { DURACION_SIN_CONEXION_MS, guardarEnCache, limpiarCacheApi, obtenerDeCache } =
      await vite.ssrLoadModule('/src/lib/offlineCache.ts');

    useAuthStore.setState({
      autenticado: true,
      usuario: { id: 303, dni: '303', nombre: 'Jefe', apellido: 'Camp' },
      asignaciones: [],
    });
    limpiarCacheApi();

    guardarEnCache(
      '/miembros',
      null,
      {
        items: [
          { id: 1, activo: true, asignaciones: [{ activo: true, unidadId: 10 }] },
          { id: 2, activo: false, asignaciones: [{ activo: true, unidadId: 10 }] },
          { id: 3, activo: true, asignaciones: [{ activo: true, unidadId: 20 }] },
        ],
        total: 3,
      },
      { duracionMs: DURACION_SIN_CONEXION_MS },
    );
    guardarEnCache(
      '/legajos/entregas',
      null,
      [
        { id: 100, usuarioId: 1, cicloAnio: 2026 },
        { id: 101, usuarioId: 3, cicloAnio: 2025 },
      ],
      { duracionMs: DURACION_SIN_CONEXION_MS },
    );

    const resMiembros = obtenerDeCache('/miembros', {
      pagina: 1,
      porPagina: 200,
      incluirInactivos: false,
    });
    assert.deepEqual(
      resMiembros?.data?.items.map((m: any) => m.id),
      [1, 3],
    );

    const resUnidad = obtenerDeCache('/miembros?pagina=1&porPagina=200&incluirInactivos=false&unidadId=10');
    assert.deepEqual(
      resUnidad?.data?.items.map((m: any) => m.id),
      [1],
    );

    const resEntregas = obtenerDeCache('/legajos/entregas', { cicloAnio: 2026 });
    assert.deepEqual(
      resEntregas?.data?.map((e: any) => e.id),
      [100],
    );

    // Fallbacks para campamentos, calendario, avisos y biblioteca
    guardarEnCache(
      '/campamentos',
      null,
      [
        { id: 1, cicloAnio: 2026, unidadId: 10 },
        { id: 2, cicloAnio: 2025, unidadId: 20 },
      ],
      { duracionMs: DURACION_SIN_CONEXION_MS },
    );
    assert.deepEqual(
      obtenerDeCache('/campamentos', { cicloAnio: 2026, incluirPosteriores: true, unidadId: 10 })?.data?.map((c: any) => c.id),
      [1],
    );

    guardarEnCache(
      '/calendario',
      null,
      {
        items: [
          { id: 10, fechaInicio: '2026-12-10T10:00:00Z', fechaFin: '2026-12-10T12:00:00Z', unidadId: 10 },
          { id: 11, fechaInicio: '2026-11-01T10:00:00Z', fechaFin: '2026-11-01T12:00:00Z', unidadId: 10 },
        ],
      },
      { duracionMs: DURACION_SIN_CONEXION_MS },
    );
    assert.deepEqual(
      obtenerDeCache('/calendario', { desde: '2026-12-01', hasta: '2026-12-31' })?.data?.items?.map((i: any) => i.id),
      [10],
    );

    guardarEnCache(
      '/avisos/bandeja',
      null,
      {
        items: [
          { id: 1, leido: false },
          { id: 2, leido: true },
          { id: 3, leido: false },
        ],
        total: 3,
      },
      { duracionMs: DURACION_SIN_CONEXION_MS },
    );
    assert.deepEqual(
      obtenerDeCache('/avisos/bandeja', { soloNoLeidos: true, porPagina: 1 })?.data?.items?.map((a: any) => a.id),
      [1],
    );

    guardarEnCache(
      '/biblioteca',
      null,
      [
        { id: 50, titulo: 'Global', unidadId: null, categoria: 'REGLAMENTO' },
        { id: 51, titulo: 'Manada', unidadId: 10, categoria: 'PEDAGOGICO' },
        { id: 52, titulo: 'Scout', unidadId: 20, categoria: 'PEDAGOGICO' },
      ],
      { duracionMs: DURACION_SIN_CONEXION_MS },
    );
    assert.deepEqual(
      obtenerDeCache('/biblioteca', { unidadId: 10 })?.data?.map((r: any) => r.id),
      [50, 51],
    );
  });
});
