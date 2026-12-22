import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  CategoriaRecursoBiblioteca,
  DestinatarioAvisoTipo,
  TipoRecursoBiblioteca,
} from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../common/types/auth.types.js';
import { CrearRecursoBibliotecaSchema, esUrlHttpsSegura } from './biblioteca.dto.js';
import { BibliotecaService } from './biblioteca.service.js';

const protagonistaLobatos: AuthUser = {
  sub: 50,
  dni: '45111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Rama Lobatos',
      rol: 'Protagonista',
      tipoMiembro: 'PROTAGONISTA',
      alcance: 'PROPIO',
      permisos: ['biblioteca.ver'],
    },
  ],
};

const educadorLobatos: AuthUser = {
  sub: 20,
  dni: '30111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Rama Lobatos',
      rol: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      alcance: 'UNIDAD',
      permisos: ['biblioteca.ver', 'biblioteca.editar'],
    },
  ],
};

const jefeGlobal: AuthUser = {
  sub: 1,
  dni: '20111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 10,
      unidadNombre: 'Jefatura',
      rol: 'Jefe de Grupo',
      tipoMiembro: 'EDUCADOR',
      alcance: 'GLOBAL',
      permisos: ['biblioteca.ver', 'biblioteca.editar'],
    },
  ],
};

describe('BibliotecaService', () => {
  const crearDeps = () => {
    const prisma: any = {
      recursoBiblioteca: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      unidadOrganizativa: {
        findUnique: vi.fn(),
      },
    };
    const storage: any = {
      guardarBase64: vi.fn().mockResolvedValue({
        id: 88,
        nombreOriginal: 'lista_equipo.pdf',
        mimeType: 'application/pdf',
        tamanoBytes: 1024,
      }),
      obtener: vi.fn().mockResolvedValue({
        id: 88,
        nombreOriginal: 'lista_equipo.pdf',
        mimeType: 'application/pdf',
        tamanoBytes: 1024,
        contenido: Buffer.from('%PDF-1.4'),
      }),
      eliminar: vi.fn(),
    };
    return { prisma, storage };
  };

  it('valida estrictamente URLs https y rechaza javascript:/http:/data:', () => {
    expect(esUrlHttpsSegura('https://scouts.org.ar/manual.pdf')).toBe(true);
    expect(esUrlHttpsSegura('javascript:alert(1)')).toBe(false);
    expect(esUrlHttpsSegura('http://inseguro.com/archivo.pdf')).toBe(false);
    expect(esUrlHttpsSegura('data:text/html,hola')).toBe(false);

    expect(() =>
      CrearRecursoBibliotecaSchema.parse({
        titulo: 'Malicioso',
        categoria: CategoriaRecursoBiblioteca.OTRO,
        tipo: TipoRecursoBiblioteca.ENLACE,
        urlExterna: 'javascript:alert(1)',
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        destacadoOffline: false,
      }),
    ).toThrow();
  });

  it('oculta recursos exclusivos de educadores o de otras unidades al protagonista (listado y descarga)', async () => {
    const { prisma, storage } = crearDeps();
    const service = new BibliotecaService(prisma, storage);

    // No puede filtrar por otra unidad
    await expect(
      service.listar(protagonistaLobatos, { tipo: 'PROPIO', usuarioId: 50 }, { unidadId: 2 }),
    ).rejects.toThrow(ForbiddenException);

    // En listado solo se incluyen TODOS y PROTAGONISTAS
    await service.listar(protagonistaLobatos, { tipo: 'PROPIO', usuarioId: 50 }, {});
    const whereUsado = prisma.recursoBiblioteca.findMany.mock.calls[0][0].where;
    expect(JSON.stringify(whereUsado)).toContain('PROTAGONISTAS');
    expect(JSON.stringify(whereUsado)).not.toContain('EDUCADORES');

    // Al intentar descargar por ID un recurso solo para EDUCADORES -> 403
    prisma.recursoBiblioteca.findUnique.mockResolvedValueOnce({
      id: 9,
      activo: true,
      tipo: TipoRecursoBiblioteca.ARCHIVO,
      archivoId: 88,
      unidadId: null,
      destinatarioTipo: DestinatarioAvisoTipo.EDUCADORES,
    });
    await expect(
      service.obtenerArchivo(protagonistaLobatos, { tipo: 'PROPIO', usuarioId: 50 }, 9),
    ).rejects.toThrow(ForbiddenException);

    // Al intentar descargar por ID un recurso de otra unidad -> 403
    prisma.recursoBiblioteca.findUnique.mockResolvedValueOnce({
      id: 10,
      activo: true,
      tipo: TipoRecursoBiblioteca.ARCHIVO,
      archivoId: 88,
      unidadId: 2,
      destinatarioTipo: DestinatarioAvisoTipo.TODOS,
    });
    await expect(
      service.obtenerArchivo(protagonistaLobatos, { tipo: 'PROPIO', usuarioId: 50 }, 10),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permite a educador crear recurso en su unidad y bloquea editar/eliminar recursos globales', async () => {
    const { prisma, storage } = crearDeps();
    prisma.unidadOrganizativa.findUnique.mockResolvedValue({ id: 1, activa: true });
    prisma.recursoBiblioteca.create.mockImplementation(async ({ data }: any) => ({
      id: 30,
      ...data,
      archivo: { id: 88, nombreOriginal: 'lista_equipo.pdf', mimeType: 'application/pdf', tamanoBytes: 1024 },
      unidad: { id: 1, nombre: 'Rama Lobatos' },
      creadoPor: { id: 20, nombre: 'Ana', apellido: 'López' },
    }));
    const service = new BibliotecaService(prisma, storage);

    const creado = await service.crear(
      educadorLobatos,
      { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 20 },
      {
        titulo: 'Lista de equipo campamento',
        categoria: CategoriaRecursoBiblioteca.EQUIPO_CAMPAMENTO,
        tipo: TipoRecursoBiblioteca.ARCHIVO,
        archivo: {
          nombreOriginal: 'lista_equipo.pdf',
          mimeType: 'application/pdf',
          contenidoBase64: Buffer.from('%PDF-1.4').toString('base64'),
        },
        destinatarioTipo: DestinatarioAvisoTipo.PROTAGONISTAS,
        destacadoOffline: true,
      },
    );
    expect(creado.unidadId).toBe(1);
    expect(creado.archivoId).toBe(88);

    // Intentar editar recurso global con alcance UNIDAD -> 403
    prisma.recursoBiblioteca.findUnique.mockResolvedValueOnce({
      id: 31,
      activo: true,
      tipo: TipoRecursoBiblioteca.ENLACE,
      unidadId: null,
      archivoId: null,
    });
    await expect(
      service.editar(
        educadorLobatos,
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 20 },
        31,
        { titulo: 'Cambio' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('eliminar borra el registro y limpia el ArchivoAdjunto huérfano', async () => {
    const { prisma, storage } = crearDeps();
    prisma.recursoBiblioteca.findUnique.mockResolvedValueOnce({
      id: 40,
      activo: true,
      unidadId: null,
      archivoId: 88,
    });
    prisma.recursoBiblioteca.delete.mockResolvedValueOnce({ id: 40 });
    const service = new BibliotecaService(prisma, storage);

    const res = await service.eliminar({ tipo: 'GLOBAL' }, 40);
    expect(res).toEqual({ id: 40, eliminado: true });
    expect(storage.eliminar).toHaveBeenCalledWith(88);

    prisma.recursoBiblioteca.findUnique.mockResolvedValueOnce(null);
    await expect(service.eliminar({ tipo: 'GLOBAL' }, 999)).rejects.toThrow(NotFoundException);
  });

  it('jefe global puede listar y marcar puedeEditar = true sobre todos los recursos', async () => {
    const { prisma, storage } = crearDeps();
    prisma.recursoBiblioteca.findMany.mockResolvedValueOnce([
      {
        id: 1,
        titulo: 'Reglamento Interno',
        descripcion: 'Normas del grupo',
        unidadId: null,
        archivo: null,
      },
    ]);
    const service = new BibliotecaService(prisma, storage);

    const res = await service.listar(jefeGlobal, { tipo: 'GLOBAL' }, { q: 'reglamento' });
    expect(res).toHaveLength(1);
    expect(res[0].puedeEditar).toBe(true);
  });

  it('crear acepta archivoId pre-subido propio sin usar y rechaza IDOR (archivo ajeno o ya usado)', async () => {
    const { prisma, storage } = crearDeps();
    prisma.archivoAdjunto = {
      findUnique: vi
        .fn()
        .mockResolvedValueOnce({
          id: 99,
          subidoPorId: jefeGlobal.sub,
          _count: { comprobantes: 0, recursosBiblioteca: 0 },
          fotoDeUsuario: null,
          comprobanteDeGasto: null,
        })
        .mockResolvedValueOnce({
          id: 100,
          subidoPorId: educadorLobatos.sub,
          _count: { comprobantes: 0, recursosBiblioteca: 0 },
          fotoDeUsuario: null,
          comprobanteDeGasto: null,
        })
        .mockResolvedValueOnce({
          id: 101,
          subidoPorId: jefeGlobal.sub,
          _count: { comprobantes: 1, recursosBiblioteca: 0 },
          fotoDeUsuario: null,
          comprobanteDeGasto: null,
        }),
    };
    prisma.recursoBiblioteca.create.mockResolvedValueOnce({
      id: 50,
      titulo: 'Cancionero',
      archivoId: 99,
    });

    const service = new BibliotecaService(prisma, storage);
    const ok = await service.crear(jefeGlobal, { tipo: 'GLOBAL' }, {
      titulo: 'Cancionero',
      categoria: CategoriaRecursoBiblioteca.CANCIONERO,
      tipo: TipoRecursoBiblioteca.ARCHIVO,
      archivoId: 99,
      destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      destacadoOffline: true,
    });
    expect(ok.archivoId).toBe(99);
    expect(storage.guardarBase64).not.toHaveBeenCalled();

    await expect(
      service.crear(jefeGlobal, { tipo: 'GLOBAL' }, {
        titulo: 'Ajeno',
        categoria: CategoriaRecursoBiblioteca.OTRO,
        tipo: TipoRecursoBiblioteca.ARCHIVO,
        archivoId: 100,
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        destacadoOffline: false,
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.crear(jefeGlobal, { tipo: 'GLOBAL' }, {
        titulo: 'Ya usado',
        categoria: CategoriaRecursoBiblioteca.OTRO,
        tipo: TipoRecursoBiblioteca.ARCHIVO,
        archivoId: 101,
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        destacadoOffline: false,
      }),
    ).rejects.toThrow();
  });
});
