# Git Tree

Panel de espacio de trabajo y pestaña del Explorer de solo lectura para Git en Paseo. Muestra la rama actual o el HEAD separado del repositorio del workspace, el estado del árbol de trabajo, las ramas locales con sus upstream y un grafo de commits por carriles.

## Cómo funciona

El plugin consulta al daemon de Paseo, que ejecuta comandos locales de `git` sobre el directorio del workspace activo. El daemon devuelve la rama, el estado, los commits y los resultados de búsqueda por el canal RPC de plugins de Paseo; el cliente los renderiza con primitivas de React Native y tokens de tema de Paseo. Agrega una entrada en el Command Center para abrir el panel en el workspace.

## Configuración

Requiere Paseo 0.21.5 o posterior y `git` en el `PATH` del host del daemon. No necesita cuenta, token, configuración del plugin, variables de entorno personalizadas ni servicios externos. Se adapta a clientes de Paseo de escritorio, web y móviles, incluidos LTR y RTL.

## Capacidades

- Rama actual o HEAD separado, cantidad de commits, cantidad de ramas y estado del árbol de trabajo.
- Grafo de commits por carriles con colores: commits, merges, ramas, referencias remotas y tags.
- Ramas locales con upstream y metadatos de commit; búsqueda en vivo en el selector de ramas.
- Historial: todas las ramas o una rama local; más recientes primero, más antiguos primero, por día o por autor; grupos por día o autor plegables.
- Filtros rápidos: míos, últimos 7 días, rama actual, sin merges, first-parent, vista opcional de solo coincidencias y navegación entre coincidencias.
- Historial paginado y búsqueda completa del lado del daemon, incluso sobre commits no cargados: texto libre (hash, mensaje, referencias) más `author:`, `path:`, `branch:`, `is:merge`, `is:no-merge`, `after:`, `before:`, `-term`; sugerencias de operadores con descripciones; chips de filtros activos en una fila desplazable; ranking; resaltado; resultados paginados.
- Commit seleccionado: asunto, cuerpo, hash corto y completo, autor, fecha, padres, referencias y etiquetas de merge o rama.
- Vista de rescate de solo lectura: línea de tiempo de reflog para HEAD y ramas locales; escaneo a demanda de commits huérfanos; hashes y comandos `git branch rescue-…` copiables.
- Idiomas: inglés, árabe, español, francés, japonés, coreano, portugués brasileño, ruso, chino simplificado o el idioma de la app Paseo.

## Acceso a datos y limitaciones

Lee metadatos locales de Git, el estado del árbol de trabajo y los reflogs del directorio del workspace seleccionado; escaneo de commits huérfanos de solo lectura a demanda. Los resultados solo se envían al cliente de Paseo conectado que los solicitó. No guarda datos, no usa telemetría, APIs externas ni modifica archivos del repositorio.

Es de solo lectura: no hace checkout, commit, fetch, push, staging ni visor de diff. Las acciones de rescate copian hashes y comandos; nunca los ejecutan. El filtrado del historial usa solo ramas locales. Los cambios del árbol de trabajo muestran códigos de estado y rutas, no contenidos de archivos. Los escaneos de huérfanos cubren solo commits y pueden tardar demasiado en repositorios muy grandes.
