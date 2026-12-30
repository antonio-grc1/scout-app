# Kit de Capacitación y Adopción — Grupo Scout Juan XXIII N° 196

Todo el material para lanzar y acompañar el uso del **Sistema de Gestión Scout** en los 4 perfiles del grupo: **Familias**, **Protagonistas**, **Educadores** y **Cooperadora / Tesorería**.

> Además de estos archivos, la app incluye un **Centro de ayuda integrado** en `/ayuda` (accesible desde el menú lateral `Ayuda`, el ícono `?` en la barra superior y el buscador `Ctrl+K`) que muestra automáticamente las guías según los permisos de cada cuenta.

---

## Contenido del kit

| Archivo | Formato | Para quién | Cuándo usarlo |
|---|---|---|---|
| [`reel-promo-juanxxiii.mp4`](./reel-promo-juanxxiii.mp4) | Video vertical 9:16 (1080×1920, 36 s) | Redes sociales y WhatsApp | Instagram Reels, Estados de WhatsApp, TikTok y lanzamiento a familias |
| [`reel-promo-app.html`](./reel-promo-app.html) | Animación HTML interactiva | Edición/vista previa | Reproducir en vivo, saltar entre escenas o cambiar el texto CTA final |
| [`presentacion-lanzamiento.html`](./presentacion-lanzamiento.html) | Presentación HTML interactiva | Educadores, Cooperadora y Familias | Reunión de lanzamiento en vivo (proyector o pantalla compartida) |
| [`placas-whatsapp-familias.html`](./placas-whatsapp-familias.html) | Estudio de 6 placas 4:5 + afiche A4 | Familias y Protagonistas | Envío por grupos de WhatsApp, Instagram y cartelera de la sede |
| [`guiones-microvideos.md`](./guiones-microvideos.md) | 6 guiones (45–90 s) + mensajes listos | Todos los perfiles | Para grabar videos cortos desde el celular o la compu |
| [`guias-por-rol.md`](./guias-por-rol.md) | Manual por tarea + Preguntas frecuentes | Consulta y traspaso | Para imprimir, compartir en PDF o subir a la `Biblioteca` |

---

## Qué conviene usar con cada audiencia

| Perfil | Formato principal | Apoyo secundario | Por qué funciona |
|---|---|---|---|
| **Familias** | Placas de WhatsApp + micro-video de 60–75 s | Afiche A4 en sede + `/ayuda` | Uso esporádico, casi 100% celular |
| **Protagonistas** | Micro-video de 50 s + Placa 6 | 5 min en reunión de sábado | Tono directo, foco en progresión y calendario |
| **Educadores** | Presentación de 15–20 min + demo en vivo | `/ayuda` integrado + 2 micro-videos | Uso frecuente y muchos módulos |
| **Cooperadora** | Demo guiada de 15 min (filtro `Cooperadora`) | Checklist en `guias-por-rol.md` | Equipo chico, clave para el traspaso anual |

---

## Video promocional vertical (`reel-promo-juanxxiii.mp4`)

- **Especificaciones:** `1080×1920` (9:16), 36 segundos, 30 fps, H.264 (`yuv420p`, `+faststart`), audio estéreo AAC, ~10 MB (compatible con **WhatsApp**, **Instagram Reels** y **TikTok**).
- **Contenido:** 7 escenas dinámicas usando **capturas reales de la interfaz** (guardadas en [`assets/screens/`](./assets/screens/)): hook inicial, Familias (`Mis cuotas` + `Mi familia`), Salidas y Salud (`Campamentos` + legajo QR), Protagonistas (`Mi progresión` en modo oscuro), Educadores (`Asistencia` offline + `Inicio`), Cooperadora (`Tesorería` / `Comprobantes`) y cierre CTA.
- **Versión interactiva:** abriendo [`reel-promo-app.html`](./reel-promo-app.html) en el navegador podés pausar, saltar entre escenas o personalizar el texto del botón final.

---

## Cómo usar la presentación interactiva (`presentacion-lanzamiento.html`)

1. Abrí [`presentacion-lanzamiento.html`](./presentacion-lanzamiento.html) haciendo doble clic en cualquier navegador moderno (no necesita internet ni servidor).
2. Arriba podés elegir la **audiencia** para filtrar automáticamente las diapositivas:
   - **Completa (14)**: vista integral del sistema.
   - **Educadores (10)**: foco en el sábado, semana, legajos, pases y Modo Campamento.
   - **Cooperadora (8)**: foco en comprobantes, cobranzas, caja, eventos e inventario.
   - **Familias 5 min (6)**: charla breve para reunión de padres.
3. **Atajos de teclado**:
   - `→` / `←` / `Espacio`: avanzar o retroceder diapositiva.
   - `Home` / `End`: ir al inicio o al final.
   - `N`: mostrar u ocultar las **Notas del orador** (qué decir y qué mostrar en vivo).
   - `F`: activar o salir de **pantalla completa**.
4. Para guardar un **PDF**, usá `Ctrl+P` (Imprimir) → Destino **Guardar como PDF** (está preparada en formato horizontal, 1 diapositiva por página).

> **Tip:** si movés el archivo HTML fuera de esta carpeta sin llevar la carpeta `frontend/public/brand/`, el logo usa automáticamente un emblema SVG de respaldo.

---

## Cómo preparar las placas de WhatsApp y el afiche (`placas-whatsapp-familias.html`)

1. Abrí [`placas-whatsapp-familias.html`](./placas-whatsapp-familias.html) en el navegador.
2. En la barra superior:
   - Pegá el **Link real de la app** (por ejemplo `https://app.juanxxiii.org.ar`): se actualiza al instante en todas las placas y en el afiche A4.
   - Opcional: tocá **Subir imagen de QR** para cargar el PNG del código QR de ese link. Se incrusta en la **Placa 1** y en el **Afiche A4**.
3. Para sacar capturas limpias para WhatsApp/Instagram:
   - Activá **Modo captura 1x1** (muestra una placa por vez centrada sobre fondo neutro).
   - Sacá captura o usá tu herramienta de recortes (`Win + Shift + S`), y avanzá con `←` / `→`.
4. Para imprimir el **Afiche A4** de la cartelera de la sede, tocá **Imprimir / Guardar PDF**.

---

## Hoja de ruta sugerida de lanzamiento (2 semanas)

### Semana 1 — Equipo interno (Educadores y Cooperadora)
- **Día 1**: Reunión de Educadores (20 min) con `presentacion-lanzamiento.html` (modo **Educadores**) + demo en vivo de `Asistencia`, `Escáner QR` y `Modo Campamento`.
- **Día 2**: Reunión chica con Cooperadora/Tesorería (15 min) con modo **Cooperadora** + repaso de aprobación de `Comprobantes` y `Eventos`.
- **Día 3–5**: Cada educador prueba `Asistencia` y `Programa` el primer sábado; se corrigen mails/teléfonos faltantes y se verifica que `guias-por-rol.md` esté cargado en la `Biblioteca`.

### Semana 2 — Familias y Protagonistas
- **Día 6**: Pegar el **Afiche A4** en el ingreso de la sede con el QR y link real.
- **Día 7**: Enviar por WhatsApp las **Placas 1 a 3** + el **Video 1** (primer ingreso, cambio de clave e instalación).
- **Día 9**: Enviar las **Placas 4 y 5** + el **Video 2** (cuotas, `Informar transferencia`, `Mi Legajo` y campamentos).
- **Día 12 (sábado)**: Mostrar el **Video 3** (50 s) y la **Placa 6** a los protagonistas durante la reunión para que instalen la app y entren a `Mi progresión`.
- **Continuo**: Ante dudas nuevas, remitir primero al botón `?` (`Centro de ayuda`) dentro de la propia app.
