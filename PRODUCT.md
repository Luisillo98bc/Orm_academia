# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Estudiantes y profesionales adultos:** pagan programas de especialización profesional y tecnológica en vivo esperando seriedad académica, cronograma claro, materiales ordenados y respaldo institucional verificable ante empleadores o en LinkedIn.
- **Docentes:** dictan clases síncronas en directo mediante Google Meet, publican anuncios y recursos semanales, toman asistencia y califican entregas con rúbricas y evaluaciones.
- **Personal administrativo y RRHH:** opera el ERP educativo durante varias horas al día gestionando matrículas, validación de pagos, prospectos CRM, contratos, asistencia laboral, nómina, reportes financieros/académicos y auditoría.
- **Terceros verificadores:** reclutadores y organizaciones que escanean códigos QR para validar la autenticidad pública de certificados y boletas de notas.

## Product Purpose

VALTEKIA ACADEMY unifica en una sola plataforma web la captación pública (catálogo de programas, comparador, checkout con reservas o cuotas), el aula virtual (clases en vivo por enlace de Google Meet, progreso semanal, tareas, quizzes con temporizador, foros y mensajería) y la operación institucional completa (matrículas, conciliación de pagos, CRM comercial, RRHH, nómina, reportes y emisión de certificados verificables).

## Positioning

Especialización profesional y tecnológica en vivo con mentoría docente directa, entregas prácticas calificadas y certificación oficial verificable por código QR para empleadores y LinkedIn, respaldada por una operación administrativa integral de punta a punta.

## Operating Context

- **Modalidad síncrona sin video propio:** las sesiones en directo se realizan mediante enlaces externos de Google Meet gestionados desde el calendario y cada cohorte.
- **Pagos en el mercado peruano (PEN / `S/`):** pago único o fraccionado en cuotas mensuales mediante pasarela web (Culqi), Yape, Plin, transferencia o reserva en efectivo con validación administrativa y comprobante descargable.
- **Uso prolongado de ERP:** tablas densas, paneles con KPIs, filtros persistentes, modales de ficha y exportación a Excel utilizados en jornadas continuas por administración y RRHH.
- **Documentos imprimibles y verificación pública:** constancias, boletas de pago, actas de notas y certificados QR requieren legibilidad impecable en papel o PDF.

## Capabilities and Constraints

- **Stack vigente:** Next.js 16 + React + Tailwind CSS v4 en el frontend; NestJS + WebSockets + Prisma/PostgreSQL en el backend.
- **Cuatro roles diferenciados:** `ADMIN`, `DOCENTE`, `ESTUDIANTE` y `RRHH`, con densidad y navegación adaptadas a cada tarea (`Persuade` en landing/catálogo/checkout, `Operate` en aula y administración, `Verify` en validación QR).
- **Configurabilidad institucional:** respeto al color principal dinámico configurado desde Ajustes de la plataforma para branding y plantillas de certificados.
- **Restricciones de alcance visual:** los cambios visuales operan exclusivamente sobre tokens CSS, componentes y estilos sin alterar lógica de negocio, contratos de API, esquema Prisma ni autenticación; cualquier nueva dependencia requiere aprobación explícita.

## Brand Commitments

- **Nombre comercial:** VALTEKIA ACADEMY, configurable mediante `settings.academyName`.
- **Identidad gráfica:** versiones suministradas para fondos claros y oscuros y símbolo cuadrado en `frontend/public/branding`.
- **Tono institucional:** formal, confiable, académico y moderno; debe transmitir respaldo educativo serio para adultos y empresas, evitando apariencia de plantilla genérica o aplicación lúdica.

## Evidence on Hand

- Plataforma completa en producción con catálogo público, landing conectada a datos reales (`/academic/public/cohorts`, `/academic/public/stats`), checkout, aula virtual, foros, mensajería, reportes y verificación pública de certificados (`/verify/[code]`, `/verify-certificate/[code]`).
- Flujos reales de impresión/PDF en recibos de pago, récord académico y vista previa de plantillas de certificados.

## Product Principles

1. **Credibilidad institucional en cada superficie:** el alumno que invierte en un programa y el empleador que verifica un QR deben percibir rigor académico, no ruido promocional.
2. **Eficiencia ergonómica en uso diario:** las pantallas de aula, mensajería y ERP deben minimizar fatiga visual durante sesiones largas en modo claro u oscuro.
3. **Claridad inmediata de estados críticos:** el estado académico, financiero o comercial debe reconocerse sin ambigüedad a primera vista.
4. **Respaldo documental sólido:** lo mostrado en pantalla debe traducirse sin fricciones a constancias, recibos y certificados imprimibles con alto contraste.

## Accessibility & Inclusion

- Cumplimiento mínimo **WCAG 2.1 AA** en modo claro y modo oscuro (`>= 4.5:1` en texto normal, `>= 3:1` en texto grande y límites/controles de interfaz).
- Todos los estados semánticos (matrícula, pago, CRM, asistencia, notas) deben acompañar el color con texto explícito e ícono o forma distintiva para garantizar lectura accesible ante daltonismo.
- Respeto estricto a `prefers-reduced-motion`, navegación por teclado y enfoque visible en toda la aplicación.
