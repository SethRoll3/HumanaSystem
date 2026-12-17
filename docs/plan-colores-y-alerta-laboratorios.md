# Plan: semáforos de reportes y acceso a laboratorios anteriores

Estado: semáforos de Reportes implementados localmente con reglas y leyenda comunes. Alerta y navegación de laboratorios anteriores pendientes de aprobación e implementación. Sin despliegue.

## Hallazgos

- `ReportsDashboard.tsx` ya usa verde, ámbar y rojo, pero con reglas y estilos dispersos: calidad usa 95/90, meta mensual 95/85, capacidad 80/50 y otras tarjetas usan colores fijos. Algunas cifras informativas quedan coloreadas como si fueran evaluaciones.
- `StepDiagnosis.tsx` ya avisa sobre resultados de laboratorios anteriores **sin marcar como revisados**. El botón abre un modal con el primer resultado pendiente. No desplaza la lista de consultas previas hasta la consulta correspondiente. La confirmación al cerrar con resultados sin revisar ya existe en `StepFinalize.tsx`.

## Semáforos en el panel administrativo

1. Poner una leyenda compacta y visible al entrar a Reportes: verde = cumple/bien, amarillo = atención/intermedio, rojo = incumple/crítico. El gris indicará falta de datos o de meta; el color de marca y los colores de navegación no significarán estado.
2. Centralizar los tonos en una utilidad/componente común para tarjetas, tablas, badges y gráficos de Resumen, Calidad, Clínicas, Médicos y Farmacia. Mostrar también texto o icono para que el significado no dependa únicamente del color.
3. Mantener las reglas clínicas y de negocio existentes donde ya están definidas (p. ej., campos faltantes 0 / 1-2 / 3+, surtibilidad completa / parcial / nula, metas configuradas). Para cifras sin meta o sin umbral aprobado, usar estilo informativo neutro en vez de inventar que un porcentaje es bueno o malo. Mostrar la regla aplicable junto al indicador.
4. Verificar cada pestaña en escritorio y móvil, con valores altos, intermedios, bajos, cero y sin datos.

## Alerta de laboratorios en consulta

1. Al cargar la consulta actual, resumir las consultas anteriores del paciente que tengan exámenes solicitados y/o archivos de resultados. Distinguir «resultado disponible» de «resultado pendiente de cargar»; conservar la indicación de «sin marcar como revisado» cuando corresponda.
2. Mostrar una alerta cerca del inicio de la consulta con fecha, médico y cantidad de exámenes por consulta previa. Ofrecer «Ir a esa consulta» para cada consulta, no solo para la primera pendiente.
3. Al pulsar, quitar temporalmente un filtro de especialidad que oculte la consulta, desplazar la lista interna de consultas previas hasta la tarjeta exacta, enfocarla y resaltarla brevemente. Desde allí, «Ver laboratorios» abrirá el detalle ya existente y permitirá marcar los resultados revisados.
4. Conservar la regla de cierre actual: se permite cerrar con resultados sin revisar solo tras confirmar explícitamente que quedan pendientes. No cambiar datos ni finalizar consultas durante la comprobación.
5. Probar una consulta previa con varios exámenes, varias consultas previas, filtro de especialidad activo, un resultado ya revisado, uno pendiente y un expediente sin laboratorios.
