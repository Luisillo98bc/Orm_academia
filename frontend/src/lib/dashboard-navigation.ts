import {
  Award,
  BadgeCheck,
  BarChart3,
  BellRing,
  BookMarked,
  BriefcaseBusiness,
  CalendarCheck2,
  CalendarRange,
  ClipboardCheck,
  Compass,
  ContactRound,
  CreditCard,
  FileSearch,
  FileSignature,
  LayoutDashboard,
  ListTodo,
  Layers3,
  Library,
  LifeBuoy,
  Megaphone,
  MessageSquareText,
  MessagesSquare,
  Presentation,
  ReceiptText,
  ScrollText,
  ServerCog,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  UsersRound,
  WalletCards,
  Workflow,
} from "lucide-react";

export function dashboardLinks(role?: string) {
  const links = [{ name: "Inicio", href: "/dashboard", icon: LayoutDashboard }];

  if (role === "ADMIN") {
    links.push(
      { name: "Cursos", href: "/dashboard/courses", icon: BookMarked },
      { name: "Usuarios", href: "/dashboard/users", icon: UsersRound },
      { name: "Ediciones", href: "/dashboard/cohorts", icon: Layers3 },
      { name: "Calendario", href: "/dashboard/calendar", icon: CalendarRange },
      {
        name: "Matrículas",
        href: "/dashboard/rrhh/enrollments",
        icon: UserPlus,
      },
      {
        name: "Personal",
        href: "/dashboard/rrhh/workers",
        icon: BriefcaseBusiness,
      },
      { name: "Contratos", href: "/dashboard/rrhh/contracts", icon: FileSignature },
      { name: "Asistencia", href: "/dashboard/rrhh/attendance", icon: CalendarCheck2 },
      { name: "Nómina", href: "/dashboard/rrhh/payroll", icon: WalletCards },
      {
        name: "Mis contratos",
        href: "/dashboard/my-contracts",
        icon: ScrollText,
      },
      { name: "Pagos", href: "/dashboard/payments", icon: CreditCard },
      { name: "Certificados", href: "/dashboard/certificates", icon: Award },
      { name: "Mensajes", href: "/dashboard/messages", icon: MessageSquareText },
      { name: "Anuncios", href: "/dashboard/announcements", icon: Megaphone },
      { name: "Foros", href: "/dashboard/forums", icon: MessagesSquare },
      { name: "Reportes", href: "/dashboard/reports", icon: BarChart3 },
      { name: "Prospectos", href: "/dashboard/prospects", icon: ContactRound },
      { name: "Bandeja de Admisión", href: "/dashboard/admissions", icon: ListTodo },
      { name: "Auditoría", href: "/dashboard/audit", icon: FileSearch },
      { name: "Estado del sistema", href: "/dashboard/system", icon: ServerCog },
      { name: "Automatizaciones", href: "/dashboard/automations", icon: Workflow },
      { name: "Papelera", href: "/dashboard/trash", icon: Trash2 },
      { name: "Configuración", href: "/dashboard/settings", icon: SlidersHorizontal },
    );
  } else if (role === "DOCENTE") {
    links.push(
      { name: "Mis clases", href: "/dashboard/classes", icon: Presentation },
      { name: "Calendario", href: "/dashboard/calendar", icon: CalendarRange },
      {
        name: "Evaluaciones",
        href: "/dashboard/classes/evaluations",
        icon: ClipboardCheck,
      },
      { name: "Mensajes", href: "/dashboard/messages", icon: MessageSquareText },
      { name: "Foros", href: "/dashboard/forums", icon: MessagesSquare },
      {
        name: "Mis contratos",
        href: "/dashboard/my-contracts",
        icon: ScrollText,
      },
    );
  } else if (role === "ESTUDIANTE") {
    links.push(
      { name: "Catálogo", href: "/dashboard/catalog", icon: Compass },
      { name: "Mis cursos", href: "/dashboard/my-courses", icon: Library },
      { name: "Mis pagos", href: "/dashboard/my-payments", icon: ReceiptText },
      { name: "Calendario", href: "/dashboard/calendar", icon: CalendarRange },
      {
        name: "Mis certificados",
        href: "/dashboard/my-certificates",
        icon: BadgeCheck,
      },
      { name: "Mensajes", href: "/dashboard/messages", icon: MessageSquareText },
      { name: "Foros", href: "/dashboard/forums", icon: MessagesSquare },
    );
  } else if (role === "RRHH") {
    links.push(
      { name: "Personal", href: "/dashboard/rrhh/workers", icon: BriefcaseBusiness },
      { name: "Prospectos", href: "/dashboard/prospects", icon: ContactRound },
      { name: "Bandeja de Admisión", href: "/dashboard/admissions", icon: ListTodo },
      {
        name: "Matrículas",
        href: "/dashboard/rrhh/enrollments",
        icon: UserPlus,
      },
      { name: "Pagos", href: "/dashboard/payments", icon: CreditCard },
      { name: "Certificados", href: "/dashboard/certificates", icon: Award },
      { name: "Asistencia", href: "/dashboard/rrhh/attendance", icon: CalendarCheck2 },
      { name: "Nómina", href: "/dashboard/rrhh/payroll", icon: WalletCards },
      { name: "Contratos", href: "/dashboard/rrhh/contracts", icon: FileSignature },
      {
        name: "Mis contratos",
        href: "/dashboard/my-contracts",
        icon: ScrollText,
      },
    );
  }

  links.push({ name: "Notificaciones", href: "/dashboard/notifications", icon: BellRing });
  links.push({ name: "Soporte", href: "/dashboard/support", icon: LifeBuoy });
  return links;
}
