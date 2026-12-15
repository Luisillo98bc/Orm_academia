"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { TransferAccount } from "@/types/domain";

export function TransferAccountDetails({ method, account }: { method: "YAPE" | "PLIN"; account?: TransferAccount | null }) {
  const label = method === "YAPE" ? "Yape" : "Plin";
  if (!account) {
    return <p className="text-sm text-muted-foreground">Pide a Admisión el número y el titular de {label} antes de transferir.</p>;
  }

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(account.number);
      toast.success("Número copiado");
    } catch {
      toast.error("Selecciona y copia el número manualmente");
    }
  };

  return (
    <dl className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Número de {label}</dt>
        <dd className="font-semibold tabular-nums text-foreground">{account.number}</dd>
        <dd>
          <Button type="button" variant="outline" size="sm" onClick={copyNumber}><Copy className="size-4" aria-hidden="true" /> Copiar número</Button>
        </dd>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Titular</dt>
        <dd className="font-semibold text-foreground">{account.holder}</dd>
      </div>
    </dl>
  );
}
