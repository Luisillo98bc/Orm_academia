"use client";

import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { Toaster } from "sonner";
import styles from "./academy-toaster.module.css";

const topOffset = "calc(4.75rem + env(safe-area-inset-top))";
const mobileGutter = "max(0.875rem, env(safe-area-inset-left), env(safe-area-inset-right))";

export function AcademyToaster() {
  return (
    <Toaster
      className={styles.container}
      containerAriaLabel="Avisos del sistema"
      position="top-right"
      offset={{ top: topOffset, right: "max(1.5rem, env(safe-area-inset-right))" }}
      mobileOffset={{ top: topOffset, left: mobileGutter, right: mobileGutter }}
      closeButton
      toastOptions={{
        className: styles.toast,
        closeButtonAriaLabel: "Cerrar aviso",
      }}
      icons={{
        success: <CheckCircle2 aria-hidden="true" />,
        info: <Info aria-hidden="true" />,
        warning: <AlertTriangle aria-hidden="true" />,
        error: <XCircle aria-hidden="true" />,
        close: <X aria-hidden="true" />,
      }}
    />
  );
}
