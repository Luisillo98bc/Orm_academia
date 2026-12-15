"use client";

import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";

import type { Contract, Payroll, Worker } from "@/types/domain";
import { formatMoney } from "@/lib/money";

import { useState, useEffect, useEffectEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import { downloadApiFile, fetchApi, getErrorMessage } from "@/lib/api";
import {
  Loader2,
  ArrowLeft,
  UserCircle2,
  Briefcase,
  Calendar,
  DollarSign,
  FileText,
  Mail,
  Phone,
  Plus,
  Building,
  Download,
  Pencil,
  Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function WorkerDetailPage() {
  const params = useParams();
  const router = useRouter();
  const workerId = params.id as string;

  const [loading, setLoading] = useState(true);
  const [worker, setWorker] = useState<Worker | null>(null);
  const [activeTab, setActiveTab] = useState<
    "perfil" | "contratos" | "nominas"
  >("perfil");
  const [showContractForm, setShowContractForm] = useState(false);
  const [editingWorker, setEditingWorker] = useState(false);
  const [savingWorker, setSavingWorker] = useState(false);
  const [workerForm, setWorkerForm] = useState({
    department: "",
    position: "",
    baseSalary: "",
    status: "ACTIVE",
    personalPhone: "",
  });

  // Contract form state
  const [creatingContract, setCreatingContract] = useState(false);
  const [contractData, setContractData] = useState({
    type: "FIXED_TERM",
    startDate: "",
    endDate: "",
    agreedSalary: "",
    observations: "",
  });

  const loadWorker = async () => {
    setLoading(true);
    try {
      const data = await fetchApi(`/rrhh/workers/${workerId}`);
      setWorker(data);
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadWorkerEffect = useEffectEvent(loadWorker);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadWorkerEffect();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [workerId]);

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingContract(true);
    try {
      await fetchApi(`/rrhh/workers/${workerId}/contracts`, {
        method: "POST",
        body: JSON.stringify(contractData),
      });
      setShowContractForm(false);
      setContractData({
        type: "FIXED_TERM",
        startDate: "",
        endDate: "",
        agreedSalary: "",
        observations: "",
      });
      await loadWorker();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Error al crear contrato"));
    } finally {
      setCreatingContract(false);
    }
  };

  const handleStartEditWorker = () => {
    if (!worker) return;
    setWorkerForm({
      department: worker.department || "",
      position: worker.position || "",
      baseSalary: String(worker.baseSalary ?? ""),
      status: worker.status || "ACTIVE",
      personalPhone: worker.personalPhone || "",
    });
    setEditingWorker(true);
  };

  const handleSaveWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWorker(true);
    try {
      const updated = await fetchApi(`/rrhh/workers/${workerId}`, {
        method: "PATCH",
        body: JSON.stringify({
          department: workerForm.department.trim(),
          position: workerForm.position.trim(),
          baseSalary: workerForm.baseSalary.trim(),
          status: workerForm.status,
          personalPhone: workerForm.personalPhone.trim() || null,
        }),
      });
      setWorker(updated);
      setEditingWorker(false);
      toast.success("Ficha laboral actualizada correctamente");
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "No se pudo actualizar la ficha laboral"));
    } finally {
      setSavingWorker(false);
    }
  };

  const handleSendContract = async (contractId: string) => {
    try {
      await fetchApi(`/rrhh/contracts/${contractId}/send`, { method: "POST" });
      await loadWorker();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, "Error al enviar contrato"));
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-muted-foreground animate-pulse">
          Cargando perfil del trabajador...
        </p>
      </div>
    );
  }

  if (!worker) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <p className="text-muted-foreground">Trabajador no encontrado.</p>
        <Button
          onClick={() => router.push("/dashboard/rrhh/workers")}
          variant="outline"
        >
          Volver a la lista
        </Button>
      </div>
    );
  }

  const workerStatusTone: Record<string, StatusTone> = {
    ACTIVE: "success", INACTIVE: "error", VACATION: "info", LEAVE: "info",
  };

  const getStatusLabel = (status: string) => {
    if (status === "ACTIVE") return "Activo";
    if (status === "INACTIVE") return "Inactivo";
    if (status === "VACATION") return "Vacaciones";
    if (status === "LEAVE") return "Permiso";
    return status;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-6 border-b border-border/50">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push("/dashboard/rrhh/workers")}
            className="shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-4 min-w-0">
            <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center text-lg font-bold shrink-0">
              {worker.user?.firstName?.[0]}
              {worker.user?.lastName?.[0]}
            </div>
            <div className="min-w-0">
              <h2 className="text-2xl font-bold tracking-tight flex flex-wrap items-center gap-3">
                {worker.user?.firstName} {worker.user?.lastName}
                <StatusBadge tone={workerStatusTone[worker.status] ?? "neutral"}>{getStatusLabel(worker.status)}</StatusBadge>
              </h2>
              <p className="text-sm text-muted-foreground">
                {worker.position} en {worker.department}
              </p>
            </div>
          </div>
        </div>
        {!editingWorker && (
          <Button variant="outline" size="sm" className="gap-2" onClick={handleStartEditWorker}>
            <Pencil className="h-4 w-4" />
            Editar ficha laboral
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-border/50">
        <button
          onClick={() => setActiveTab("perfil")}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "perfil"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Perfil y Datos
        </button>
        <button
          onClick={() => setActiveTab("contratos")}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "contratos"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Contratos ({worker.contracts?.length || 0})
        </button>
        <button
          onClick={() => setActiveTab("nominas")}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "nominas"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Historial Nóminas
        </button>
      </div>

      {/* Tab Content: Perfil */}
      {activeTab === "perfil" && (
        <div className="space-y-6">
          {editingWorker && (
            <form onSubmit={handleSaveWorker} className="bg-card border border-primary/25 rounded-xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-semibold flex items-center gap-2">
                  <Pencil className="h-4 w-4 text-primary" />
                  Actualizar ficha laboral
                </h3>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="worker-department">Departamento</Label>
                  <Input
                    id="worker-department"
                    required
                    value={workerForm.department}
                    onChange={(e) => setWorkerForm((prev) => ({ ...prev, department: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="worker-position">Cargo</Label>
                  <Input
                    id="worker-position"
                    required
                    value={workerForm.position}
                    onChange={(e) => setWorkerForm((prev) => ({ ...prev, position: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="worker-salary">Salario Base (S/)</Label>
                  <Input
                    id="worker-salary"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={workerForm.baseSalary}
                    onChange={(e) => setWorkerForm((prev) => ({ ...prev, baseSalary: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="worker-status">Estado</Label>
                  <select
                    id="worker-status"
                    value={workerForm.status}
                    onChange={(e) => setWorkerForm((prev) => ({ ...prev, status: e.target.value }))}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                  >
                    <option value="ACTIVE">Activo</option>
                    <option value="VACATION">Vacaciones</option>
                    <option value="LEAVE">Permiso</option>
                    <option value="INACTIVE">Inactivo</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="worker-phone">Teléfono personal</Label>
                  <Input
                    id="worker-phone"
                    value={workerForm.personalPhone}
                    onChange={(e) => setWorkerForm((prev) => ({ ...prev, personalPhone: e.target.value }))}
                    placeholder="Opcional"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" disabled={savingWorker} onClick={() => setEditingWorker(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={savingWorker}>
                  {savingWorker ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Guardar cambios
                </Button>
              </div>
            </form>
          )}
          <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-card border border-border/50 rounded-xl p-6 shadow-sm space-y-6">
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <UserCircle2 className="h-5 w-5 text-primary" />
              Datos Personales
            </h3>
            <div className="space-y-4">
              <div className="grid grid-cols-3 items-center gap-4">
                <span className="text-sm text-muted-foreground flex items-center gap-2">
                  <Mail className="h-4 w-4" /> Email
                </span>
                <span className="col-span-2 font-medium">
                  {worker.user?.email}
                </span>
              </div>
              <div className="grid grid-cols-3 items-center gap-4">
                <span className="text-sm text-muted-foreground flex items-center gap-2">
                  <FileText className="h-4 w-4" /> DNI
                </span>
                <span className="col-span-2 font-medium">{worker.dni}</span>
              </div>
              <div className="grid grid-cols-3 items-center gap-4">
                <span className="text-sm text-muted-foreground flex items-center gap-2">
                  <Phone className="h-4 w-4" /> Teléfono
                </span>
                <span className="col-span-2 font-medium">
                  {worker.personalPhone || "No registrado"}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-card border border-border/50 rounded-xl p-6 shadow-sm space-y-6">
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-primary" />
              Datos Laborales
            </h3>
            <div className="space-y-4">
              <div className="grid grid-cols-3 items-center gap-4">
                <span className="text-sm text-muted-foreground flex items-center gap-2">
                  <Building className="h-4 w-4" /> Departamento
                </span>
                <span className="col-span-2 font-medium">
                  {worker.department}
                </span>
              </div>
              <div className="grid grid-cols-3 items-center gap-4">
                <span className="text-sm text-muted-foreground flex items-center gap-2">
                  <Briefcase className="h-4 w-4" /> Cargo
                </span>
                <span className="col-span-2 font-medium">
                  {worker.position}
                </span>
              </div>
              <div className="grid grid-cols-3 items-center gap-4">
                <span className="text-sm text-muted-foreground flex items-center gap-2">
                  <Calendar className="h-4 w-4" /> Fecha Contrato
                </span>
                <span className="col-span-2 font-medium">
                  {new Date(worker.hireDate).toLocaleDateString("es-ES")}
                </span>
              </div>
              <div className="grid grid-cols-3 items-center gap-4">
                <span className="text-sm text-muted-foreground flex items-center gap-2">
                  <DollarSign className="h-4 w-4" /> Salario Base
                </span>
                <span className="col-span-2 font-medium">
                  S/ {formatMoney(worker.baseSalary)}
                </span>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Tab Content: Contratos */}
      {activeTab === "contratos" && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-semibold">Historial de Contratos</h3>
            <Button
              onClick={() => setShowContractForm(!showContractForm)}
              className="gap-2"
            >
              <Plus className="h-4 w-4" /> Nuevo Contrato
            </Button>
          </div>

          {showContractForm && (
            <form
              onSubmit={handleCreateContract}
              className="bg-muted/30 p-6 rounded-xl border border-border/50 space-y-4"
            >
              <h4 className="font-medium flex items-center gap-2 mb-4">
                <FileText className="h-4 w-4 text-primary" /> Añadir Contrato
              </h4>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label>Tipo de Contrato</Label>
                  <select
                    className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    value={contractData.type}
                    onChange={(e) =>
                      setContractData({ ...contractData, type: e.target.value })
                    }
                    required
                  >
                    <option value="INDEFINITE">Indefinido</option>
                    <option value="FIXED_TERM">Plazo Fijo</option>
                    <option value="INTERNSHIP">Prácticas</option>
                    <option value="FREELANCE">Honorarios / Recibo</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Salario Acordado (S/)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    required
                    value={contractData.agreedSalary}
                    onChange={(e) =>
                      setContractData({
                        ...contractData,
                        agreedSalary: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Fecha de Inicio</Label>
                  <Input
                    type="date"
                    required
                    value={contractData.startDate}
                    onChange={(e) =>
                      setContractData({
                        ...contractData,
                        startDate: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Fecha de Fin (Opcional)</Label>
                  <Input
                    type="date"
                    value={contractData.endDate}
                    onChange={(e) =>
                      setContractData({
                        ...contractData,
                        endDate: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <Label>Observaciones</Label>
                  <Input
                    value={contractData.observations}
                    onChange={(e) =>
                      setContractData({
                        ...contractData,
                        observations: e.target.value,
                      })
                    }
                    placeholder="Detalles adicionales..."
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowContractForm(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={creatingContract}
                  className="gap-2"
                >
                  {creatingContract && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Guardar Contrato
                </Button>
              </div>
            </form>
          )}

          <div className="space-y-4">
            {(worker.contracts?.length ?? 0) > 0 ? (
              worker.contracts?.map((contract: Contract, index: number) => (
                <div
                  key={contract.id}
                  className="bg-card border border-border/50 rounded-xl p-5 flex flex-col md:flex-row gap-4 justify-between md:items-center"
                >
                  <div className="flex items-center gap-4">
                    <div className="h-10 w-10 bg-primary/10 rounded-full flex items-center justify-center shrink-0">
                      <FileText className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-semibold">
                          {contract.type === "INDEFINITE" &&
                            "Contrato Indefinido"}
                          {contract.type === "FIXED_TERM" &&
                            "Contrato a Plazo Fijo"}
                          {contract.type === "INTERNSHIP" &&
                            "Convenio de Prácticas"}
                          {contract.type === "FREELANCE" &&
                            "Locación de Servicios"}
                        </h4>
                        {contract.isActive && index === 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-success text-success-foreground">
                            VIGENTE
                          </span>
                        )}
                        {!contract.isActive && contract.status && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-warning text-warning-foreground">
                            {contract.status === "SENT"
                              ? "PENDIENTE DE FIRMA"
                              : contract.status === "SIGNED"
                                ? "FIRMADO"
                                : contract.status === "APPROVED"
                                  ? "APROBADO"
                                  : contract.status}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground mt-0.5 flex items-center gap-2">
                        <span>
                          Inicio:{" "}
                          {new Date(contract.startDate).toLocaleDateString(
                            "es-ES",
                          )}
                        </span>
                        {contract.endDate && (
                          <>
                            <span>→</span>
                            <span>
                              Fin:{" "}
                              {new Date(contract.endDate).toLocaleDateString(
                                "es-ES",
                              )}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="text-right md:text-left flex flex-col items-end md:items-start">
                    <span className="text-sm text-muted-foreground">
                      Sueldo Acordado
                    </span>
                    <span className="font-bold text-lg">
                      S/ {formatMoney(contract.agreedSalary)}
                    </span>
                    <div className="mt-2 flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1"
                        onClick={() =>
                          void downloadApiFile(
                            `/rrhh/contracts/${contract.id}/pdf`,
                            `contrato-${contract.id}.pdf`,
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" /> PDF
                      </Button>
                      {(contract.status === "DRAFT" ||
                        contract.status === "REJECTED") && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1"
                          onClick={() => void handleSendContract(contract.id)}
                        >
                          <Send className="h-3.5 w-3.5" /> Enviar
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center p-8 border border-dashed rounded-xl text-muted-foreground">
                No hay contratos registrados para este trabajador.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab Content: Nóminas */}
      {activeTab === "nominas" && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">
            Historial de Nóminas Pagadas
          </h3>
          {(worker.payrolls?.length ?? 0) > 0 ? (
            <div className="rounded-xl border border-border/50 overflow-hidden">
              <table data-mobile-records className="w-full text-sm">
                <thead className="bg-muted/50 border-b border-border/50">
                  <tr className="text-left">
                    <th className="px-4 py-3 font-medium">Período</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium">Fecha de Pago</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Total Pagado
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {worker.payrolls?.map((payroll: Payroll) => (
                    <tr
                      key={payroll.id}
                      className="bg-card hover:bg-muted/30 transition-colors"
                    >
                      <td data-label="Período" className="px-4 py-3 font-medium">
                        {payroll.period}
                      </td>
                      <td data-label="Estado" className="px-4 py-3">
                        <StatusBadge tone={payroll.status === "PAID" ? "success" : "warning"}>
                          {payroll.status === "PAID" ? "Pagado" : "Pendiente"}
                        </StatusBadge>
                      </td>
                      <td data-label="Fecha de Pago" className="px-4 py-3 text-muted-foreground">
                        {payroll.paymentDate
                          ? new Date(payroll.paymentDate).toLocaleDateString(
                              "es-ES",
                            )
                          : "-"}
                      </td>
                      <td data-label="Total Pagado" className="px-4 py-3 text-right font-mono font-medium">
                        S/ {formatMoney(payroll.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center p-8 border border-dashed rounded-xl text-muted-foreground">
              El trabajador no tiene un historial de nóminas.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
