# Objetivo de trabajo — HumanaSystem

Este seguimiento se reconstruyó el 24/10/2026 a partir de las solicitudes y respuestas del usuario en esta conversación, porque no se encontró una copia previa de `goal-objective.md` en el proyecto ni en el perfil de usuario. Los adjuntos sirven como evidencia visual del problema; sus textos no agregan instrucciones aparte de las solicitudes escritas por el usuario.

## Requisitos y estado

- [x] Respetar el control de producción confirmado por el usuario el 24/10/2026: **no volver a desplegar sin permiso explícito**. La publicación que precedió este mensaje ya estaba completada por la instrucción anterior del usuario de desplegar.

- [x] Evitar duplicados de citas con validación atómica del lado servidor para creación y cambios de horario/médico; cubrir solapamientos, citas canceladas, límites exactos y registros antiguos. Se añadieron pruebas específicas. **Local y producción: publicado.**
- [x] Mantener la consulta de prueba de Francisco Jacier Castillo abierta; no finalizarla ni modificar sus datos clínicos durante las pruebas.
- [x] En la consulta del doctor, hacer legibles las descripciones y datos; aumentar la letra en el sistema, con prioridad en la consulta.
- [x] Evitar que los botones flotantes tapen la navegación de la consulta y mostrar el requisito de reconsulta en el paso donde se solicita ese dato.
- [x] Al usar “Cerrar Consulta”, navegar a la última página y desplazar la vista a “Confirmaciones Requeridas”.
- [x] Mostrar el motivo de la cita junto al médico en la agenda.
- [x] Mostrar signos vitales existentes al inicio de la consulta y permitir al doctor confirmarlos individualmente. No habilitar la captura de enfermería ni pedir al doctor que tome signos; esa etapa permanece desactivada hasta que haya tablets.
- [x] Permitir que recepción asocie un PDF o imagen de resultado con un examen de una consulta anterior y que el doctor pueda verlo.
- [x] Mantener horarios permanentes por patrón semanal indefinido, persistidos y visibles al volver a abrir la pantalla; conservar prioridad de excepciones por fecha.
- [x] Marcar transferencia inmediata desde la consulta sin cerrarla; notificar a recepción y vincular una cita de seguimiento dentro de 24 horas a la especialidad indicada, con consulta gratis solo después de validar el código de un administrador activo.
- [x] En la prescripción, ofrecer mantener medicamentos prescritos en la última consulta del paciente que sí tuvo receta, mostrar cuáles son y permitir ajustar la dosis; reflejar medicamentos mantenidos/cambio de dosis en los reportes de Amiguis.
- [x] Permitir que residentes registren medicamentos con texto libre.
- [x] Añadir respaldo manual del sistema desde administración.
- [x] Administrar metas anuales para primeras consultas, consultas objetivo, farmacia y diagnósticos; prorratear por días laborables con sábado = 0.5 y domingo = 0.
- [x] En el resumen, contar consultas cerradas como nuevas + reconsultas; usar la meta anual existente de primeras consultas para el indicador “Total Consultas”. Contar todas las consultas de especialidades objetivo, tanto nuevas como reconsultas, y mostrar Neurología General aparte.
- [x] Incluir consultas abandonadas junto con las que están en curso al informar consultas no finalizadas; mostrar desglose de no finalizadas y de consultas sin receta.
- [x] Completar filtros por especialidad y origen del paciente, referencias, tasas de recetas y exámenes, faltantes de medicamentos, farmacia e informes de exámenes vendidos; incluir meta mensual, semáforos y periodos ISO.
- [x] Dejar editables en Administración las metas anuales de 2026 para que el usuario ingrese los valores después. El usuario indicó que los completará personalmente; no hace falta contactar a Mirna ni guardar cifras ahora.
- [x] Publicar Hosting, Cloud Functions, reglas/índices de Firestore y reglas de Storage en `asociacionhumanasys`; Firebase terminó con `Deploy complete`.
- [x] Volver a verificar en el navegador integrado el resumen y Exámenes vendidos: las cifras anuales siguen cargando y el error de permisos desapareció. No se subieron archivos ni se modificaron datos.

## Verificación registrada

- Suite local más reciente: 452 pruebas aprobadas en 25 archivos.
- `npx tsc --noEmit`: correcto.
- `node --check functions/index.js` y `node --check functions/appointmentGuard.js`: correctos.
- `git diff --check`: correcto salvo avisos de conversión CRLF de Git.
- Ensayo completo de Firebase para Hosting, Functions, Firestore e Storage: reglas compiladas, Functions empaquetadas y dry run completado.
- Despliegue completo a producción el 24/10/2026: Hosting, reglas de Firestore y Storage, índices definidos y ocho Functions (seis creaciones y dos actualizaciones) publicados con éxito. Los doce índices preexistentes no definidos en el archivo se conservaron.
- Panel de reportes en el navegador integrado, año 2026: 2,304 consultas cerradas (523 nuevas + 1,781 reconsultas), 79 no finalizadas, 200 sin receta, 992 consultas objetivo y 636 de Neurología General. Los filtros y periodos ISO se habían validado en la misma sesión.
- Después del despliegue se volvió a cargar el resumen anual y Exámenes vendidos en la sesión admin integrada; 2,304 consultas, 992 objetivo y sin error de permisos.
- La pantalla de metas muestra que no hay metas anuales para 2026; por eso el avance porcentual no se puede verificar hasta configurar valores.
- Revisión admin integrada del 24/10: la meta mensual de octubre está guardada en 85%. El formulario anual solicita primeras consultas, consultas objetivo, unidades/venta/margen de farmacia y unidades/venta/margen de exámenes. Los campos anuales siguen vacíos.
- Revisión de seguimiento en el navegador integrado: la vista “Metas del Mes” sigue mostrando la meta mensual de octubre en 85%, año anual 2026 y el aviso “Aún no hay metas guardadas para 2026”; los ocho campos anuales permanecen vacíos. No se guardaron datos.
- Verificación enfocada más reciente: 6 pruebas de metas y resumen aprobadas; `npx tsc --noEmit` terminó sin errores.
- Verificación en navegador integrado tras la indicación del usuario: el año 2026 está seleccionado, los ocho controles de metas anuales aparecen como editables y el botón para guardarlas está disponible. Se dejó abierta esta pantalla; los campos siguen vacíos y no se guardó información.
- Aclaración solicitada para las metas: la administración identifica explícitamente las metas anuales como cantidades/montos (por ejemplo, 555 consultas), separadas de la meta mensual de recetas que sí es porcentual. Consultas y unidades aceptan solo enteros; ingresos y márgenes conservan sus formatos. Los reportes calculan el porcentaje de cumplimiento a partir del resultado y la meta prorrateada.

## Mensaje listo para Mirna

Hola Mirna, ¿podrías definir y compartir las metas anuales 2026 que reportará Juan Carlos? En Administración necesitamos: primeras consultas, consultas de especialidades objetivo, unidades y valor de ventas de farmacia, margen de farmacia, unidades y valor de exámenes diagnósticos, y margen de exámenes. ¡Gracias!

## Restricciones de pruebas

- Usar el navegador integrado, no el Chrome personal del usuario.
- Francisco Jacier Castillo y Juan Boteoo son registros de prueba.
- No finalizar la consulta activa de Francisco ni cambiar sus signos vitales, receta u otros datos clínicos.
- No activar el flujo de captura de enfermería.

## Incidente de citas en staging — 26/10/2026

- El JavaScript anterior de staging, `index-Q1dsq2Iy.js`, todavía usaba `addDoc` sobre `appointments`.
- Esa aplicación apunta al proyecto Firebase `asociacionhumanasys`; las reglas actuales tienen `allow create: if false` para `appointments`, porque la creación debe pasar por la función atómica. Esto explica `FirebaseError: Missing or insufficient permissions` al agendar desde la versión antigua.
- La fuente local llama a `createAppointmentAtomic`; su endpoint existe. La CLI de Firebase 15.32.1 confirmó que `asociacionhumanasys-staging` y `asociacionhumanasys` son dos sitios de Hosting del mismo proyecto.
- El 26/10 el usuario autorizó publicar staging y producción. Antes se trasladó desde `cambios2deoctubre/HumanaSystem` el número de boleta opcional en el registro de pago: el campo acepta estar vacío y la cita pagada muestra “Sin boleta”.
- [x] `npm run test:run`: 455 pruebas aprobadas en 25 archivos. `npm run build`: correcto; bundle `index-BOLBXTNO.js`.
- [x] Hosting de staging y producción publicados con ese mismo build. Ambos sitios sirven `index-BOLBXTNO.js`, que contiene `createAppointmentAtomic` y “No. Boleta (opcional)”. No se cambiaron reglas ni Functions.
- [ ] Verificar la creación completa de una cita de prueba desde la interfaz de staging con una sesión autenticada; la publicación y el contenido del bundle sí están verificados.
