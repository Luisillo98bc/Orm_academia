---
name: VALECODE
description: Sistema visual institucional "Claustro Zafiro y Papiro" para VALECODE (ERP + LMS educativo) en OKLCH y HEX.
colors:
  primary: "#064883"
  primary-dark: "#63AAEC"
  cta-copper: "#9A490F"
  cta-copper-dark: "#EB9251"
  hero-sapphire: "#081F3C"
  hero-sapphire-dark: "#071629"
  hero-accent-gold: "#E5A243"
  canvas-limestone: "#F9F6F1"
  surface-ivory: "#FFFEFC"
  muted-limestone: "#F0ECE5"
  ink-sapphire: "#131B25"
  muted-slate-ink: "#4D5660"
  warm-border: "#D9D5CD"
  input-border: "#6C7783"
  input-border-dark: "#8294A9"
  interaction-surface: "#DFEAF5"
  interaction-surface-dark: "#253B55"
  interaction-foreground-dark: "#B8DAFF"
  success-bg: "#E0F3E4"
  success-fg: "#16522C"
  warning-bg: "#FCEED6"
  warning-fg: "#7A4C0D"
  error-bg: "#FFE7E6"
  error-fg: "#9C252A"
  info-bg: "#E1F0FE"
  info-fg: "#0E5083"
  dark-canvas: "#0E141C"
  dark-surface: "#1B2633"
  dark-popover: "#223042"
typography:
  display:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "3.35rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  body:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.94rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
rounded:
  sm: "8px"
  md: "10px"
  lg: "12px"
  card: "18px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#FEFDFC"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  button-enrollment:
    backgroundColor: "{colors.cta-copper}"
    textColor: "#FEFDFC"
    rounded: "{rounded.lg}"
    padding: "12px 32px"
  card-surface:
    backgroundColor: "{colors.surface-ivory}"
    textColor: "{colors.ink-sapphire}"
    rounded: "{rounded.card}"
    padding: "24px"
---

# Design System: VALECODE

> Dirección aprobada **Claustro Zafiro y Papiro**. Los colores del tema se definen en [globals.css](frontend/src/app/globals.css) con valores HEX y OKLCH.

## Overview

**Creative North Star: "Claustro Zafiro y Papiro"**

VALECODE adopta una identidad universitaria contemporánea de alta legibilidad: azul zafiro profundo para autoridad académica, acento cobre sobrio reservado para conversiones de matrícula y una escala neutra de piedra caliza cálida en modo claro junto a pizarra nocturna en modo oscuro para soportar jornadas largas de estudio y operación administrativa.

**Key Characteristics:**
- Jerarquía institucional serena: zafiro académico para navegación y acción primaria; cobre cálido exclusivo para matrícula (`--enrollment`) y énfasis puntual.
- Caliza cálida en modo claro y pizarra nocturna en modo oscuro.
- Estados semánticos unificados (`--success`, `--warning`, `--error-surface`, `--info`) acompañados siempre de texto e ícono para accesibilidad ante daltonismo.

## Paleta vigente

La página pública y el campus comparten los colores definidos en `:root` para el modo claro y en `.dark` para el oscuro. La tabla usa equivalentes HEX para facilitar la comparación. El cobre de matrícula se expresa en OKLCH en el CSS.

| Uso | Variable CSS | Claro | Oscuro |
| --- | --- | --- | --- |
| Fondo de página | `--background` | `#F9F6F1` | `#0E141C` |
| Fondo de tarjetas | `--card` | `#FFFEFC` | `#1B2633` |
| Texto principal | `--foreground` | `#131B25` | `#EDF2F8` |
| Botones principales y enlaces | `--primary` | `#064883` | `#63AAEC` |
| Fondo de portada | `--hero-ink` | `#081F3C` | `#071629` |
| Botones de matrícula | `--enrollment` | `#9A490F` | `#EB9251` |
| Acento dorado de portada | `--hero-accent` | `#E5A243` | `#E5A243` |
| Selección y resaltado | `--accent` | `#DFEAF5` | `#253B55` |

Para cambiar el tema se modifican las variables de ambos modos en el CSS. El campo **Color principal** de **Configuración institucional → Institución** controla la vista previa de identidad. El color de los certificados se configura en la pestaña **Certificados**.

### Primary
- **Zafiro institucional** para navegación activa, botones principales, enlaces y progreso académico. El texto de los botones usa `--primary-foreground`, con `#FEFDFC` en modo claro y `#081F3C` en oscuro.

### Secondary
- **Cobre editorial** para matrícula. El CSS usa `oklch(50% 0.125 50)` en claro y `oklch(74% 0.135 55)` en oscuro. El texto usa `--enrollment-foreground`.
- **Acento de interacción** para selección y resaltado. Se combina con `--accent-foreground` en navegación, pestañas y controles.
- **Zafiro nocturno** para la portada pública y la navegación del campus.

### Semantic
- **Success (`--success` / `--success-foreground`)**: `ACTIVE`, `ENROLLED`, pagos aprobados (`COMPLETED`), asistencia `PRESENT`, notas aprobatorias (`7.95:1` claro / `8.57:1` oscuro).
- **Warning (`--warning` / `--warning-foreground`)**: `PENDING_PAYMENT`, `CONTACTED`, `LATE`, alertas por vencer (`6.37:1` claro / `8.91:1` oscuro).
- **Error (`--error-surface` / `--error-text` y `--destructive`)**: `SUSPENDED`, `REJECTED`, `ABSENT`, reservas vencidas (`6.57:1` claro / `7.89:1` oscuro).
- **Info (`--info` / `--info-foreground`)**: `NEW`, `INTERESTED`, curso `COMPLETED`, `EXCUSED` / `JUSTIFIED` (`7.26:1` claro / `8.11:1` oscuro).

### Neutral
- **Papiro y Caliza (`canvas-limestone` / `surface-ivory` / `muted-limestone`)**: fondos de descanso visual y separación estructural sin brillo clínico.
- **Pizarra Nocturna (`dark-canvas` / `dark-surface`)**: capas oscuras diferenciadas para lienzo, tarjeta y popover.

### Named Rules
**The Token-First Rule.** Toda superficie, texto y estado debe consumir los tokens CSS semánticos (`primary`, `cta`, `success`, `warning`, `destructive`, `info`, `muted`) y jamás clases crudas de Tailwind (`slate-*`, `emerald-*`, `amber-*`, `red-*`).
**The Non-Color Cue Rule.** Ningún estado de matrícula, CRM, pago o asistencia puede depender únicamente del color; siempre incluye etiqueta textual explícita e ícono (`StatusBadge`).

## Typography

**Display Font:** `ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` (`cv11`, `ss01`)
**Body Font:** Igual familia sans del sistema con antialiasing y `tabular-nums` en tablas, temporizadores, KPIs y montos (`S/`).
**Label/Mono Font:** Fuente monoespaciada del sistema exclusivamente para códigos de cohorte, operaciones de pago y contadores de tiempo.

### Hierarchy
- **Display** (`700`, hasta `3.35rem`, `line-height: 1.05`, tracking `-0.03em`): titular principal del hero público.
- **Headline** (`600`, `1.875rem`–`2.25rem`, `line-height: 1.15`): títulos de sección pública y encabezados principales de módulo.
- **Title** (`600`, `1.25rem`, `line-height: 1.25`): títulos de tarjeta (`CardTitle`) y paneles administrativos.
- **Body** (`400`, `0.94rem`, `line-height: 1.6`): párrafos, descripciones y contenido de lectura.
- **Label** (`600`, `0.75rem`, tracking `0.035em`–`0.12em`): encabezados de tabla y etiquetas de estado.

## Layout

- **Landing pública (`Persuade`):** ancho máximo `86rem`–`90rem`, secciones espaciadas (`py-20` / `lg:py-24`) alternando lienzo caliza con tarjetas marfil limpias sin tarjetas anidadas.
- **Campus y ERP (`Operate`):** shell fijo `h-dvh` con sidebar en zafiro nocturno (`--hero-ink`), topbar `h-16` y área de trabajo hasta `1400px` con lectura priorizada (`KPIs` -> `Requiere atención` -> `WorkspaceTabs`).

## Elevation & Depth

Combinación controlada de borde `1px` (`--border`) con sombra elevada sutil en tinte zafiro (`--shadow-raised`) para tarjetas, popovers y modales; filas tabulares e ítems internos planos divididos por líneas limpias (`border-border/50`).

## Shapes

- **Botones e inputs:** `12px` (`rounded-xl`) y `8px` (`rounded-lg`) en tamaño compacto.
- **Tarjetas y paneles:** `16px`–`18px` (`rounded-[1.15rem]`, `rounded-2xl`).
- **Badges de estado:** píldoras (`9999px`) con ícono `12px` + etiqueta breve.

## Components

### Buttons
- **Primary:** `--primary` con texto `--primary-foreground`, transición `150ms` con `active:scale-[0.97]`.
- **Enrollment CTA:** `--enrollment` con texto `--enrollment-foreground` garantizando `>= 6.2:1` en claro y oscuro.

### StatusBadge
- **Variantes:** `success`, `warning`, `error`, `info`, `neutral`.
- **Estructura:** fondo semántico + texto de alto contraste + borde sutil + ícono Lucide por defecto o personalizado.

### Cards / Containers
- **Surface:** fondo `--card` con borde `--border` y elevación `--shadow-raised`; vistas previas de certificados imprimibles conservan papel claro (`#FEFDFA`) independientemente del tema activo.

## Do's and Don'ts

### Do:
- **Do** usar `text-primary-foreground` sobre `bg-primary` y `text-[var(--enrollment-foreground)]` sobre `bg-[var(--enrollment)]` (nunca `text-white` fijo en botones claros en modo oscuro).
- **Do** usar `StatusBadge` o tokens `--success`, `--warning`, `--error-surface`, `--info` acompañados de ícono.
- **Do** mantener tintes cálidos caliza en claro y azul noche en oscuro en cualquier superficie imprimible o modal.

### Don't:
- **Don't** introducir `slate-*`, `gray-*` o tintes fríos sobre fondos papiro cálido.
- **Don't** colocar texto gris (`text-muted-foreground`) directamente sobre superficies fuertemente coloreadas.
- **Don't** usar barras laterales (`border-l-4`) sobre cajas redondeadas ni repetir badges sin ícono.
