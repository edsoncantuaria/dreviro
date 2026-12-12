import type { ColumnDef, RowData } from "../shared/core";

export interface User { id: number; name: string; email: string; plan: string }
export interface Workspace { id: number; name: string; hasLogo: boolean; createdAt: string }
export interface InspectTable { name: string; columns: ColumnDef[]; rowCount: number; preview: RowData[] }
export interface Inspection { importId: number; filename: string; size: number; warnings: string[]; tables: InspectTable[] }
export interface MigrationTable { id: number; name: string; columns: ColumnDef[]; rowCount: number }
export interface Report {
  filename: string; migratedAt: string; totalRows: number; warnings: string[];
  tables: { name: string; rows: number; columns: number; warnings: string[] }[];
}
export interface Migration {
  id: number; workspaceId: number; filename: string; createdAt: string; report: Report; tables: MigrationTable[];
}
export interface BillingSub {
  id: number; plan: string; status: string; provider: string; installments: number;
  totalCents: number; paidCents: number; createdAt: string;
}

export class ApiError extends Error {
  code: string;
  extra: Record<string, unknown>;
  constructor(code: string, extra: Record<string, unknown> = {}) {
    super(code);
    this.code = code;
    this.extra = extra;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "same-origin", ...init });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(String(data["error"] ?? "generic"), data);
  return data as T;
}

const json = (body: unknown): RequestInit => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

export const api = {
  me: () => request<{ user: User }>("/api/me"),
  register: (name: string, email: string, password: string) =>
    request<{ user: User }>("/api/auth/register", json({ name, email, password })),
  login: (email: string, password: string) =>
    request<{ user: User }>("/api/auth/login", json({ email, password })),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  forgot: (email: string) => request<{ ok: boolean }>("/api/auth/forgot", json({ email })),
  reset: (token: string, password: string) =>
    request<{ ok: boolean }>("/api/auth/reset", json({ token, password })),
  workspaces: () => request<{ workspaces: Workspace[] }>("/api/workspaces"),
  createWorkspace: (form: FormData) =>
    request<{ workspace: Workspace }>("/api/workspaces", { method: "POST", body: form }),
  updateWorkspace: (id: number, form: FormData) =>
    request<{ workspace: Workspace }>(`/api/workspaces/${id}`, { method: "PATCH", body: form }),
  importFile: (form: FormData) => request<Inspection>("/api/imports", { method: "POST", body: form }),
  migrate: (importId: number) =>
    request<{ migrationId: number; report: Report }>(`/api/imports/${importId}/migrate`, { method: "POST" }),
  migrations: () => request<{ migrations: Migration[] }>("/api/migrations"),
  records: (tableId: number, search: string, sort: string, dir: string, page: number) =>
    request<{ records: { id: number; data: RowData }[]; total: number; page: number; perPage: number }>(
      `/api/tables/${tableId}/records?search=${encodeURIComponent(search)}&sort=${encodeURIComponent(sort)}&dir=${dir}&page=${page}&perPage=25`),
  createRecord: (tableId: number, data: RowData) =>
    request<{ id: number }>(`/api/tables/${tableId}/records`, json(data)),
  updateRecord: (tableId: number, recordId: number, data: RowData) =>
    request<{ id: number }>(`/api/tables/${tableId}/records/${recordId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    }),
  deleteRecord: (tableId: number, recordId: number) =>
    request<{ ok: boolean }>(`/api/tables/${tableId}/records/${recordId}`, { method: "DELETE" }),
  billing: () => request<{ plan: string; providers: { stripe: boolean; mercadopago: boolean }; subscriptions: BillingSub[] }>("/api/billing"),
  checkout: (plan: string, provider: string, installments: number, payPercent: number) =>
    request<{ url: string }>("/api/billing/checkout", json({ plan, provider, installments, payPercent })),
};

export async function download(path: string, filename: string): Promise<void> {
  const res = await fetch(path, { credentials: "same-origin" });
  if (!res.ok) throw new ApiError("generic");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
