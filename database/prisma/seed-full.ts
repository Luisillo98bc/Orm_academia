import 'dotenv/config';
import {
  AttendanceStatus,
  CertificateType,
  ContractStatus,
  ContractType,
  CourseLevel,
  DeliverableStatus,
  EnrollmentStatus,
  GradeStatus,
  MaterialType,
  NotificationChannel,
  NotificationDeliveryStatus,
  PaymentMethod,
  PaymentStatus,
  PayrollStatus,
  Prisma,
  PrismaClient,
  ProspectStatus,
  SupportTicketPriority,
  SupportTicketStatus,
  TargetAudience,
  WorkerStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'node:crypto';

const prisma = new PrismaClient();

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date();
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY_MS);
const daysFromNow = (d: number) => new Date(now.getTime() + d * DAY_MS);
const dateOnly = (daysOffset: number) => {
  const d = new Date(now.getTime() + daysOffset * DAY_MS);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};
const timeOnly = (hh: number, mm: number) =>
  new Date(Date.UTC(1970, 0, 1, hh, mm, 0));

const DEMO_PASSWORD = process.env.DEMO_USERS_PASSWORD || 'Academia@2026';

async function main() {
  console.log('🌱 Iniciando poblado integral de Academia Virtual (10+ registros por módulo)...');

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Roles y usuario administrador existente
  // ───────────────────────────────────────────────────────────────────────────
  const [adminRole, docenteRole, estudianteRole, rrhhRole] = await Promise.all([
    prisma.role.findUniqueOrThrow({ where: { name: 'ADMIN' } }),
    prisma.role.findUniqueOrThrow({ where: { name: 'DOCENTE' } }),
    prisma.role.findUniqueOrThrow({ where: { name: 'ESTUDIANTE' } }),
    prisma.role.findUniqueOrThrow({ where: { name: 'RRHH' } }),
  ]);

  const initialAdminEmail = (
    process.env.INITIAL_ADMIN_EMAIL || 'luisenriquebautistacoz@gmail.com'
  )
    .trim()
    .toLowerCase();

  let mainAdmin = await prisma.user.findUnique({
    where: { email: initialAdminEmail },
  });
  if (!mainAdmin) {
    mainAdmin = await prisma.user.findFirstOrThrow({
      where: { roles: { some: { roleId: adminRole.id } } },
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Configuración Institucional (PlatformSettings)
  // ───────────────────────────────────────────────────────────────────────────
  const existingSettings = await prisma.platformSettings.findUnique({ where: { isCurrent: true } });
  const settingsData = {
    academyName: 'VALECODE',
    legalName: 'Academia Virtual de Tecnología e Innovación S.A.C.',
    taxId: '20610482913',
    tagline: 'Formación tecnológica aplicada con mentoría en vivo',
    description:
      'Plataforma educativa especializada en desarrollo de software, ciencia de datos, cloud, diseño de producto y gestión ágil con clases sincrónicas y proyectos reales.',
    primaryColor: '#145d51',
    whatsappNumber: '+51987654321',
    supportEmail: 'soporte@academia.luisenriquebautistacoz.com',
    salesEmail: 'admisiones@academia.luisenriquebautistacoz.com',
    address: 'Av. Javier Prado Este 4200, Santiago de Surco, Lima, Perú',
    facebookUrl: 'https://facebook.com/academiavirtualpe',
    instagramUrl: 'https://instagram.com/academiavirtualpe',
    linkedinUrl: 'https://linkedin.com/company/academiavirtualpe',
    youtubeUrl: 'https://youtube.com/@academiavirtualpe',
    tiktokUrl: 'https://tiktok.com/@academiavirtualpe',
    xUrl: 'https://x.com/academiavirtual',
    heroEyebrow: 'Campus Digital · Cohorte 2026',
    heroTitle: 'Impulsa tu carrera tecnológica con programas prácticos en vivo',
    heroSubtitle:
      'Aprende junto a especialistas activos de la industria, desarrolla proyectos auditados y obtén certificados verificables con código QR.',
    termsUrl: 'https://academia.luisenriquebautistacoz.com/terminos',
    privacyUrl: 'https://academia.luisenriquebautistacoz.com/privacidad',
    certificateTemplate: {
      version: 'v1',
      primaryColor: '#1d4ed8',
      academyLabel: 'VALECODE',
      completionTitle: 'Certificado de Culminación',
      gradesTitle: 'Certificado de Calificaciones',
      signatureLabel: 'Dirección Académica',
    },
  };

  if (existingSettings) {
    await prisma.platformSettings.update({
      where: { id: existingSettings.id },
      data: settingsData,
    });
  } else {
    await prisma.platformSettings.create({ data: settingsData });
  }
  console.log('  ✅ PlatformSettings actualizado');

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Usuarios: 10 Docentes, 15 Estudiantes, 2 RRHH, 2 Admins adicionales
  // ───────────────────────────────────────────────────────────────────────────
  const demoPasswordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const assignRole = async (userId: string, roleId: string) => {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId, roleId } },
      update: {},
      create: { userId, roleId },
    });
  };

  const teacherSeeds = [
    { email: 'carlos.mendoza@academia.edu', firstName: 'Carlos', lastName: 'Mendoza Quispe', dni: '42100001', phone: '987100001', district: 'Miraflores', position: 'Docente Senior Fullstack', department: 'Ingeniería de Software', salary: '4800.00' },
    { email: 'andrea.salazar@academia.edu', firstName: 'Andrea', lastName: 'Salazar Paredes', dni: '42100002', phone: '987100002', district: 'San Isidro', position: 'Docente Lead UX/UI', department: 'Diseño de Producto', salary: '4500.00' },
    { email: 'rodrigo.chavez@academia.edu', firstName: 'Rodrigo', lastName: 'Chávez Huamán', dni: '42100003', phone: '987100003', district: 'Surco', position: 'Docente Data Science & ML', department: 'Ciencia de Datos', salary: '5200.00' },
    { email: 'paola.navarro@academia.edu', firstName: 'Paola', lastName: 'Navarro Torres', dni: '42100004', phone: '987100004', district: 'San Borja', position: 'Docente Cloud & DevOps', department: 'Infraestructura Cloud', salary: '5400.00' },
    { email: 'diego.vargas@academia.edu', firstName: 'Diego', lastName: 'Vargas Castillo', dni: '42100005', phone: '987100005', district: 'Barranco', position: 'Docente Ciberseguridad', department: 'Seguridad Informática', salary: '5100.00' },
    { email: 'valeria.campos@academia.edu', firstName: 'Valeria', lastName: 'Campos Rojas', dni: '42100006', phone: '987100006', district: 'Jesús María', position: 'Docente Gestión Ágil & Scrum', department: 'Gestión de Proyectos', salary: '4300.00' },
    { email: 'fernando.rios@academia.edu', firstName: 'Fernando', lastName: 'Ríos Morales', dni: '42100007', phone: '987100007', district: 'Magdalena', position: 'Docente Marketing Digital', department: 'Growth & Marketing', salary: '4100.00' },
    { email: 'camila.flores@academia.edu', firstName: 'Camila', lastName: 'Flores Aguilar', dni: '42100008', phone: '987100008', district: 'Lince', position: 'Docente Power BI & Analytics', department: 'Analítica de Negocios', salary: '4400.00' },
    { email: 'sebastian.leon@academia.edu', firstName: 'Sebastián', lastName: 'León Gutiérrez', dni: '42100009', phone: '987100009', district: 'Pueblo Libre', position: 'Docente Desarrollo Mobile', department: 'Ingeniería Mobile', salary: '4700.00' },
    { email: 'gabriela.silva@academia.edu', firstName: 'Gabriela', lastName: 'Silva Romero', dni: '42100010', phone: '987100010', district: 'La Molina', position: 'Docente IA Generativa & LLMs', department: 'Inteligencia Artificial', salary: '5600.00' },
  ];

  const teachers = [];
  for (const t of teacherSeeds) {
    const user = await prisma.user.upsert({
      where: { email: t.email },
      update: { firstName: t.firstName, lastName: t.lastName, isActive: true },
      create: {
        email: t.email,
        passwordHash: demoPasswordHash,
        firstName: t.firstName,
        lastName: t.lastName,
        dni: t.dni,
        phone: t.phone,
        address: `Av. Principal 120, ${t.district}`,
        district: t.district,
        province: 'Lima',
        department: 'Lima',
        isActive: true,
        emailVerifiedAt: daysAgo(60),
        lastLoginAt: daysAgo(1),
      },
    });
    await assignRole(user.id, docenteRole.id);
    teachers.push({ user, meta: t });
  }

  const rrhhSeeds = [
    { email: 'patricia.ramirez@academia.edu', firstName: 'Patricia', lastName: 'Ramírez Delgado', dni: '42200001', phone: '987200001', district: 'San Miguel', position: 'Jefa de Recursos Humanos', department: 'Talento Humano', salary: '4600.00' },
    { email: 'jorge.espinoza@academia.edu', firstName: 'Jorge', lastName: 'Espinoza Medina', dni: '42200002', phone: '987200002', district: 'Surquillo', position: 'Analista de Planillas y Contratos', department: 'Talento Humano', salary: '3400.00' },
  ];

  const rrhhUsers = [];
  for (const r of rrhhSeeds) {
    const user = await prisma.user.upsert({
      where: { email: r.email },
      update: { firstName: r.firstName, lastName: r.lastName, isActive: true },
      create: {
        email: r.email,
        passwordHash: demoPasswordHash,
        firstName: r.firstName,
        lastName: r.lastName,
        dni: r.dni,
        phone: r.phone,
        address: `Calle Las Begonias 350, ${r.district}`,
        district: r.district,
        province: 'Lima',
        department: 'Lima',
        isActive: true,
        emailVerifiedAt: daysAgo(90),
        lastLoginAt: daysAgo(0),
      },
    });
    await assignRole(user.id, rrhhRole.id);
    rrhhUsers.push({ user, meta: r });
  }

  const studentSeeds = [
    { email: 'maria.torres@estudiante.edu', firstName: 'María', lastName: 'Torres Cabrera', dni: '71000001', phone: '991000001', district: 'Miraflores' },
    { email: 'juan.perez@estudiante.edu', firstName: 'Juan', lastName: 'Pérez Alarcón', dni: '71000002', phone: '991000002', district: 'Surco' },
    { email: 'lucia.gomez@estudiante.edu', firstName: 'Lucía', lastName: 'Gómez Herrera', dni: '71000003', phone: '991000003', district: 'San Borja' },
    { email: 'mateo.cruz@estudiante.edu', firstName: 'Mateo', lastName: 'Cruz Villanueva', dni: '71000004', phone: '991000004', district: 'Los Olivos' },
    { email: 'sofia.diaz@estudiante.edu', firstName: 'Sofía', lastName: 'Díaz Benítez', dni: '71000005', phone: '991000005', district: 'San Isidro' },
    { email: 'daniel.castro@estudiante.edu', firstName: 'Daniel', lastName: 'Castro Lozano', dni: '71000006', phone: '991000006', district: 'Jesús María' },
    { email: 'claudia.ruiz@estudiante.edu', firstName: 'Claudia', lastName: 'Ruiz Mendoza', dni: '71000007', phone: '991000007', district: 'Pueblo Libre' },
    { email: 'alvaro.vega@estudiante.edu', firstName: 'Álvaro', lastName: 'Vega Sánchez', dni: '71000008', phone: '991000008', district: 'Magdalena' },
    { email: 'renata.ortiz@estudiante.edu', firstName: 'Renata', lastName: 'Ortiz Peña', dni: '71000009', phone: '991000009', district: 'Barranco' },
    { email: 'kevin.ramos@estudiante.edu', firstName: 'Kevin', lastName: 'Ramos Soto', dni: '71000010', phone: '991000010', district: 'Ate' },
    { email: 'daniela.paredes@estudiante.edu', firstName: 'Daniela', lastName: 'Paredes Núñez', dni: '71000011', phone: '991000011', district: 'La Molina' },
    { email: 'bruno.salinas@estudiante.edu', firstName: 'Bruno', lastName: 'Salinas Reyes', dni: '71000012', phone: '991000012', district: 'San Miguel' },
    { email: 'fiorella.luna@estudiante.edu', firstName: 'Fiorella', lastName: 'Luna Aguilar', dni: '71000013', phone: '991000013', district: 'Chorrillos' },
    { email: 'cristian.mejia@estudiante.edu', firstName: 'Cristian', lastName: 'Mejía Quispe', dni: '71000014', phone: '991000014', district: 'Callao' },
    { email: 'ximena.caceres@estudiante.edu', firstName: 'Ximena', lastName: 'Cáceres Prado', dni: '71000015', phone: '991000015', district: 'Lince' },
  ];

  const students = [];
  for (const s of studentSeeds) {
    const user = await prisma.user.upsert({
      where: { email: s.email },
      update: { firstName: s.firstName, lastName: s.lastName, isActive: true },
      create: {
        email: s.email,
        passwordHash: demoPasswordHash,
        firstName: s.firstName,
        lastName: s.lastName,
        dni: s.dni,
        phone: s.phone,
        address: `Jr. Los Laureles 240, ${s.district}`,
        district: s.district,
        province: 'Lima',
        department: 'Lima',
        isActive: true,
        emailVerifiedAt: daysAgo(45),
        lastLoginAt: daysAgo(2),
      },
    });
    await assignRole(user.id, estudianteRole.id);
    students.push(user);
  }

  console.log(
    `  ✅ Usuarios creados/verificados: ${teachers.length} docentes, ${rrhhUsers.length} RRHH, ${students.length} estudiantes (+ admin principal)`,
  );

  // ───────────────────────────────────────────────────────────────────────────
  // 4. 10 Cursos y 12 Cohortes (10 activas + 2 concluidas para certificados)
  // ───────────────────────────────────────────────────────────────────────────
  const coursesData = [
    {
      code: 'FS-2026-01',
      name: 'Desarrollo Web Fullstack con React 19 & NestJS',
      description:
        'Domina arquitectura frontend moderna con Next.js/React, APIs REST escalables en NestJS, Prisma ORM, PostgreSQL y despliegue productivo con Docker.',
      level: CourseLevel.INTERMEDIATE,
      durationHours: 96,
      imageUrl: '/course-images/fullstack.png',
      whatYouWillLearn:
        'Arquitectura Clean en NestJS\nAutenticación JWT, cookies HttpOnly y RBAC\nFrontend reactivo con Next.js 16 y Tailwind CSS\nDespliegue containerizado con CI/CD',
      requirements: 'Conocimientos básicos de JavaScript/TypeScript y HTML/CSS.',
      targetAudience: 'Desarrolladores junior, estudiantes de sistemas e ingenieros de software.',
      modality: 'ONLINE',
      schedule: 'Lun y Mié · 19:30 - 22:00 (PET)',
      price: '590.00',
      installments: 3,
      discountPercentage: 15,
    },
    {
      code: 'UX-2026-02',
      name: 'Diseño UX/UI Estratégico y Design Systems en Figma',
      description:
        'Aprende investigación con usuarios, arquitectura de información, prototipado interactivo de alta fidelidad y creación de sistemas de diseño escalables.',
      level: CourseLevel.BEGINNER,
      durationHours: 72,
      imageUrl: '/course-images/uxui.png',
      whatYouWillLearn:
        'UX Research y entrevistas de descubrimiento\nWireframing y flujos centrados en conversión\nTokens de diseño y componentes en Figma\nPruebas de usabilidad y handoff a desarrollo',
      requirements: 'No requiere experiencia previa en diseño.',
      targetAudience: 'Diseñadores gráficos, product managers y perfiles digitales.',
      modality: 'ONLINE',
      schedule: 'Mar y Jue · 19:00 - 21:30 (PET)',
      price: '450.00',
      installments: 2,
      discountPercentage: 10,
    },
    {
      code: 'DS-2026-03',
      name: 'Data Science & Machine Learning Aplicado con Python',
      description:
        'Construye pipelines de análisis exploratorio, modelos predictivos supervisados y no supervisados con Pandas, Scikit-Learn y despliegue de modelos.',
      level: CourseLevel.ADVANCED,
      durationHours: 108,
      imageUrl: '/course-images/data-science.png',
      whatYouWillLearn:
        'Limpieza y modelado de datos con Pandas y Polars\nIngeniería de características y validación cruzada\nModelos de clasificación, regresión y clustering\nProductivización y monitoreo de modelos ML',
      requirements: 'Base en Python y estadística descriptiva.',
      targetAudience: 'Analistas de datos, economistas, estadísticos y desarrolladores.',
      modality: 'ONLINE',
      schedule: 'Mar y Jue · 20:00 - 22:30 (PET)',
      price: '690.00',
      installments: 3,
      discountPercentage: 20,
    },
    {
      code: 'CLD-2026-04',
      name: 'Arquitectura Cloud, Docker y DevOps en Producción',
      description:
        'Aprende a diseñar infraestructura resiliente, automatizar pipelines CI/CD, operar contenedores en producción y monitorear servicios críticos.',
      level: CourseLevel.INTERMEDIATE,
      durationHours: 84,
      imageUrl: '/course-images/cloud.png',
      whatYouWillLearn:
        'Contenedores seguros con Docker y Compose\nInfraestructura como código con Terraform\nObservabilidad, métricas y alertas\nSeguridad perimetral con Cloudflare Tunnel y TLS',
      requirements: 'Manejo básico de Linux y línea de comandos.',
      targetAudience: 'Administradores de sistemas, backend developers y SREs.',
      modality: 'HYBRID',
      schedule: 'Sáb · 09:00 - 13:00 (PET)',
      price: '640.00',
      installments: 3,
      discountPercentage: 10,
    },
    {
      code: 'SEC-2026-05',
      name: 'Ciberseguridad Defensiva y Hardening de Aplicaciones Web',
      description:
        'Identifica y mitiga vulnerabilidades OWASP Top 10, asegura APIs modernas, configura auditorías y diseña respuesta ante incidentes.',
      level: CourseLevel.ADVANCED,
      durationHours: 80,
      imageUrl: '/course-images/cloud.png',
      whatYouWillLearn:
        'Pruebas de seguridad en aplicaciones web (OWASP)\nHardening de servidores Linux y bases de datos\nGestión de secretos, CSP y cabeceras de seguridad\nRespuesta ante incidentes y análisis de logs',
      requirements: 'Conocimientos de redes TCP/IP y desarrollo web.',
      targetAudience: 'Ingenieros de software, auditores TI y analistas de seguridad.',
      modality: 'ONLINE',
      schedule: 'Lun y Mié · 20:00 - 22:00 (PET)',
      price: '680.00',
      installments: 2,
      discountPercentage: 0,
    },
    {
      code: 'AGL-2026-06',
      name: 'Gestión Ágil de Productos Digitales, Scrum & OKRs',
      description:
        'Lidera equipos de producto de alto impacto aplicando Scrum, Kanban, métricas de negocio y alineamiento estratégico con OKRs.',
      level: CourseLevel.BEGINNER,
      durationHours: 60,
      imageUrl: '/course-images/agile.png',
      whatYouWillLearn:
        'Product Discovery y priorización de backlog\nFacilitación efectiva de ceremonias Scrum\nDefinición de OKRs y KPIs de producto\nGestión de stakeholders y roadmaps',
      requirements: 'Interés en gestión de proyectos o productos digitales.',
      targetAudience: 'Scrum Masters, Product Owners, jefes de proyecto y emprendedores.',
      modality: 'ONLINE',
      schedule: 'Mié y Vie · 19:00 - 21:00 (PET)',
      price: '390.00',
      installments: 2,
      discountPercentage: 15,
    },
    {
      code: 'MKT-2026-07',
      name: 'Growth Marketing, Performance Ads y Analítica Digital',
      description:
        'Diseña embudos de adquisición rentables en Meta Ads, Google Ads y SEO técnico medidos con GA4 y dashboards de atribución.',
      level: CourseLevel.BEGINNER,
      durationHours: 64,
      imageUrl: '/course-images/marketing.png',
      whatYouWillLearn:
        'Estrategia full-funnel y copywriting persuasivo\nCampañas en Google Ads y Meta Business Suite\nMedición de conversiones con GA4 y Tag Manager\nOptimización de CRO y retención de clientes',
      requirements: 'Conocimientos básicos de redes sociales o negocios digitales.',
      targetAudience: 'Especialistas de marketing, dueños de negocio y consultores.',
      modality: 'ONLINE',
      schedule: 'Mar y Jue · 18:30 - 20:30 (PET)',
      price: '420.00',
      installments: 2,
      discountPercentage: 10,
    },
    {
      code: 'BI-2026-08',
      name: 'Business Intelligence con SQL Avanzado y Power BI',
      description:
        'Transforma datos empresariales en tableros ejecutivos interactivos usando modelado estrella, DAX avanzado y consultas analíticas en SQL.',
      level: CourseLevel.INTERMEDIATE,
      durationHours: 76,
      imageUrl: '/course-images/data-science.png',
      whatYouWillLearn:
        'Consultas analíticas y funciones ventana en PostgreSQL\nModelado dimensional y ETL con Power Query\nFórmulas DAX para finanzas, ventas y RRHH\nStorytelling con datos para gerencia',
      requirements: 'Manejo intermedio de Excel.',
      targetAudience: 'Analistas financieros, comerciales, operaciones y administradores.',
      modality: 'HYBRID',
      schedule: 'Sáb · 14:30 - 18:30 (PET)',
      price: '480.00',
      installments: 2,
      discountPercentage: 5,
    },
    {
      code: 'MOB-2026-09',
      name: 'Desarrollo de Aplicaciones Móviles con React Native & Expo',
      description:
        'Construye y publica aplicaciones nativas para iOS y Android con Expo Router, notificaciones push, caché offline y consumo seguro de APIs.',
      level: CourseLevel.INTERMEDIATE,
      durationHours: 88,
      imageUrl: '/course-images/fullstack.png',
      whatYouWillLearn:
        'Navegación nativa y animaciones fluidas\nConsumo de APIs REST y persistencia offline\nIntegración de cámara, biométricos y push notifications\nPublicación en App Store y Google Play',
      requirements: 'Experiencia básica con React y JavaScript.',
      targetAudience: 'Desarrolladores frontend y estudiantes de ingeniería.',
      modality: 'ONLINE',
      schedule: 'Lun y Mié · 19:00 - 21:30 (PET)',
      price: '560.00',
      installments: 3,
      discountPercentage: 10,
    },
    {
      code: 'AI-2026-10',
      name: 'Ingeniería de IA Generativa, Agentes y RAG Empresarial',
      description:
        'Diseña asistentes corporativos con búsqueda semántica (RAG), function calling, evaluación automática y despliegue responsable de LLMs.',
      level: CourseLevel.ADVANCED,
      durationHours: 90,
      imageUrl: '/course-images/uxui.png',
      whatYouWillLearn:
        'Arquitecturas RAG con bases vectoriales\nOrquestación de agentes con herramientas externas\nEvaluación de alucinaciones, costos y latencia\nSeguridad, privacidad y gobernanza de IA',
      requirements: 'Programación en Python o TypeScript y consumo de APIs.',
      targetAudience: 'Desarrolladores senior, arquitectos de software y líderes técnicos.',
      modality: 'ONLINE',
      schedule: 'Vie · 19:00 - 22:00 y Sáb · 10:00 - 12:00 (PET)',
      price: '750.00',
      installments: 3,
      discountPercentage: 15,
    },
  ];

  const courses: Array<Awaited<ReturnType<typeof prisma.course.upsert>>> = [];
  const activeCohorts: Array<{
    cohort: NonNullable<Awaited<ReturnType<typeof prisma.cohort.findFirst>>>;
    course: Awaited<ReturnType<typeof prisma.course.upsert>>;
    teacher: Awaited<ReturnType<typeof prisma.user.upsert>>;
  }> = [];

  for (let i = 0; i < coursesData.length; i++) {
    const c = coursesData[i];
    const course = await prisma.course.upsert({
      where: { code: c.code },
      update: {
        name: c.name,
        description: c.description,
        level: c.level,
        durationHours: c.durationHours,
        imageUrl: c.imageUrl,
        whatYouWillLearn: c.whatYouWillLearn,
        requirements: c.requirements,
        targetAudience: c.targetAudience,
        isPublished: true,
      },
      create: {
        code: c.code,
        name: c.name,
        description: c.description,
        promotionalVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        whatYouWillLearn: c.whatYouWillLearn,
        requirements: c.requirements,
        targetAudience: c.targetAudience,
        level: c.level,
        durationHours: c.durationHours,
        imageUrl: c.imageUrl,
        isPublished: true,
      },
    });
    courses.push(course);

    const cohortName = `Cohorte 2026-IV · ${c.code}`;
    let cohort = await prisma.cohort.findFirst({
      where: { courseId: course.id, name: cohortName },
    });

    const primaryTeacher = teachers[i].user;
    const secondaryTeacher = teachers[(i + 1) % teachers.length].user;

    if (!cohort) {
      cohort = await prisma.cohort.create({
        data: {
          courseId: course.id,
          name: cohortName,
          modality: c.modality,
          schedule: c.schedule,
          googleMeetLink: `https://meet.google.com/aca-dem-${String(i + 1).padStart(3, '0')}`,
          price: c.price,
          installments: c.installments,
          discountPercentage: c.discountPercentage,
          discountEndsAt: c.discountPercentage > 0 ? daysFromNow(20) : null,
          imageUrl: c.imageUrl,
          maxStudents: 30,
          startDate: daysAgo(21),
          endDate: daysFromNow(75 + i * 5),
          isActive: true,
          teachers: {
            connect: [
              { id: primaryTeacher.id },
              ...(i % 2 === 0 ? [{ id: secondaryTeacher.id }] : []),
            ],
          },
        },
      });
    }
    activeCohorts.push({ cohort, course, teacher: primaryTeacher });
  }

  // 2 cohortes concluidas adicionales para historial y certificados de egresados
  const completedCohorts = [];
  for (let i = 0; i < 2; i++) {
    const c = coursesData[i];
    const course = courses[i];
    const cohortName = `Cohorte 2026-II (Egresados) · ${c.code}`;
    let cohort = await prisma.cohort.findFirst({
      where: { courseId: course.id, name: cohortName },
    });
    if (!cohort) {
      cohort = await prisma.cohort.create({
        data: {
          courseId: course.id,
          name: cohortName,
          modality: 'ONLINE',
          schedule: c.schedule,
          googleMeetLink: `https://meet.google.com/aca-egr-00${i + 1}`,
          price: c.price,
          installments: 1,
          discountPercentage: 0,
          imageUrl: c.imageUrl,
          maxStudents: 25,
          startDate: daysAgo(120),
          endDate: daysAgo(15),
          isActive: true,
          teachers: { connect: [{ id: teachers[i].user.id }] },
        },
      });
    }
    completedCohorts.push({ cohort, course, teacher: teachers[i].user });
  }

  console.log(
    `  ✅ ${courses.length} cursos y ${activeCohorts.length + completedCohorts.length} cohortes creadas/verificadas`,
  );

  // ───────────────────────────────────────────────────────────────────────────
  // 5. Favoritos de Cohortes (15 registros)
  // ───────────────────────────────────────────────────────────────────────────
  for (let i = 0; i < 15; i++) {
    const student = students[i % students.length];
    const target = activeCohorts[(i + 2) % activeCohorts.length];
    await prisma.cohortFavorite.upsert({
      where: {
        userId_cohortId: { userId: student.id, cohortId: target.cohort.id },
      },
      update: {},
      create: { userId: student.id, cohortId: target.cohort.id },
    });
  }
  console.log('  ✅ 15 favoritos de cohortes creados/verificados');

  // ───────────────────────────────────────────────────────────────────────────
  // 6. Matrículas (30+) y Pagos (30+) con variedad realista de estados y métodos
  // ───────────────────────────────────────────────────────────────────────────
  const paymentMethods: PaymentMethod[] = [
    PaymentMethod.YAPE,
    PaymentMethod.PLIN,
    PaymentMethod.EFECTIVO,
    PaymentMethod.TARJETA,
  ];

  const enrollmentsAll: Array<{
    enrollment: Awaited<ReturnType<typeof prisma.enrollment.upsert>>;
    cohortIdx: number;
    studentIdx: number;
    paymentId: string;
  }> = [];

  // 3 estudiantes matriculados en cada una de las 10 cohortes activas = 30 matrículas
  for (let cIdx = 0; cIdx < activeCohorts.length; cIdx++) {
    const { cohort } = activeCohorts[cIdx];
    const basePrice = Number(cohort.price);

    for (let k = 0; k < 3; k++) {
      const sIdx = (cIdx * 3 + k) % students.length;
      const student = students[sIdx];

      let status: EnrollmentStatus = EnrollmentStatus.ACTIVE;
      let payStatus: PaymentStatus = PaymentStatus.COMPLETED;
      if (k === 2 && cIdx < 4) {
        status = EnrollmentStatus.PENDING_PAYMENT;
        payStatus = PaymentStatus.PENDING;
      } else if (k === 2 && cIdx === 4) {
        status = EnrollmentStatus.SUSPENDED;
        payStatus = PaymentStatus.REJECTED;
      } else if (k === 2 && cIdx === 5) {
        status = EnrollmentStatus.DROPPED;
        payStatus = PaymentStatus.COMPLETED;
      }

      const enrollment = await prisma.enrollment.upsert({
        where: {
          userId_cohortId: { userId: student.id, cohortId: cohort.id },
        },
        update: {},
        create: {
          userId: student.id,
          cohortId: cohort.id,
          status,
          enrolledAt: daysAgo(25 - (cIdx % 10)),
          reservationExpiresAt:
            status === EnrollmentStatus.PENDING_PAYMENT
              ? daysFromNow(3)
              : null,
        },
      });

      const method = paymentMethods[(cIdx + k) % paymentMethods.length];
      const totalInst = cohort.installments;
      const paidInst =
        payStatus === PaymentStatus.COMPLETED
          ? totalInst > 1 && k === 1
            ? 1
            : totalInst
          : 0;
      const instAmount = (basePrice / totalInst).toFixed(2);
      const history =
        paidInst > 0
          ? Array.from({ length: paidInst }, (_, idx) => ({
              installmentNumber: idx + 1,
              amount: instAmount,
              method,
              validatedAt: daysAgo(20 - idx * 10).toISOString(),
              status: 'COMPLETED',
              operationNumber: `OP-2026-${String(cIdx * 100 + k * 10 + idx + 1).padStart(5, '0')}`,
            }))
          : [];

      const payment = await prisma.payment.upsert({
        where: { enrollmentId: enrollment.id },
        update: {},
        create: {
          enrollmentId: enrollment.id,
          idempotencyKey: `seed-pay-${cIdx}-${k}-${student.dni}`,
          amount: basePrice.toFixed(2),
          method,
          status: payStatus,
          installmentNumber: Math.max(1, paidInst),
          totalInstallments: totalInst,
          paidInstallments: paidInst,
          nextDueDate:
            paidInst < totalInst && payStatus === PaymentStatus.COMPLETED
              ? daysFromNow(15)
              : null,
          installmentHistory: history as Prisma.InputJsonValue,
          validatedAt:
            payStatus === PaymentStatus.COMPLETED ? daysAgo(20 - (cIdx % 8)) : null,
          rejectedAt:
            payStatus === PaymentStatus.REJECTED ? daysAgo(5) : null,
          rejectionReason:
            payStatus === PaymentStatus.REJECTED
              ? 'Comprobante ilegible: el número de operación no coincide con el estado de cuenta.'
              : null,
          createdAt: daysAgo(24 - (cIdx % 10)),
        },
      });

      enrollmentsAll.push({
        enrollment,
        cohortIdx: cIdx,
        studentIdx: sIdx,
        paymentId: payment.id,
      });
    }
  }

  // 10 matrículas COMPLETED en las 2 cohortes egresadas (5 por cohorte) para emitir 10+ certificados
  const completedEnrollments = [];
  for (let ci = 0; ci < completedCohorts.length; ci++) {
    const { cohort } = completedCohorts[ci];
    const basePrice = Number(cohort.price);
    for (let s = 0; s < 5; s++) {
      const student = students[ci * 5 + s];
      const enrollment = await prisma.enrollment.upsert({
        where: {
          userId_cohortId: { userId: student.id, cohortId: cohort.id },
        },
        update: {},
        create: {
          userId: student.id,
          cohortId: cohort.id,
          status: EnrollmentStatus.COMPLETED,
          enrolledAt: daysAgo(118),
          completedAt: daysAgo(14),
        },
      });

      await prisma.payment.upsert({
        where: { enrollmentId: enrollment.id },
        update: {},
        create: {
          enrollmentId: enrollment.id,
          idempotencyKey: `seed-grad-pay-${ci}-${s}-${student.dni}`,
          amount: basePrice.toFixed(2),
          method: paymentMethods[s % paymentMethods.length],
          status: PaymentStatus.COMPLETED,
          installmentNumber: 1,
          totalInstallments: 1,
          paidInstallments: 1,
          validatedAt: daysAgo(117),
          createdAt: daysAgo(118),
        },
      });

      completedEnrollments.push({ enrollment, idx: ci * 5 + s });
    }
  }

  console.log(
    `  ✅ ${enrollmentsAll.length + completedEnrollments.length} matrículas y pagos creados/verificados`,
  );

  // ───────────────────────────────────────────────────────────────────────────
  // 7. Certificados (12 registros: 10 COMPLETION + 2 GRADES)
  // ───────────────────────────────────────────────────────────────────────────
  for (let i = 0; i < completedEnrollments.length; i++) {
    const { enrollment } = completedEnrollments[i];
    const code = `CERT-2026-${String(i + 1).padStart(4, '0')}`;
    await prisma.certificate.upsert({
      where: {
        enrollmentId_type: {
          enrollmentId: enrollment.id,
          type: CertificateType.COMPLETION,
        },
      },
      update: {},
      create: {
        code,
        enrollmentId: enrollment.id,
        type: CertificateType.COMPLETION,
        issueDate: daysAgo(12 - (i % 5)),
        issuedBy: mainAdmin.id,
        finalGrade: Number((16.5 + (i % 4) * 0.8).toFixed(1)),
        attendanceRate: Number((88 + (i % 10)).toFixed(1)),
        templateVersion: 'v1',
      },
    });
  }
  for (let i = 0; i < 2; i++) {
    const { enrollment } = completedEnrollments[i];
    await prisma.certificate.upsert({
      where: {
        enrollmentId_type: {
          enrollmentId: enrollment.id,
          type: CertificateType.GRADES,
        },
      },
      update: {},
      create: {
        code: `CERT-NOTAS-2026-${String(i + 1).padStart(3, '0')}`,
        enrollmentId: enrollment.id,
        type: CertificateType.GRADES,
        issueDate: daysAgo(10),
        issuedBy: mainAdmin.id,
        finalGrade: 18.4,
        attendanceRate: 96.0,
        templateVersion: 'v1',
      },
    });
  }
  console.log('  ✅ 12 certificados verificables creados/verificados');

  // ───────────────────────────────────────────────────────────────────────────
  // 8. Sílabo: Módulos (30), Materiales (30), Progreso (30+), Sesiones (30) y Asistencias (40+)
  // ───────────────────────────────────────────────────────────────────────────
  const moduleTemplates = [
    {
      title: 'Módulo 1: Fundamentos y Entorno de Trabajo',
      desc: 'Instalación de herramientas, conceptos clave, arquitectura base y primeros ejercicios guiados.',
    },
    {
      title: 'Módulo 2: Implementación Práctica y Casos Reales',
      desc: 'Desarrollo aplicado paso a paso, integración de componentes, pruebas y buenas prácticas de industria.',
    },
    {
      title: 'Módulo 3: Proyecto Integrador y Despliegue',
      desc: 'Optimización, revisión de entregables, presentación final y preparación para producción.',
    },
  ];

  const materialTypes: MaterialType[] = [
    MaterialType.PDF,
    MaterialType.PPT,
    MaterialType.VIDEO,
    MaterialType.REPOSITORY,
    MaterialType.LINK,
  ];

  const createdModulesByCohort: Array<Array<{ id: string; title: string; order: number }>> = [];
  const createdMaterials: Array<{ id: string; cohortIdx: number; title: string }> = [];
  const createdSessions: Array<{ id: string; cohortIdx: number; date: Date; title: string }> = [];

  for (let cIdx = 0; cIdx < activeCohorts.length; cIdx++) {
    const { cohort, course } = activeCohorts[cIdx];
    const mods: Array<{ id: string; title: string; order: number }> = [];

    for (let mIdx = 0; mIdx < moduleTemplates.length; mIdx++) {
      const tpl = moduleTemplates[mIdx];
      let mod = await prisma.syllabusModule.findFirst({
        where: { cohortId: cohort.id, order: mIdx + 1 },
      });
      if (!mod) {
        mod = await prisma.syllabusModule.create({
          data: {
            cohortId: cohort.id,
            title: tpl.title,
            description: `${tpl.desc} (${course.code})`,
            order: mIdx + 1,
          },
        });
      }
      mods.push({ id: mod.id, title: mod.title, order: mod.order });

      // Material para este módulo
      const matTitle = `Guía ${mIdx + 1} · ${course.code}`;
      let mat = await prisma.material.findFirst({
        where: { moduleId: mod.id, title: matTitle },
      });
      const mType = materialTypes[(cIdx + mIdx) % materialTypes.length];
      if (!mat) {
        const sampleUrls: Record<MaterialType, string> = {
          PDF: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
          PPT: 'https://docs.google.com/presentation/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
          VIDEO: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          REPOSITORY: 'https://github.com/vercel/next.js',
          LINK: 'https://developer.mozilla.org/es/',
        };
        mat = await prisma.material.create({
          data: {
            moduleId: mod.id,
            title: matTitle,
            type: mType,
            fileUrl: sampleUrls[mType],
          },
        });
      }
      createdMaterials.push({ id: mat.id, cohortIdx: cIdx, title: mat.title });

      // Sesión sincrónica para este módulo
      const sessTitle = `Sesión en Vivo ${mIdx + 1}: ${tpl.title.split(':')[1].trim()}`;
      let sess = await prisma.classSession.findFirst({
        where: { moduleId: mod.id, title: sessTitle },
      });
      const sessDate = mIdx === 0 ? daysAgo(14) : mIdx === 1 ? daysAgo(5) : daysFromNow(7 + cIdx);
      if (!sess) {
        sess = await prisma.classSession.create({
          data: {
            moduleId: mod.id,
            title: sessTitle,
            date: sessDate,
            meetLink: cohort.googleMeetLink,
            recordingUrl:
              mIdx < 2 ? 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' : null,
            durationMinutes: 90,
            timeZone: 'America/Lima',
          },
        });
      }
      createdSessions.push({ id: sess.id, cohortIdx: cIdx, date: sess.date, title: sess.title });
    }
    createdModulesByCohort.push(mods);
  }

  // Progreso de materiales (30+ registros)
  for (const m of createdMaterials) {
    const cohortEnrollments = enrollmentsAll.filter(
      (e) => e.cohortIdx === m.cohortIdx && e.enrollment.status === EnrollmentStatus.ACTIVE,
    );
    for (const e of cohortEnrollments.slice(0, 2)) {
      await prisma.materialProgress.upsert({
        where: {
          userId_materialId: { userId: e.enrollment.userId, materialId: m.id },
        },
        update: {},
        create: {
          userId: e.enrollment.userId,
          materialId: m.id,
          completedAt: daysAgo(4),
        },
      });
    }
  }

  // Asistencias a clases (40+ registros para sesiones pasadas)
  for (const s of createdSessions) {
    if (s.date > now) continue;
    const cohortEnrollments = enrollmentsAll.filter(
      (e) => e.cohortIdx === s.cohortIdx && e.enrollment.status === EnrollmentStatus.ACTIVE,
    );
    for (let idx = 0; idx < cohortEnrollments.length; idx++) {
      const e = cohortEnrollments[idx];
      const isPresent = !(s.cohortIdx % 3 === 0 && idx === 1);
      const isExcused = !isPresent && s.cohortIdx % 2 === 0;
      await prisma.classAttendance.upsert({
        where: {
          sessionId_studentId: { sessionId: s.id, studentId: e.enrollment.userId },
        },
        update: {},
        create: {
          cohortId: activeCohorts[s.cohortIdx].cohort.id,
          studentId: e.enrollment.userId,
          sessionId: s.id,
          date: dateOnly(-7),
          isPresent,
          isExcused,
          observation: isPresent
            ? 'Participación activa en clase'
            : isExcused
              ? 'Justificación médica aprobada'
              : 'Ausente sin aviso previo',
        },
      });
    }
  }

  console.log(
    `  ✅ ${createdMaterials.length} módulos/materiales, ${createdSessions.length} sesiones, progreso y asistencias creados`,
  );

  // ───────────────────────────────────────────────────────────────────────────
  // 9. Evaluaciones (20: 10 ASSIGNMENT + 10 QUIZ), Entregas (20+), Notas (15+),
  //    Revisiones (10+), Publicaciones de Aula (15), Banco de Preguntas (20), Intentos Quiz (12)
  // ───────────────────────────────────────────────────────────────────────────
  const createdAssignments: Array<{ id: string; cohortIdx: number; teacherId: string }> = [];
  const createdQuizzes: Array<{
    id: string;
    cohortIdx: number;
    teacherId: string;
    questions: Array<{ prompt: string; options: string[]; correctIndex: number; points: number }>;
  }> = [];

  for (let cIdx = 0; cIdx < activeCohorts.length; cIdx++) {
    const { cohort, course, teacher } = activeCohorts[cIdx];
    const mods = createdModulesByCohort[cIdx];

    // 9a. Banco de preguntas (2 preguntas por cohorte = 20 preguntas)
    const bankPrompts = [
      {
        prompt: `¿Cuál es una práctica recomendada clave dentro de ${course.name}?`,
        options: [
          'Documentar decisiones, validar resultados y aplicar estándares del módulo',
          'Omitir pruebas y desplegar sin revisión',
          'Duplicar lógica crítica sin control de versiones',
          'Ignorar requisitos del usuario final',
        ],
        correctIndex: 0,
        points: 10,
      },
      {
        prompt: `En el Módulo 2 de ${course.code}, ¿qué métrica garantiza calidad sostenible?`,
        options: [
          'Velocidad sin mediciones',
          'Cobertura de pruebas, trazabilidad y retroalimentación continua',
          'Reducir la documentación a cero',
          'Evitar revisiones entre pares',
        ],
        correctIndex: 1,
        points: 10,
      },
    ];

    const existingQCount = await prisma.classroomQuestion.count({
      where: { cohortId: cohort.id },
    });
    if (existingQCount === 0) {
      for (const q of bankPrompts) {
        await prisma.classroomQuestion.create({
          data: {
            cohortId: cohort.id,
            prompt: q.prompt,
            options: q.options as Prisma.InputJsonValue,
            correctIndex: q.correctIndex,
            points: q.points,
          },
        });
      }
    }

    // 9b. Evaluación ASSIGNMENT (con rúbrica que suma 20)
    const assignTitle = `Proyecto Práctico · ${course.code}`;
    let assignment = await prisma.evaluation.findFirst({
      where: { cohortId: cohort.id, title: assignTitle },
    });
    const rubric = [
      { title: 'Arquitectura y claridad de la solución', points: 6 },
      { title: 'Implementación técnica y cumplimiento de requisitos', points: 8 },
      { title: 'Documentación y presentación final', points: 6 },
    ];
    if (!assignment) {
      assignment = await prisma.evaluation.create({
        data: {
          cohortId: cohort.id,
          moduleId: mods[1].id,
          title: assignTitle,
          description: `Desarrolla e implementa el caso integrador del curso ${course.name} aplicando los criterios de la rúbrica.`,
          weight: 60,
          maxScore: 20,
          dueDate: daysFromNow(14 + cIdx),
          isPublished: true,
          kind: 'ASSIGNMENT',
          allowResubmit: true,
          allowLate: true,
          rubric: rubric as Prisma.InputJsonValue,
          quiz: [] as Prisma.InputJsonValue,
        },
      });
    }
    createdAssignments.push({ id: assignment.id, cohortIdx: cIdx, teacherId: teacher.id });

    // 9c. Evaluación QUIZ (con preguntas válidas)
    const quizTitle = `Cuestionario de Verificación · ${course.code}`;
    let quizEval = await prisma.evaluation.findFirst({
      where: { cohortId: cohort.id, title: quizTitle },
    });
    if (!quizEval) {
      quizEval = await prisma.evaluation.create({
        data: {
          cohortId: cohort.id,
          moduleId: mods[0].id,
          title: quizTitle,
          description: `Evaluación teórica-práctica del primer módulo de ${course.name}.`,
          weight: 40,
          maxScore: 20,
          dueDate: daysFromNow(25),
          isPublished: true,
          kind: 'QUIZ',
          allowResubmit: false,
          allowLate: false,
          rubric: [] as Prisma.InputJsonValue,
          quiz: bankPrompts as Prisma.InputJsonValue,
          maxAttempts: 2,
          timeLimitMinutes: 25,
        },
      });
    }
    createdQuizzes.push({
      id: quizEval.id,
      cohortIdx: cIdx,
      teacherId: teacher.id,
      questions: bankPrompts,
    });

    // 9d. Publicaciones del muro de aula (2 por cohorte = 20 posts)
    const postTitles = [
      `Bienvenidos a ${cohort.name}`,
      `Recomendaciones para el Proyecto Práctico (${course.code})`,
    ];
    for (let p = 0; p < postTitles.length; p++) {
      const exists = await prisma.classroomPost.findFirst({
        where: { cohortId: cohort.id, title: postTitles[p] },
      });
      if (!exists) {
        await prisma.classroomPost.create({
          data: {
            cohortId: cohort.id,
            authorId: teacher.id,
            title: postTitles[p],
            content:
              p === 0
                ? `Hola equipo, les damos la bienvenida a ${course.name}. Revisen el sílabo del Módulo 1 y únanse al enlace de Google Meet 5 minutos antes de cada sesión.`
                : `Recuerden revisar la rúbrica de evaluación (20 pts) antes de enviar su repositorio. Cualquier duda pueden publicarla en el foro de la cohorte.`,
            pinned: p === 0,
            publishedAt: daysAgo(15 - p * 8),
          },
        });
      }
    }
  }

  // Entregas, Calificaciones y Revisiones para Assignments
  let revisionCount = 0;
  for (const a of createdAssignments) {
    const activeEnr = enrollmentsAll.filter(
      (e) => e.cohortIdx === a.cohortIdx && e.enrollment.status === EnrollmentStatus.ACTIVE,
    );
    for (let idx = 0; idx < activeEnr.length; idx++) {
      const e = activeEnr[idx];
      let dStatus: DeliverableStatus = DeliverableStatus.GRADED;
      if (idx === 1 && a.cohortIdx % 3 === 0) dStatus = DeliverableStatus.PENDING;
      if (idx === 1 && a.cohortIdx % 3 === 1) dStatus = DeliverableStatus.RETURNED;

      const deliverable = await prisma.deliverable.upsert({
        where: {
          evaluationId_studentId: {
            evaluationId: a.id,
            studentId: e.enrollment.userId,
          },
        },
        update: {},
        create: {
          evaluationId: a.id,
          studentId: e.enrollment.userId,
          fileUrl: `https://github.com/academia-demo/proyecto-${a.cohortIdx + 1}-est-${e.studentIdx + 1}`,
          fileName: `entrega-proyecto-${a.cohortIdx + 1}.zip`,
          comment: 'Adjunto enlace al repositorio con README, pruebas y capturas de ejecución.',
          status: dStatus,
          submittedAt: daysAgo(4),
        },
      });

      if (dStatus === DeliverableStatus.GRADED) {
        const rScores = [5 + (a.cohortIdx % 2), 7 + (idx % 2), 5];
        const totalScore = rScores.reduce((acc, v) => acc + v, 0);
        await prisma.grade.upsert({
          where: { deliverableId: deliverable.id },
          update: {},
          create: {
            deliverableId: deliverable.id,
            graderId: a.teacherId,
            score: totalScore,
            feedback:
              'Excelente estructura y cumplimiento de la rúbrica. Se destaca la claridad técnica y documentación.',
            status: GradeStatus.PUBLISHED,
            rubricScores: rScores as Prisma.InputJsonValue,
            gradedAt: daysAgo(2),
          },
        });

        // Crear revisión previa para los primeros 10 entregables calificados
        if (revisionCount < 10) {
          const existingRev = await prisma.submissionRevision.count({
            where: { deliverableId: deliverable.id },
          });
          if (existingRev === 0) {
            await prisma.submissionRevision.create({
              data: {
                deliverableId: deliverable.id,
                fileUrl: `https://github.com/academia-demo/proyecto-${a.cohortIdx + 1}-v1`,
                fileName: `entrega-v1-${a.cohortIdx + 1}.zip`,
                comment: 'Primera versión enviada para revisión preliminar.',
                status: 'RETURNED',
                gradeSnapshot: {
                  score: 14,
                  feedback: 'Agregar validaciones de borde y actualizar documentación.',
                  status: 'PUBLISHED',
                  gradedAt: daysAgo(6).toISOString(),
                } as Prisma.InputJsonValue,
                submittedAt: daysAgo(7),
                archivedAt: daysAgo(5),
              },
            });
          }
          revisionCount++;
        }
      } else if (dStatus === DeliverableStatus.RETURNED) {
        await prisma.grade.upsert({
          where: { deliverableId: deliverable.id },
          update: {},
          create: {
            deliverableId: deliverable.id,
            graderId: a.teacherId,
            score: 0,
            feedback:
              'Por favor incluye las instrucciones de instalación en el README y vuelve a enviar.',
            status: GradeStatus.DRAFT,
            gradedAt: daysAgo(2),
          },
        });
      }
    }
  }

  // Intentos de Quiz (15+ intentos resueltos) + Deliverable/Grade automático
  for (const q of createdQuizzes) {
    const activeEnr = enrollmentsAll.filter(
      (e) => e.cohortIdx === q.cohortIdx && e.enrollment.status === EnrollmentStatus.ACTIVE,
    );
    for (let idx = 0; idx < Math.min(2, activeEnr.length); idx++) {
      const e = activeEnr[idx];
      const answers = idx === 0 ? [0, 1] : [0, 0];
      const score = idx === 0 ? 20 : 10;

      await prisma.quizAttempt.upsert({
        where: {
          evaluationId_studentId_number: {
            evaluationId: q.id,
            studentId: e.enrollment.userId,
            number: 1,
          },
        },
        update: {},
        create: {
          evaluationId: q.id,
          studentId: e.enrollment.userId,
          number: 1,
          questions: q.questions as Prisma.InputJsonValue,
          answers: answers as Prisma.InputJsonValue,
          maxScore: 20,
          score,
          startedAt: daysAgo(3),
          expiresAt: daysAgo(3),
          submittedAt: daysAgo(3),
        },
      });

      const qDeliv = await prisma.deliverable.upsert({
        where: {
          evaluationId_studentId: {
            evaluationId: q.id,
            studentId: e.enrollment.userId,
          },
        },
        update: {},
        create: {
          evaluationId: q.id,
          studentId: e.enrollment.userId,
          fileUrl: 'quiz://automatic',
          fileName: 'Cuestionario',
          status: DeliverableStatus.GRADED,
          submittedAt: daysAgo(3),
        },
      });

      await prisma.grade.upsert({
        where: { deliverableId: qDeliv.id },
        update: {},
        create: {
          deliverableId: qDeliv.id,
          graderId: q.teacherId,
          score,
          feedback: 'Mejor intento del cuestionario',
          status: GradeStatus.PUBLISHED,
          gradedAt: daysAgo(3),
        },
      });
    }
  }

  console.log(
    '  ✅ Evaluaciones, entregas, calificaciones, revisiones, posts, banco de preguntas e intentos de quiz creados',
  );

  // ───────────────────────────────────────────────────────────────────────────
  // 10. Evaluaciones Docentes (15 registros publicados)
  // ───────────────────────────────────────────────────────────────────────────
  const evalComments = [
    'Excelente dominio del tema y ejemplos muy aplicables al entorno laboral.',
    'Las sesiones en vivo son dinámicas y resuelve todas las consultas con paciencia.',
    'Muy buena retroalimentación en los proyectos prácticos.',
    'Excelente ritmo de clase y materiales claros y actualizados.',
    'Recomendado al 100%, me ayudó a aplicar lo aprendido directamente en mi trabajo.',
  ];

  for (let cIdx = 0; cIdx < activeCohorts.length; cIdx++) {
    const { cohort, teacher } = activeCohorts[cIdx];
    const activeEnr = enrollmentsAll.filter(
      (e) => e.cohortIdx === cIdx && e.enrollment.status === EnrollmentStatus.ACTIVE,
    );
    for (let idx = 0; idx < Math.min(2, activeEnr.length); idx++) {
      const studentId = activeEnr[idx].enrollment.userId;
      await prisma.teacherEvaluation.upsert({
        where: { cohortId_studentId: { cohortId: cohort.id, studentId } },
        update: {},
        create: {
          cohortId: cohort.id,
          teacherId: teacher.id,
          studentId,
          score: idx === 0 ? 5 : 4,
          comment: evalComments[(cIdx + idx) % evalComments.length],
          isPublished: true,
        },
      });
    }
  }
  console.log('  ✅ Evaluaciones docentes creadas/verificadas');

  // ───────────────────────────────────────────────────────────────────────────
  // 11. Módulo RRHH: Workers (12), Contracts (12), Payrolls (24), WorkAttendances (24)
  // ───────────────────────────────────────────────────────────────────────────
  const allStaff = [...teachers, ...rrhhUsers];
  const workerStatuses: WorkerStatus[] = [
    WorkerStatus.ACTIVE,
    WorkerStatus.ACTIVE,
    WorkerStatus.ACTIVE,
    WorkerStatus.ACTIVE,
    WorkerStatus.ACTIVE,
    WorkerStatus.ACTIVE,
    WorkerStatus.ACTIVE,
    WorkerStatus.ACTIVE,
    WorkerStatus.VACATION,
    WorkerStatus.ACTIVE,
    WorkerStatus.ACTIVE,
    WorkerStatus.LEAVE,
  ];
  const contractTypes: ContractType[] = [
    ContractType.INDEFINITE,
    ContractType.FIXED_TERM,
    ContractType.FIXED_TERM,
    ContractType.FREELANCE,
    ContractType.INDEFINITE,
    ContractType.FIXED_TERM,
    ContractType.FREELANCE,
    ContractType.FIXED_TERM,
    ContractType.INDEFINITE,
    ContractType.INTERNSHIP,
    ContractType.INDEFINITE,
    ContractType.FIXED_TERM,
  ];
  const contractStatuses: ContractStatus[] = [
    ContractStatus.APPROVED,
    ContractStatus.APPROVED,
    ContractStatus.APPROVED,
    ContractStatus.SIGNED,
    ContractStatus.APPROVED,
    ContractStatus.SENT,
    ContractStatus.APPROVED,
    ContractStatus.DRAFT,
    ContractStatus.APPROVED,
    ContractStatus.APPROVED,
    ContractStatus.APPROVED,
    ContractStatus.EXPIRED,
  ];

  const workers = [];
  for (let i = 0; i < allStaff.length; i++) {
    const { user, meta } = allStaff[i];
    const worker = await prisma.worker.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        dni: meta.dni,
        position: meta.position,
        department: meta.department,
        baseSalary: meta.salary,
        hireDate: daysAgo(180 + i * 25),
        status: workerStatuses[i % workerStatuses.length],
        personalPhone: meta.phone,
      },
    });
    workers.push({ worker, user, meta });

    // Contrato (1 por trabajador = 12 contratos)
    const existingContracts = await prisma.contract.count({
      where: { workerId: worker.id },
    });
    if (existingContracts === 0) {
      const cStatus = contractStatuses[i % contractStatuses.length];
      const cType = contractTypes[i % contractTypes.length];
      const isSignedOrApproved =
        cStatus === ContractStatus.APPROVED || cStatus === ContractStatus.SIGNED;
      await prisma.contract.create({
        data: {
          workerId: worker.id,
          type: cType,
          status: cStatus,
          startDate: daysAgo(150),
          endDate:
            cType === ContractType.INDEFINITE
              ? null
              : cStatus === ContractStatus.EXPIRED
                ? daysAgo(10)
                : daysFromNow(25 + i * 20),
          agreedSalary: meta.salary,
          isActive: cStatus === ContractStatus.APPROVED,
          observations: `Contrato laboral para el cargo de ${meta.position} en ${meta.department}.`,
          sentAt: cStatus !== ContractStatus.DRAFT ? daysAgo(155) : null,
          signedAt: isSignedOrApproved ? daysAgo(153) : null,
          signedBy: isSignedOrApproved ? user.id : null,
          signatureName: isSignedOrApproved
            ? `${user.firstName} ${user.lastName}`
            : null,
          signatureHash: isSignedOrApproved
            ? crypto
                .createHash('sha256')
                .update(`${worker.id}:${user.email}`)
                .digest('hex')
            : null,
          approvedAt: cStatus === ContractStatus.APPROVED ? daysAgo(152) : null,
          approvedBy: cStatus === ContractStatus.APPROVED ? mainAdmin.id : null,
        },
      });
    }

    // Nómina / Planillas: 2 periodos (2026-10 pagado y 2026-11 variado) = 24 planillas
    const baseNum = Number(meta.salary);
    const periods = [
      { period: '2026-10', status: PayrollStatus.PAID, bonus: 300, ded: 450, paidAt: daysAgo(30) },
      {
        period: '2026-11',
        status:
          i < 7
            ? PayrollStatus.PAID
            : i < 10
              ? PayrollStatus.PENDING
              : PayrollStatus.ON_HOLD,
        bonus: i % 2 === 0 ? 350 : 150,
        ded: Math.round(baseNum * 0.13),
        paidAt: i < 7 ? daysAgo(1) : null,
      },
    ];
    for (const p of periods) {
      const total = baseNum + p.bonus - p.ded;
      await prisma.payroll.upsert({
        where: { workerId_period: { workerId: worker.id, period: p.period } },
        update: {},
        create: {
          workerId: worker.id,
          period: p.period,
          baseSalary: baseNum.toFixed(2),
          bonuses: p.bonus.toFixed(2),
          deductions: p.ded.toFixed(2),
          totalAmount: total.toFixed(2),
          status: p.status,
          paymentDate: p.paidAt,
        },
      });
    }

    // Asistencia laboral: últimos 2 días hábiles = 24 registros
    for (let d = 1; d <= 2; d++) {
      const attDate = dateOnly(-d);
      const attStatus: AttendanceStatus =
        i === 8
          ? AttendanceStatus.VACATION
          : i === 11
            ? AttendanceStatus.EXCUSED
            : i % 5 === 0 && d === 1
              ? AttendanceStatus.LATE
              : AttendanceStatus.PRESENT;
      await prisma.workAttendance.upsert({
        where: { workerId_date: { workerId: worker.id, date: attDate } },
        update: {},
        create: {
          workerId: worker.id,
          date: attDate,
          checkInTime:
            attStatus === AttendanceStatus.PRESENT
              ? timeOnly(8, 55)
              : attStatus === AttendanceStatus.LATE
                ? timeOnly(9, 22)
                : null,
          checkOutTime:
            attStatus === AttendanceStatus.PRESENT ||
            attStatus === AttendanceStatus.LATE
              ? timeOnly(18, 5)
              : null,
          status: attStatus,
          observation:
            attStatus === AttendanceStatus.LATE
              ? 'Ingreso con tardanza reportada'
              : attStatus === AttendanceStatus.VACATION
                ? 'Vacaciones programadas'
                : attStatus === AttendanceStatus.EXCUSED
                  ? 'Permiso justificado'
                  : 'Jornada completa cumplida',
        },
      });
    }
  }
  console.log(
    `  ✅ RRHH poblado: ${workers.length} trabajadores, 12 contratos, 24 planillas y 24 asistencias laborales`,
  );

  // ───────────────────────────────────────────────────────────────────────────
  // 12. Comunicación: Anuncios (10), Foros (10), Mensajes de Foro (20),
  //     Mensajes Directos (15), Notificaciones (20), Deliveries (15), Preferences (15)
  // ───────────────────────────────────────────────────────────────────────────
  const announcementSeeds = [
    {
      title: 'Matrículas Abiertas — Cohorte 2026-IV con hasta 20% de descuento',
      content: 'Aprovecha el beneficio de pronta inscripción en nuestros 10 programas especializados con clases en vivo y mentoría.',
      type: 'success',
      targetAudience: TargetAudience.ALL,
      showOnLanding: true,
      ctaText: 'Ver programas',
      ctaUrl: '/#programas',
      imageUrl: '/course-images/fullstack.png',
    },
    {
      title: 'Nuevo Programa: Ingeniería de IA Generativa y Agentes RAG',
      content: 'Conoce nuestra nueva especialización práctica en LLMs, búsqueda semántica y automatización empresarial.',
      type: 'info',
      targetAudience: TargetAudience.ALL,
      showOnLanding: true,
      ctaText: 'Explorar temario',
      ctaUrl: '/#programas',
      imageUrl: '/course-images/uxui.png',
    },
    {
      title: 'Masterclass Gratuita: Arquitectura Cloud Segura en Producción',
      content: 'Este sábado a las 11:00 a.m. (PET) nuestra docente Paola Navarro compartirá casos reales de despliegue.',
      type: 'info',
      targetAudience: TargetAudience.ALL,
      showOnLanding: true,
      ctaText: 'Reservar cupo',
      ctaUrl: '/register',
      imageUrl: '/course-images/cloud.png',
    },
    {
      title: 'Recordatorio de entrega de proyectos del Módulo 2',
      content: 'Estudiantes: verifiquen las fechas límite en su aula virtual y suban el repositorio antes del cierre.',
      type: 'warning',
      targetAudience: TargetAudience.STUDENTS,
      showOnLanding: false,
    },
    {
      title: 'Actualización de rúbricas y registro de asistencia docente',
      content: 'Docentes: recuerden registrar la asistencia al finalizar cada sesión sincrónica y publicar notas en 72 horas.',
      type: 'info',
      targetAudience: TargetAudience.TEACHERS,
      showOnLanding: false,
    },
    {
      title: 'Validación instantánea de certificados con código QR',
      content: 'Todos nuestros egresados ahora cuentan con verificación pública en línea para compartir en LinkedIn.',
      type: 'success',
      targetAudience: TargetAudience.ALL,
      showOnLanding: false,
    },
    {
      title: 'Ventana de mantenimiento programado del campus',
      content: 'El próximo domingo de 03:00 a 03:30 a.m. se aplicarán mejoras de rendimiento y copias de seguridad.',
      type: 'warning',
      targetAudience: TargetAudience.ALL,
      showOnLanding: false,
    },
    {
      title: 'Canal oficial de soporte académico y pagos activo',
      content: 'Si tienes dudas sobre tus cuotas, comprobantes o acceso a grabaciones, abre un ticket desde el módulo de Soporte.',
      type: 'info',
      targetAudience: TargetAudience.STUDENTS,
      showOnLanding: false,
    },
    {
      title: 'Encuesta de evaluación docente habilitada',
      content: 'Tu opinión mejora nuestra calidad educativa. Evalúa a tu docente desde la vista de cada curso.',
      type: 'info',
      targetAudience: TargetAudience.STUDENTS,
      showOnLanding: false,
    },
    {
      title: 'Cierre de planilla mensual — Noviembre 2026',
      content: 'Estimados docentes y equipo administrativo, el reporte de horas del periodo 2026-11 ya se encuentra disponible en Mi Nómina.',
      type: 'success',
      targetAudience: TargetAudience.TEACHERS,
      showOnLanding: false,
    },
  ];

  for (const a of announcementSeeds) {
    const exists = await prisma.announcement.findFirst({
      where: { title: a.title },
    });
    if (!exists) {
      await prisma.announcement.create({
        data: {
          title: a.title,
          content: a.content,
          type: a.type,
          targetAudience: a.targetAudience,
          authorId: mainAdmin.id,
          isActive: true,
          showOnLanding: a.showOnLanding,
          ctaText: a.ctaText || null,
          ctaUrl: a.ctaUrl || null,
          imageUrl: a.imageUrl || null,
          landingStartsAt: a.showOnLanding ? daysAgo(7) : null,
          landingEndsAt: a.showOnLanding ? daysFromNow(45) : null,
        },
      });
    }
  }

  // Foros (10, uno por cohorte) y Mensajes de Foro (20: 10 hilos + 10 respuestas)
  for (let cIdx = 0; cIdx < activeCohorts.length; cIdx++) {
    const { cohort, course, teacher } = activeCohorts[cIdx];
    const forumTitle = `Foro de Consultas y Proyectos · ${course.code}`;
    let forum = await prisma.forum.findFirst({
      where: { cohortId: cohort.id, title: forumTitle },
    });
    if (!forum) {
      forum = await prisma.forum.create({
        data: {
          cohortId: cohort.id,
          authorId: teacher.id,
          title: forumTitle,
          description: `Espacio colaborativo para resolver dudas técnicas, compartir recursos y discutir avances de ${course.name}.`,
          isActive: true,
        },
      });
    }

    const msgCount = await prisma.forumMessage.count({
      where: { forumId: forum.id },
    });
    if (msgCount === 0) {
      const student = students[(cIdx * 3) % students.length];
      const rootMsg = await prisma.forumMessage.create({
        data: {
          forumId: forum.id,
          authorId: student.id,
          content: `Profesor ${teacher.firstName}, ¿para el proyecto del Módulo 2 podemos añadir pruebas automatizadas adicionales para fortalecer la rúbrica?`,
          createdAt: daysAgo(5),
        },
      });
      await prisma.forumMessage.create({
        data: {
          forumId: forum.id,
          authorId: teacher.id,
          parentId: rootMsg.id,
          content: `¡Excelente iniciativa, ${student.firstName}! Sí, incluir pruebas unitarias e integración suma calidad a tu arquitectura y lo revisaremos en la sesión en vivo.`,
          createdAt: daysAgo(4),
        },
      });
    }
  }

  // Mensajes Directos (15 conversaciones/mensajes 1-a-1)
  const dmCount = await prisma.directMessage.count();
  if (dmCount < 15) {
    const dmSeeds = [
      { sender: students[0], receiver: teachers[0].user, text: 'Hola profesor Carlos, ¿podría confirmar la hora de la asesoría del proyecto Fullstack?' },
      { sender: teachers[0].user, receiver: students[0], text: 'Hola María, nos conectamos hoy a las 19:15 en el mismo enlace de Google Meet.' },
      { sender: students[1], receiver: mainAdmin, text: 'Buenas tardes, ya realicé el pago por Yape de mi segunda cuota. ¿Podrían validarlo?' },
      { sender: mainAdmin, receiver: students[1], text: 'Hola Juan, revisamos tu operación y ya quedó aprobada en el sistema.' },
      { sender: teachers[2].user, receiver: mainAdmin, text: 'Hola, subí los notebooks actualizados para la Cohorte 2026-IV de Data Science.' },
      { sender: mainAdmin, receiver: teachers[2].user, text: 'Perfecto Rodrigo, gracias por mantener el material al día.' },
      { sender: rrhhUsers[0].user, receiver: teachers[3].user, text: 'Hola Paola, te enviamos tu adenda de contrato para firma digital desde el portal.' },
      { sender: teachers[3].user, receiver: rrhhUsers[0].user, text: 'Recibido Patricia, hoy mismo la reviso y firmo.' },
      { sender: students[2], receiver: teachers[1].user, text: 'Profesora Andrea, compartí el link de mi archivo Figma con los tokens de diseño.' },
      { sender: teachers[1].user, receiver: students[2], text: 'Genial Lucía, mañana te dejo feedback detallado en la plataforma.' },
      { sender: students[3], receiver: mainAdmin, text: '¿Cuándo estará disponible mi certificado de culminación con código QR?' },
      { sender: mainAdmin, receiver: students[3], text: 'Hola Mateo, ya está emitido en tu panel en la sección Mis Certificados.' },
      { sender: teachers[4].user, receiver: rrhhUsers[1].user, text: 'Hola Jorge, confirmo conformidad con la boleta de pago del periodo 2026-10.' },
      { sender: students[4], receiver: teachers[4].user, text: 'Profesor Diego, muy buena la clase de hardening con cabeceras CSP.' },
      { sender: teachers[9].user, receiver: mainAdmin, text: 'La cohorte de IA Generativa tuvo 100% de asistencia en la primera sesión.' },
    ];
    for (let i = 0; i < dmSeeds.length; i++) {
      const dm = dmSeeds[i];
      await prisma.directMessage.create({
        data: {
          senderId: dm.sender.id,
          receiverId: dm.receiver.id,
          content: dm.text,
          isRead: i < 10,
          createdAt: daysAgo(10 - Math.floor(i / 2)),
        },
      });
    }
  }

  // Preferencias de Notificación (15 usuarios)
  const prefUsers = [mainAdmin, ...teachers.slice(0, 6).map((t) => t.user), ...students.slice(0, 8)];
  for (let i = 0; i < prefUsers.length; i++) {
    await prisma.notificationPreference.upsert({
      where: { userId: prefUsers[i].id },
      update: {},
      create: {
        userId: prefUsers[i].id,
        emailEnabled: true,
        whatsappEnabled: i % 3 !== 0,
        pushEnabled: true,
        contractAlerts: true,
        academicAlerts: true,
        paymentAlerts: true,
      },
    });
  }

  // Notificaciones (20) y NotificationDeliveries (15)
  const existingNotifs = await prisma.notification.count();
  if (existingNotifs < 20) {
    const notifTemplates = [
      { userId: mainAdmin.id, title: 'Nuevo pago pendiente de validación', message: 'Revisa los comprobantes recientes en el módulo de Pagos.', type: 'payment', url: '/dashboard/payments', isRead: false },
      { userId: mainAdmin.id, title: 'Nuevo prospecto registrado desde Landing', message: 'Un interesado solicitó información de Fullstack React & NestJS.', type: 'crm', url: '/dashboard/prospects', isRead: false },
      { userId: mainAdmin.id, title: 'Contrato próximo a vencer', message: 'Un contrato de personal requiere revisión y renovación en RRHH.', type: 'rrhh', url: '/dashboard/rrhh', isRead: false },
      { userId: mainAdmin.id, title: 'Nuevo ticket de soporte con prioridad alta', message: 'Un estudiante reportó consulta sobre comprobante de cuota.', type: 'support', url: '/dashboard/support', isRead: false },
      { userId: mainAdmin.id, title: 'Resumen diario de automatizaciones completado', message: 'Alertas de contratos y conciliación ejecutadas sin errores.', type: 'system', url: '/dashboard', isRead: true },
      ...students.slice(0, 10).map((s, idx) => ({
        userId: s.id,
        title: idx % 2 === 0 ? 'Calificación publicada' : 'Nueva clase programada',
        message:
          idx % 2 === 0
            ? 'Tu docente publicó la nota y retroalimentación de tu proyecto práctico.'
            : 'Recuerda conectarte a la próxima sesión en vivo desde tu aula virtual.',
        type: 'academic',
        url: `/dashboard/my-courses/${activeCohorts[idx % activeCohorts.length].cohort.id}`,
        isRead: idx % 3 === 0,
      })),
      ...teachers.slice(0, 5).map((t, idx) => ({
        userId: t.user.id,
        title: 'Nueva entrega pendiente de calificación',
        message: `Un estudiante envió su proyecto en ${activeCohorts[idx].cohort.name}.`,
        type: 'academic',
        url: `/dashboard/teacher/courses/${activeCohorts[idx].cohort.id}`,
        isRead: idx % 2 === 0,
      })),
    ];

    const channels: NotificationChannel[] = [
      NotificationChannel.INTERNAL,
      NotificationChannel.EMAIL,
      NotificationChannel.WHATSAPP,
    ];
    const dStatuses: NotificationDeliveryStatus[] = [
      NotificationDeliveryStatus.SENT,
      NotificationDeliveryStatus.SENT,
      NotificationDeliveryStatus.SENT,
      NotificationDeliveryStatus.PENDING,
      NotificationDeliveryStatus.SKIPPED,
    ];

    for (let i = 0; i < notifTemplates.length; i++) {
      const n = notifTemplates[i];
      const created = await prisma.notification.create({
        data: {
          userId: n.userId,
          title: n.title,
          message: n.message,
          type: n.type,
          actionUrl: n.url,
          isRead: n.isRead,
          createdAt: daysAgo(Math.floor(i / 3)),
        },
      });

      if (i < 15) {
        const ch = channels[i % channels.length];
        const st = dStatuses[i % dStatuses.length];
        await prisma.notificationDelivery.create({
          data: {
            userId: n.userId,
            notificationId: created.id,
            channel: ch,
            status: st,
            recipient:
              ch === NotificationChannel.WHATSAPP
                ? '+5199100000' + (i % 9)
                : `usuario${i + 1}@academia.edu`,
            providerMessageId:
              st === NotificationDeliveryStatus.SENT ? `msg-2026-${i + 1001}` : null,
            attempts: st === NotificationDeliveryStatus.SENT ? 1 : 0,
            sentAt: st === NotificationDeliveryStatus.SENT ? daysAgo(1) : null,
          },
        });
      }
    }
  }
  console.log('  ✅ Anuncios, foros, mensajes, notificaciones y preferencias creados');

  // ───────────────────────────────────────────────────────────────────────────
  // 13. CRM / Prospectos (12) y Notas de Prospectos (12)
  // ───────────────────────────────────────────────────────────────────────────
  const prospectSeeds = [
    { name: 'Alejandro Morales', email: 'alejandro.morales@gmail.com', phone: '+51984111001', source: 'LANDING', status: ProspectStatus.NEW, msg: 'Quisiera el brochure y horarios del curso Fullstack.' },
    { name: 'Beatriz Lozano', email: 'beatriz.lozano@gmail.com', phone: '+51984111002', source: 'WHATSAPP', status: ProspectStatus.CONTACTED, msg: 'Consulta sobre pago en 2 cuotas para UX/UI.' },
    { name: 'César Huerta', email: 'cesar.huerta@outlook.com', phone: '+51984111003', source: 'INSTAGRAM', status: ProspectStatus.INTERESTED, msg: 'Interesado en Data Science con Python para mi equipo.' },
    { name: 'Diana Quispe', email: 'diana.quispe@gmail.com', phone: '+51984111004', source: 'LANDING', status: ProspectStatus.ENROLLED, msg: 'Ya completé mi matrícula en Cloud y DevOps.' },
    { name: 'Eduardo Salinas', email: 'eduardo.salinas@gmail.com', phone: '+51984111005', source: 'FACEBOOK', status: ProspectStatus.INTERESTED, msg: '¿Incluye certificado verificable para LinkedIn?' },
    { name: 'Fabiola Herrera', email: 'fabiola.herrera@gmail.com', phone: '+51984111006', source: 'REFERIDO', status: ProspectStatus.CONTACTED, msg: 'Me recomendó una egresada el programa de Scrum & OKRs.' },
    { name: 'Gustavo Benites', email: 'gustavo.benites@empresa.pe', phone: '+51984111007', source: 'LANDING', status: ProspectStatus.NEW, msg: 'Cotización corporativa para 4 analistas en Power BI.' },
    { name: 'Helena Paredes', email: 'helena.paredes@gmail.com', phone: '+51984111008', source: 'WHATSAPP', status: ProspectStatus.ENROLLED, msg: 'Inscrita en Growth Marketing, excelente atención.' },
    { name: 'Iván Cárdenas', email: 'ivan.cardenas@gmail.com', phone: '+51984111009', source: 'INSTAGRAM', status: ProspectStatus.LOST, msg: 'Por cruce de horario posterga para la siguiente cohorte.' },
    { name: 'Juliana Soto', email: 'juliana.soto@gmail.com', phone: '+51984111010', source: 'LANDING', status: ProspectStatus.INTERESTED, msg: 'Consulta requisitos previos para IA Generativa y RAG.' },
    { name: 'Luis Fernando Arce', email: 'lf.arce@gmail.com', phone: '+51984111011', source: 'REFERIDO', status: ProspectStatus.CONTACTED, msg: 'Busca especialización en React Native & Expo.' },
    { name: 'Mónica Cabrera', email: 'monica.cabrera@gmail.com', phone: '+51984111012', source: 'WHATSAPP', status: ProspectStatus.NEW, msg: 'Desea información sobre descuentos por pronto pago.' },
  ];

  for (let i = 0; i < prospectSeeds.length; i++) {
    const p = prospectSeeds[i];
    let prospect = await prisma.prospect.findFirst({
      where: { email: p.email },
    });
    if (!prospect) {
      prospect = await prisma.prospect.create({
        data: {
          name: p.name,
          email: p.email,
          phone: p.phone,
          message: p.msg,
          source: p.source,
          privacyConsentAt: daysAgo(12 - (i % 8)),
          privacyConsentVersion: '2026-01',
          status: p.status,
          cohortId: activeCohorts[i % activeCohorts.length].cohort.id,
          assignedToId: i % 2 === 0 ? mainAdmin.id : rrhhUsers[0].user.id,
          nextFollowUpAt:
            p.status !== ProspectStatus.ENROLLED && p.status !== ProspectStatus.LOST
              ? daysFromNow(2 + (i % 5))
              : null,
          lastContactAt:
            p.status !== ProspectStatus.NEW ? daysAgo(2) : null,
          createdAt: daysAgo(14 - (i % 10)),
        },
      });
    }

    const noteCount = await prisma.prospectNote.count({
      where: { prospectId: prospect.id },
    });
    if (noteCount === 0) {
      await prisma.prospectNote.create({
        data: {
          prospectId: prospect.id,
          authorId: i % 2 === 0 ? mainAdmin.id : rrhhUsers[0].user.id,
          content: `Seguimiento inicial realizado vía ${p.source}. Se envió sílabo detallado y opciones de financiamiento en cuotas.`,
          createdAt: daysAgo(3),
        },
      });
    }
  }
  console.log('  ✅ 12 prospectos CRM y 12 notas de seguimiento creados/verificados');

  // ───────────────────────────────────────────────────────────────────────────
  // 14. Mesa de Ayuda / Soporte: 10 Tickets y 20 Mensajes
  // ───────────────────────────────────────────────────────────────────────────
  const ticketSeeds = [
    { subject: 'Validación de comprobante Yape cuota 1', category: 'PAGOS', status: SupportTicketStatus.OPEN, priority: SupportTicketPriority.HIGH, desc: 'Subí el voucher de Yape hace 2 horas y quisiera confirmar si ya figura validado.' },
    { subject: 'Acceso a la grabación de la Sesión 2', category: 'ACADEMICO', status: SupportTicketStatus.IN_PROGRESS, priority: SupportTicketPriority.NORMAL, desc: 'No pude asistir ayer por trabajo y deseo revisar el enlace de la grabación.' },
    { subject: 'Actualización de nombre completo para certificado', category: 'CERTIFICADOS', status: SupportTicketStatus.WAITING_USER, priority: SupportTicketPriority.NORMAL, desc: 'Deseo verificar que mis dos apellidos aparezcan con tilde en el certificado.' },
    { subject: 'Consulta sobre cambio de horario de cohorte', category: 'ACADEMICO', status: SupportTicketStatus.RESOLVED, priority: SupportTicketPriority.LOW, desc: '¿Es posible llevar el turno sábado si se cruza con mi horario laboral?' },
    { subject: 'Error al descargar guía PDF desde móvil', category: 'ACCESO', status: SupportTicketStatus.OPEN, priority: SupportTicketPriority.URGENT, desc: 'Al abrir la guía del Módulo 1 en Safari móvil aparece en blanco.' },
    { subject: 'Solicitud de factura electrónica a nombre de empresa', category: 'PAGOS', status: SupportTicketStatus.IN_PROGRESS, priority: SupportTicketPriority.HIGH, desc: 'Adjunto RUC y razón social para emitir el comprobante tributario.' },
    { subject: 'Verificación de código QR en LinkedIn', category: 'CERTIFICADOS', status: SupportTicketStatus.CLOSED, priority: SupportTicketPriority.LOW, desc: 'Quería confirmar la URL permanente de verificación para añadirla a mi perfil.' },
    { subject: 'Restablecimiento de segundo factor (2FA)', category: 'ACCESO', status: SupportTicketStatus.RESOLVED, priority: SupportTicketPriority.HIGH, desc: 'Cambié de teléfono móvil y necesito volver a vincular mi autenticador.' },
    { subject: 'Consulta sobre descuento por segundo curso', category: 'GENERAL', status: SupportTicketStatus.OPEN, priority: SupportTicketPriority.NORMAL, desc: 'Como estudiante activo, ¿cuento con tarifa preferencial para IA Generativa?' },
    { subject: 'Reenvío de proyecto práctico fuera de plazo', category: 'ACADEMICO', status: SupportTicketStatus.CLOSED, priority: SupportTicketPriority.NORMAL, desc: 'Tuve un corte de energía y solicito habilitación para subir mi entrega.' },
  ];

  for (let i = 0; i < ticketSeeds.length; i++) {
    const t = ticketSeeds[i];
    const requester = students[i % students.length];
    let ticket = await prisma.supportTicket.findFirst({
      where: { subject: t.subject, requesterId: requester.id },
    });
    if (!ticket) {
      ticket = await prisma.supportTicket.create({
        data: {
          requesterId: requester.id,
          assigneeId: i % 2 === 0 ? mainAdmin.id : rrhhUsers[0].user.id,
          subject: t.subject,
          description: t.desc,
          category: t.category,
          status: t.status,
          priority: t.priority,
          lastMessageAt: daysAgo(1),
          closedAt:
            t.status === SupportTicketStatus.CLOSED ||
            t.status === SupportTicketStatus.RESOLVED
              ? daysAgo(1)
              : null,
          createdAt: daysAgo(10 - i),
        },
      });
    }

    const msgCount = await prisma.supportTicketMessage.count({
      where: { ticketId: ticket.id },
    });
    if (msgCount === 0) {
      await prisma.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorId: mainAdmin.id,
          body: `Hola ${requester.firstName}, hemos recibido tu solicitud sobre "${t.subject}" y nuestro equipo ya la está atendiendo.`,
          internalNote: false,
          createdAt: daysAgo(2),
        },
      });
      await prisma.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          authorId: mainAdmin.id,
          body: 'Nota interna: se verificó el estado de matrícula y perfil del estudiante en el panel administrativo.',
          internalNote: true,
          createdAt: daysAgo(1),
        },
      });
    }
  }
  console.log('  ✅ 10 tickets de soporte y 20 mensajes creados/verificados');

  // ───────────────────────────────────────────────────────────────────────────
  // 15. Costos Operativos (10 registros)
  // ───────────────────────────────────────────────────────────────────────────
  const costSeeds = [
    { label: 'Infraestructura Cloud VM + Backups S3/MinIO', amount: '620.00', notes: 'Servidor productivo Docker, PostgreSQL y almacenamiento de archivos.' },
    { label: 'Licencias Google Workspace & Meet Corporativo', amount: '480.00', notes: 'Cuentas docentes y salas sincrónicas con grabación en nube.' },
    { label: 'Campaña Meta Ads — Captación Cohorte 2026-IV', amount: '1850.00', notes: 'Pauta digital enfocada en Fullstack, Data Science e IA.' },
    { label: 'Campaña Google Search Ads — Programas Tech', amount: '1420.00', notes: 'Palabras clave de alta intención en Perú y LATAM.' },
    { label: 'Honorarios Mentoría Invitada — Arquitectura Cloud', amount: '950.00', notes: 'Sesión especial de casos reales en producción.' },
    { label: 'Licencias Figma Organization para Talleres UX', amount: '540.00', notes: 'Espacios colaborativos para estudiantes de UX/UI.' },
    { label: 'Créditos API OpenAI & Vector DB para Laboratorio IA', amount: '780.00', notes: 'Entorno sandbox controlado para prácticas RAG.' },
    { label: 'Producción Audiovisual y Edición de Clases', amount: '1100.00', notes: 'Postproducción de videos promocionales y cápsulas.' },
    { label: 'Servicio de Correo Transaccional y Dominio DNS', amount: '210.00', notes: 'Renovación anual de dominio y mensajería SMTP.' },
    { label: 'Diseño Gráfico de Certificados y Brochures', amount: '650.00', notes: 'Identidad visual de programas 2026-IV.' },
  ];

  for (let i = 0; i < costSeeds.length; i++) {
    const c = costSeeds[i];
    const exists = await prisma.operatingCost.findFirst({
      where: { label: c.label },
    });
    if (!exists) {
      await prisma.operatingCost.create({
        data: {
          courseId: i < 8 ? courses[i % courses.length].id : null,
          cohortId: i < 8 ? activeCohorts[i % activeCohorts.length].cohort.id : null,
          createdById: mainAdmin.id,
          label: c.label,
          amount: c.amount,
          periodStart: daysAgo(30),
          periodEnd: daysFromNow(0),
          notes: c.notes,
        },
      });
    }
  }
  console.log('  ✅ 10 costos operativos creados/verificados');

  // ───────────────────────────────────────────────────────────────────────────
  // 16. Versiones de Contenido (10 registros: MODULE, MATERIAL, SESSION)
  // ───────────────────────────────────────────────────────────────────────────
  for (let i = 0; i < 10; i++) {
    const mod = createdModulesByCohort[i][0];
    await prisma.contentVersion.upsert({
      where: {
        entityType_entityId_version: {
          entityType: 'MODULE',
          entityId: mod.id,
          version: 1,
        },
      },
      update: {},
      create: {
        entityType: 'MODULE',
        entityId: mod.id,
        version: 1,
        createdById: activeCohorts[i].teacher.id,
        snapshot: {
          id: mod.id,
          title: mod.title,
          description: `Versión inicial publicada del módulo para ${courses[i].code}`,
          order: mod.order,
        } as Prisma.InputJsonValue,
      },
    });
  }
  console.log('  ✅ 10 versiones de contenido creadas/verificadas');

  // ───────────────────────────────────────────────────────────────────────────
  // 17. Eventos de Conversión Analítica (40+ eventos del embudo completo)
  // ───────────────────────────────────────────────────────────────────────────
  const existingConv = await prisma.conversionEvent.count();
  if (existingConv < 30) {
    for (let s = 0; s < 12; s++) {
      const sessionId = `sess_demo_2026_${String(s + 1).padStart(3, '0')}`;
      const cohort = activeCohorts[s % activeCohorts.length].cohort;
      const paymentId = enrollmentsAll[s % enrollmentsAll.length]?.paymentId;

      const steps: Array<{ event: string; path: string; includeCohort?: boolean; includePay?: boolean }> = [
        { event: 'LANDING_VIEW', path: '/' },
        { event: 'PROGRAM_VIEW', path: `/cursos/${cohort.id}`, includeCohort: true },
      ];
      if (s < 9) {
        steps.push({ event: 'CHECKOUT_STARTED', path: '/dashboard/checkout', includeCohort: true });
      }
      if (s < 7) {
        steps.push({ event: 'PAYMENT_METHOD_SELECTED', path: '/dashboard/checkout', includeCohort: true });
        steps.push({ event: 'CHECKOUT_CREATED', path: '/dashboard/checkout', includeCohort: true, includePay: true });
      }
      if (s < 5) {
        steps.push({ event: 'PAYMENT_COMPLETED', path: '/dashboard/checkout', includeCohort: true, includePay: true });
      } else if (s === 5) {
        steps.push({ event: 'VOUCHER_SUBMITTED', path: '/dashboard/checkout', includeCohort: true, includePay: true });
      } else if (s === 6) {
        steps.push({ event: 'CHECKOUT_FAILED', path: '/dashboard/checkout', includeCohort: true, includePay: true });
      } else if (s >= 9) {
        steps.push({ event: 'WHATSAPP_CLICK', path: '/', includeCohort: true });
      }

      for (let st = 0; st < steps.length; st++) {
        const step = steps[st];
        await prisma.conversionEvent.create({
          data: {
            sessionId,
            event: step.event,
            path: step.path,
            cohortId: step.includeCohort ? cohort.id : null,
            paymentId: step.includePay ? paymentId : null,
            metadata: { source: s % 2 === 0 ? 'organic' : 'meta_ads' } as Prisma.InputJsonValue,
            occurredAt: daysAgo(15 - s),
          },
        });
      }
    }
  }
  console.log('  ✅ Eventos de conversión del embudo comercial creados');

  // ───────────────────────────────────────────────────────────────────────────
  // 18. Audit Logs (15 registros de trazabilidad administrativa)
  // ───────────────────────────────────────────────────────────────────────────
  const existingAudits = await prisma.auditLog.count();
  if (existingAudits < 15) {
    const auditSeeds = [
      { action: 'UPDATE_SETTINGS', entity: 'PlatformSettings', entityId: existingSettings?.id, detail: 'Actualización de branding e identidad institucional' },
      { action: 'CREATE_COURSE', entity: 'Course', entityId: courses[0].id, detail: `Publicación de curso ${courses[0].code}` },
      { action: 'CREATE_COURSE', entity: 'Course', entityId: courses[1].id, detail: `Publicación de curso ${courses[1].code}` },
      { action: 'CREATE_COHORT', entity: 'Cohort', entityId: activeCohorts[0].cohort.id, detail: `Apertura de ${activeCohorts[0].cohort.name}` },
      { action: 'CREATE_COHORT', entity: 'Cohort', entityId: activeCohorts[2].cohort.id, detail: `Apertura de ${activeCohorts[2].cohort.name}` },
      { action: 'APPROVE_PAYMENT', entity: 'Payment', entityId: enrollmentsAll[0].paymentId, detail: 'Validación de comprobante y activación de matrícula' },
      { action: 'APPROVE_PAYMENT', entity: 'Payment', entityId: enrollmentsAll[1].paymentId, detail: 'Validación de pago en cuotas' },
      { action: 'ISSUE_CERTIFICATE', entity: 'Certificate', entityId: null, detail: 'Emisión de lote de certificados verificables 2026' },
      { action: 'CREATE_WORKER', entity: 'Worker', entityId: workers[0].worker.id, detail: 'Alta de ficha de personal docente' },
      { action: 'APPROVE_CONTRACT', entity: 'Contract', entityId: null, detail: 'Aprobación de contrato laboral firmado digitalmente' },
      { action: 'PROCESS_PAYROLL', entity: 'Payroll', entityId: null, detail: 'Cierre y pago de nómina periodo 2026-10' },
      { action: 'PUBLISH_ANNOUNCEMENT', entity: 'Announcement', entityId: null, detail: 'Publicación de banner promocional en Landing Page' },
      { action: 'UPDATE_PROSPECT', entity: 'Prospect', entityId: null, detail: 'Cambio de estado comercial a ENROLLED' },
      { action: 'RESOLVE_TICKET', entity: 'SupportTicket', entityId: null, detail: 'Resolución de ticket de soporte académico' },
      { action: 'CREATE_OPERATING_COST', entity: 'OperatingCost', entityId: null, detail: 'Registro de gastos operativos del periodo' },
    ];

    for (let i = 0; i < auditSeeds.length; i++) {
      const a = auditSeeds[i];
      await prisma.auditLog.create({
        data: {
          userId: i % 3 === 0 ? mainAdmin.id : rrhhUsers[0].user.id,
          action: a.action,
          entity: a.entity,
          entityId: a.entityId || undefined,
          newValue: { summary: a.detail } as Prisma.InputJsonValue,
          ipAddress: '127.0.0.1',
          userAgent: 'AcademiaVirtual-Seed/2026',
          createdAt: daysAgo(14 - Math.min(13, i)),
        },
      });
    }
  }
  console.log('  ✅ 15 registros de auditoría creados');

  console.log('\n🎉 Poblado completo finalizado exitosamente.');
  console.log(`🔑 Contraseña de usuarios demo (docentes, estudiantes, RRHH): ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error('❌ Error al poblar datos:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
