---
name: VALTEKIA ACADEMY
description: Sistema visual institucional "Obsidian & Signal" para VALTEKIA ACADEMY (ERP + LMS educativo) derivado directamente del logo hexagonal (#0C1424 y #FC4C00).
colors:
  primary: "#0C1424"
  primary-dark: "#F4F7FB"
  signal-orange: "#FC4C00"
  cta-enrollment: "#D93F00"
  cta-enrollment-hover: "#BF3700"
  hero-obsidian: "#0C1424"
  hero-obsidian-dark: "#070C17"
  hero-accent-signal: "#FF6B2B"
  canvas-mist: "#F7F9FC"
  surface-white: "#FFFFFF"
  muted-mist: "#EEF2F7"
  ink-obsidian: "#0C1424"
  muted-slate: "#475569"
  border-hairline: "#DCE3EE"
  input-border: "#94A3B8"
  input-border-dark: "#3B4F70"
  interaction-surface: "#E9EFF7"
  interaction-surface-dark: "#182640"
  dark-canvas: "#070C17"
  dark-surface: "#0E1626"
  dark-popover: "#142036"
typography:
  display:
    fontFamily: "Bricolage Grotesque, Plus Jakarta Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.35rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Plus Jakarta Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.94rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
rounded:
  sm: "8px"
  md: "10px"
  lg: "12px"
  card: "16px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#FFFFFF"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  button-enrollment:
    backgroundColor: "{colors.cta-enrollment}"
    textColor: "#FFFFFF"
    rounded: "{rounded.lg}"
    padding: "12px 32px"
  card-surface:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.card}"
    padding: "24px"
---

# Design System: VALTEKIA ACADEMY

> Dirección aprobada **Obsidian & Signal**. Los tokens de color se definen en [globals.css](frontend/src/app/globals.css) con soporte completo en modo claro y modo oscuro (WCAG 2.1 AA).

## Overview

**Creative North Star: "Obsidian & Signal — Arquitectura Técnica de Precisión"**

VALTEKIA ACADEMY adopta una identidad de academia tecnológica e ingeniería de precisión derivada directamente de su logo hexagonal: **Obsidian Tech Navy (`#0C1424`)** para autoridad estructural y navegación, **Valtekia Signal Orange (`#FC4C00` / `#D93F00` AA)** reservado con disciplina para acciones clave de conversión e indicadores activos, y neutros ópticos fríos (`#F7F9FC` / `#FFFFFF` en claro; `#070C17` / `#0E1626` en oscuro) diseñados para jornadas largas de estudio y operación ERP.

## Paleta vigente

| Uso | Variable CSS | Claro | Oscuro |
| --- | --- | --- | --- |
| Fondo de página | `--background` | `#F7F9FC` | `#070C17` |
| Fondo de tarjetas | `--card` | `#FFFFFF` | `#0E1626` |
| Texto principal | `--foreground` | `#0C1424` | `#F4F7FB` |
| Botones estructurales | `--primary` | `#0C1424` | `#F4F7FB` |
| Fondo de portada y sidebar | `--hero-ink` | `#0C1424` | `#070C17` |
| Botones de matrícula (AA) | `--enrollment` | `#D93F00` | `#D93F00` |
| Señal técnica (barras, puntos, progreso) | `--signal` | `#FC4C00` | `#FF6B2B` |
| Acento sobre fondo oscuro | `--hero-accent` | `#FF6B2B` | `#FF6B2B` |
| Bordes hairline | `--border` | `#DCE3EE` | `#1F2D45` |

## Reglas clave

- **The Token-First Rule:** toda superficie, texto y estado consume tokens semánticos (`primary`, `cta`, `signal`, `success`, `warning`, `destructive`, `info`, `muted`) sin clases crudas de Tailwind (`slate-*`, `amber-*`, `emerald-*`).
- **The Non-Color Cue Rule:** todo estado académico, financiero o CRM combina color semántico con etiqueta textual e ícono.
- **Ceremonial Diploma Exception:** los certificados verificables por QR conservan su estética de diploma ceremonial en papel papiro claro (`#FAF7F0`) con sello dorado e ícono oscuro de VALTEKIA ACADEMY independientemente del tema activo.
