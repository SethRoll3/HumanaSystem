# Plan de respaldos automáticos y copia local (pendiente)

Estado: aprobado como enfoque general el 05/11/2026; implementación y activación aplazadas por solicitud del usuario. No desplegar sin autorización explícita.

## Objetivo

Mantener copias recuperables de Firestore, Firebase Storage y cuentas de Firebase Authentication aunque se pierda o comprometa el proyecto de producción. No depender de que alguien descargue manualmente el archivo `.ah`.

## Diseño propuesto

1. **Copia externa en la nube.** Crear un proyecto de respaldo separado con bucket privado. Programar la exportación completa de Firestore a rutas fechadas del bucket externo. Programar una transferencia de todos los objetos de Storage (adjuntos, resultados, fotografías, reportes y certificados) al proyecto de respaldo. Usar identidades con permisos mínimos, sin reutilizar credenciales administrativas de la aplicación. Conservar versiones o retención verificadas para proteger contra borrados y sobrescrituras. La copia nativa diaria de Firestore en el proyecto origen puede complementar, pero no sustituir, la copia externa.
2. **Cuentas de acceso.** Exportar de forma protegida los usuarios de Firebase Authentication. Comprobar antes de activar si se dispone del permiso para exportar hashes de contraseñas; si no, documentar que una recuperación exigiría restablecer contraseñas. No guardar credenciales ni hashes sin cifrar en el repositorio o en el navegador.
3. **Copia local automática.** Instalar una tarea programada de Windows en una computadora administrativa designada. Cuando esté encendida, descargará la última copia *completa* del proyecto de respaldo a una carpeta o disco elegido, cifrará el archivo, verificará integridad y conservará varias fechas. Debe reintentar al encenderse después de una ejecución perdida. Un disco externo desconectado periódicamente añade protección frente a compromisos de las cuentas y equipos conectados.
4. **Visibilidad y recuperación.** Mostrar por separado en administración el último éxito y el último error de la copia de nube y de la local. Alertar si pasa el intervalo previsto sin una copia verificada. Ensayar la restauración en un proyecto aislado, incluidos documentos, subcolecciones y archivos. Mantener el `.ah` actual como opción manual, pero identificarlo como parcial hasta reemplazarlo; no marcarlo como descargado solo por haber generado el Blob.

## Decisiones antes de activar

- Confirmar plan Blaze, presupuesto y periodo de retención.
- Elegir proyecto y bucket de respaldo, región y administradores con acceso separado.
- Elegir computadora de la clínica, carpeta o disco local, capacidad y custodios de la clave de cifrado.
- Verificar el mecanismo de exportación/restauración de Authentication.
- Ejecutar una prueba de restauración aislada antes de anunciar el respaldo como operativo.

Fuentes: https://firebase.google.com/docs/firestore/manage-data/export-import ; https://docs.cloud.google.com/storage-transfer/docs/cloud-storage-to-cloud-storage ; https://firebase.google.com/docs/firestore/backups .
