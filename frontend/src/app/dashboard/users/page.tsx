"use client";

import { QueryState } from "@/components/dashboard/query-state";

import type { Role, User } from "@/types/domain";

import { useState, useEffect, useEffectEvent } from "react";
import { fetchApi, getErrorMessage } from "@/lib/api";
import { subscribeLiveSync } from "@/lib/live-sync";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Loader2, AlertCircle, PlusCircle, Mail, UserCircle, Pencil, Trash2, X, CheckCircle2 } from "lucide-react";
import { CreateUserModal } from "@/components/admin/create-user-modal";
import { PageHeader } from "@/components/dashboard/page-header";
import { useConfirm } from "@/components/confirm-provider";
import { TablePagination } from "@/components/dashboard/table-pagination";
import { SummaryStrip } from "@/components/dashboard/workspace-tabs";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { UserRecord } from "@/components/admin/user-record";

export default function UsersPage() {
  const { user } = useAuth();
  const confirmAction = useConfirm();
  const [usersList, setUsersList] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [filterRole, setFilterRole] = useState("");
  const [search, setSearch] = useState("");
  const [record, setRecord] = useState<User | null>(null);
  const [editing, setEditing] = useState<User | null>(null);
  const [editForm, setEditForm] = useState<{ firstName: string, lastName: string, email: string, roles: string[] }>({ firstName: "", lastName: "", email: "", roles: [] });
  const [editLoading, setEditLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;

  const loadUsers = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(pageSize) });
      if (filterRole) params.set("role", filterRole);
      if (search.trim()) params.set("search", search.trim());
      const response = await fetchApi(`/users?${params.toString()}`);
      setUsersList(response?.data || []);
      setTotal(response?.pagination?.total || 0);
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Error al cargar los usuarios"));
    } finally {
      setLoading(false);
    }
  };

    const loadUsersEffect = useEffectEvent(loadUsers);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      loadUsersEffect();
    }, 250);
    const unsubscribe = subscribeLiveSync(() => {
      void loadUsersEffect();
    });
    return () => {
      window.clearTimeout(timeoutId);
      unsubscribe();
    };
  }, [filterRole, page, search]);

  const handleEdit = (u: User) => {
    setEditing(u);
    setEditForm({ 
      firstName: u.firstName, 
      lastName: u.lastName, 
      email: u.email,
      roles: (u.roles || []).map((r: string | Role) => typeof r === 'string' ? r : r.name)
    });
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    setEditLoading(true);
    try {
      await fetchApi(`/users/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify(editForm),
      });
      setSuccess("Usuario actualizado correctamente");
      setEditing(null);
      loadUsers();
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Error al actualizar"));
    } finally {
      setEditLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await confirmAction({ title: "Eliminar usuario", description: "El usuario perderá el acceso y será enviado a la papelera para revisión administrativa.", confirmLabel: "Eliminar usuario" }))) return;
    try {
      await fetchApi(`/users/${id}`, { method: "DELETE" });
      setSuccess("Usuario eliminado correctamente");
      loadUsers();
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Error al eliminar"));
    }
  };

  const handleToggleActive = async (u: User) => {
    try {
      await fetchApi(`/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      setSuccess(`Usuario ${u.isActive ? "desactivado" : "activado"} correctamente`);
      loadUsers();
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Error al cambiar estado"));
    }
  };

  if (!user || !user.roles?.includes("ADMIN")) {
    return <div className="p-8 text-center text-destructive font-bold">Acceso Denegado</div>;
  }

  return (
    <div className="space-y-6">
      <QueryState onChange={params => {
        const userId = params.get("user");
        const email = params.get("search");
        if (!userId) return;
        if (email) {
          setSearch(email);
          setFilterRole("");
          setPage(1);
        }
        const endpoint = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId)
          ? `/users/${encodeURIComponent(userId)}`
          : email
            ? `/users?${new URLSearchParams({ search: email, limit: "20" })}`
            : null;
        if (!endpoint) return;
        void fetchApi(endpoint).then((response: User | { data: User[] }) => {
          const match = "data" in response ? response.data.find(entry => entry.id === userId) : response;
          if (match && new URLSearchParams(window.location.search).get("user") === userId) {
            if (!email && match.email) {
              setSearch(match.email);
              setFilterRole("");
              setPage(1);
            }
            setRecord(match);
          }
        }).catch(error => setError(getErrorMessage(error, "No se pudo abrir la ficha del usuario")));
      }} />
      <PageHeader eyebrow="Acceso y roles" title="Directorio de usuarios" description="Gestiona docentes, estudiantes y administradores desde un directorio centralizado." actions={<Button onClick={() => setIsModalOpen(true)} className="gap-2">
          <PlusCircle className="h-4 w-4" /> Registrar Usuario
        </Button>} />

      <SummaryStrip items={[{ label: "Usuarios encontrados", value: total, detail: filterRole ? `Rol ${filterRole}` : "Todos los roles" }, { label: "Activos en esta página", value: usersList.filter(u => u.isActive).length }, { label: "Inactivos en esta página", value: usersList.filter(u => !u.isActive).length }]} />
      <div className="workspace-toolbar">
        <label className="min-w-48 flex-1">Buscar en el directorio<Input value={search} maxLength={150} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Nombre, correo, DNI o teléfono" /></label>
      <div className="flex flex-wrap gap-2" aria-label="Filtrar usuarios por rol">
        {["", "ADMIN", "DOCENTE", "ESTUDIANTE", "RRHH"].map((r) => (
          <Button key={r} variant={filterRole === r ? "default" : "outline"} size="sm" onClick={() => { setFilterRole(r); setPage(1); }} className="rounded-full">
            {({ "": "Todos", ADMIN: "Administradores", DOCENTE: "Docentes", ESTUDIANTE: "Estudiantes", RRHH: "Recursos humanos" } as Record<string, string>)[r]}
          </Button>
        ))}
      </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-[var(--error-text)]/20 bg-[var(--error-surface)] p-4 text-[var(--error-text)]">
          <AlertCircle className="h-5 w-5" />
          <p>{error}</p>
          <button onClick={() => setError("")} aria-label="Cerrar error" className="ml-auto"><X className="h-4 w-4" /></button>
        </div>
      )}

      {success && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-[var(--success-foreground)]/20 bg-[var(--success)] p-4 text-[var(--success-foreground)]">
          <CheckCircle2 className="h-5 w-5" />
          <p>{success}</p>
          <button onClick={() => setSuccess("")} aria-label="Cerrar aviso" className="ml-auto"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="bg-card rounded-xl border border-border/50 overflow-x-auto">
        {loading ? (
          <div role="status" aria-label="Cargando usuarios" aria-busy="true">
            <span className="sr-only">Cargando usuarios</span>
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-muted/50 border-b border-border/50">
                <tr>
                  <th className="px-6 py-4 font-medium">Nombre Completo</th>
                  <th className="px-6 py-4 font-medium">Correo Electrónico</th>
                  <th className="px-6 py-4 font-medium">Rol Principal</th>
                  <th className="px-6 py-4 font-medium">Estado</th>
                  <th className="px-6 py-4 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {Array.from({ length: 5 }, (_, idx) => (
                  <tr key={idx} aria-hidden="true">
                    <td className="px-6 py-4"><div className="shimmer-loading h-4 w-36 rounded-md" /></td>
                    <td className="px-6 py-4"><div className="shimmer-loading h-4 w-44 rounded-md" /></td>
                    <td className="px-6 py-4"><div className="shimmer-loading h-5 w-24 rounded-full" /></td>
                    <td className="px-6 py-4"><div className="shimmer-loading h-5 w-16 rounded-full" /></td>
                    <td className="px-6 py-4"><div className="shimmer-loading ml-auto h-7 w-16 rounded-md" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <table data-mobile-records className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground uppercase bg-muted/50 border-b border-border/50">
              <tr>
                <th className="px-6 py-4 font-medium">Nombre Completo</th>
                <th className="px-6 py-4 font-medium">Correo Electrónico</th>
                <th className="px-6 py-4 font-medium">Rol Principal</th>
                <th className="px-6 py-4 font-medium">Estado</th>
                <th className="px-6 py-4 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {usersList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground">
                    No se encontraron usuarios.
                  </td>
                </tr>
              ) : (
                usersList.map((u) => (
                  <tr key={u.id} className="hover:bg-muted/30 transition-colors">
                    <td data-label="Nombre Completo" className="px-6 py-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserCircle className="h-8 w-8 shrink-0 text-muted-foreground/50" />
                        <button type="button" onClick={() => setRecord(u)} className="min-w-0 text-left font-semibold [overflow-wrap:anywhere] text-primary hover:underline" aria-label={`Ver ficha de ${u.firstName} ${u.lastName}`}>{u.firstName} {u.lastName}<span className="mt-0.5 block text-xs font-normal text-muted-foreground">Ver ficha</span></button>
                      </div>
                    </td>
                    <td data-label="Correo Electrónico" className="px-6 py-4">
                      <div className="flex items-center gap-2 min-w-0 text-muted-foreground">
                        <Mail className="h-4 w-4 shrink-0" />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{u.email}</span>
                      </div>
                    </td>
                    <td data-label="Rol Principal" className="px-6 py-4">
                      <div className="flex flex-wrap gap-1">
                        {(u.roles || []).map((r: string | Role, idx: number) => {
                          const roleName = typeof r === 'string' ? r : r.name;
                          return (
                            <span key={roleName || idx} className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
                              {roleName}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td data-label="Estado" className="px-6 py-4">
                      <button onClick={() => handleToggleActive(u)} className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity">
                        <span className={`w-2 h-2 rounded-full ${u.isActive ? "bg-[var(--success-foreground)]" : "bg-[var(--error-text)]"}`}></span>
                        <span>{u.isActive ? "Activo" : "Inactivo"}</span>
                      </button>
                    </td>
                    <td data-label="Acciones" className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => handleEdit(u)} title="Editar">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => handleDelete(u.id)} title="Eliminar">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
        <TablePagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
      </div>

      {/* Modal de Edición Inline */}
      {editing && (
        <Modal title="Editar usuario" onClose={() => setEditing(null)}>
          <div className="bg-card rounded-xl border border-border/50 p-6 w-full max-w-md glass relative">
            <button onClick={() => setEditing(null)} className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
            <h3 className="text-xl font-bold mb-4">Editar Usuario</h3>
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-muted-foreground">Nombre</label>
                <input className="mt-1 w-full rounded-md border border-border/50 bg-background px-3 py-2 text-sm" value={editForm.firstName} onChange={(e) => setEditForm({...editForm, firstName: e.target.value})} />
              </div>
              <div>
                <label className="text-sm font-medium text-muted-foreground">Apellido</label>
                <input className="mt-1 w-full rounded-md border border-border/50 bg-background px-3 py-2 text-sm" value={editForm.lastName} onChange={(e) => setEditForm({...editForm, lastName: e.target.value})} />
              </div>
              <div>
                <label className="text-sm font-medium text-muted-foreground">Correo</label>
                <input className="mt-1 w-full rounded-md border border-border/50 bg-background px-3 py-2 text-sm" value={editForm.email} onChange={(e) => setEditForm({...editForm, email: e.target.value})} />
              </div>
              <div>
                <label className="text-sm font-medium text-muted-foreground">Accesos y Módulos</label>
                <div className="mt-2 space-y-2">
                  {["ADMIN", "DOCENTE", "ESTUDIANTE", "RRHH"].map((role) => (
                    <label key={role} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-muted/50 p-1.5 rounded-md transition-colors w-fit">
                      <input 
                        type="checkbox" 
                        className="rounded border-input text-primary focus:ring-primary h-4 w-4"
                        checked={editForm.roles.includes(role)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setEditForm({ ...editForm, roles: [...editForm.roles, role] });
                          } else {
                            setEditForm({ ...editForm, roles: editForm.roles.filter(r => r !== role) });
                          }
                        }}
                      />
                      <span>{role}</span>
                    </label>
                  ))}
                </div>
              </div>
              <Button onClick={handleSaveEdit} disabled={editLoading} className="w-full">
                {editLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Guardar Cambios
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {record && <UserRecord user={record} onClose={() => setRecord(null)} />}

      <CreateUserModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        onSuccess={() => { loadUsers(); setIsModalOpen(false); }} 
      />
    </div>
  );
}
