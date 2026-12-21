import type { ColumnDef, MigrationReport, MigrationStatus, RowData } from "../shared/core";

export interface User { id: number; name: string; email: string; plan: string }
export interface Workspace { id: number; name: string; hasLogo: boolean; createdAt: string }
export interface InspectTable { name: string; columns: ColumnDef[]; rowCount: number; preview: RowData[] }
export interface Inspection {
  importId: number; filename: string; size: number; status?: string; createdAt?: string;
  warnings: string[]; tables: InspectTable[];
}
export interface MigrationTable { id: number; name: string; columns: ColumnDef[]; rowCount: number }
export type Report = MigrationReport;
export interface Migration {
  id: number; workspaceId: number; importId: number | null; filename: string;
  status: MigrationStatus; createdAt: string; updatedAt: string | null;
  report: Report; tables: MigrationTable[];
}
export interface BillingSub {
  id: number; plan: string; status: string; provider: string; installments: number;
  totalCents: number; paidCents: number; remainingCents: number; hasReceipt: boolean;
  createdAt: string; cancelledAt: string | null;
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

const json = (body: unknown, method = "POST"): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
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
  importDetail: (importId: number) => request<Inspection>(`/api/imports/${importId}`),
  pendingImports: () => request<{ imports: Inspection[] }>("/api/imports"),
  importFile: (form: FormData) => request<Inspection>("/api/imports", { method: "POST", body: form }),
  cancelImport: (importId: number) =>
    request<{ ok: boolean }>(`/api/imports/${importId}/cancel`, { method: "POST" }),
  migrate: (importId: number, tables?: string[]) =>
    request<{ migrationId: number; report: Report }>(`/api/imports/${importId}/migrate`, json({ tables })),
  migrations: () => request<{ migrations: Migration[] }>("/api/migrations"),
  resumeMigration: (migrationId: number, tables?: string[]) =>
    request<{ migration: Migration; report: Report }>(`/api/migrations/${migrationId}/resume`, json({ tables })),
  rerunMigration: (migrationId: number, payload?: FormData | { tables?: string[] }) =>
    payload instanceof FormData
      ? request<{ migration: Migration; report: Report }>(`/api/migrations/${migrationId}/rerun`, { method: "POST", body: payload })
      : request<{ migration: Migration; report: Report }>(`/api/migrations/${migrationId}/rerun`, json(payload ?? {})),
  cancelMigration: (migrationId: number) =>
    request<{ migration: Migration; report: Report }>(`/api/migrations/${migrationId}/cancel`, { method: "POST" }),
  deleteMigration: (migrationId: number) =>
    request<{ ok: boolean }>(`/api/migrations/${migrationId}`, { method: "DELETE" }),
  records: (tableId: number, search: string, sort: string, dir: string, page: number) =>
    request<{ records: { id: number; data: RowData }[]; total: number; page: number; perPage: number }>(
      `/api/tables/${tableId}/records?search=${encodeURIComponent(search)}&sort=${encodeURIComponent(sort)}&dir=${dir}&page=${page}&perPage=25`),
  createRecord: (tableId: number, data: RowData) =>
    request<{ id: number; data: RowData }>(`/api/tables/${tableId}/records`, json(data)),
  updateRecord: (tableId: number, recordId: number, data: RowData) =>
    request<{ id: number; data: RowData }>(`/api/tables/${tableId}/records/${recordId}`, json(data, "PATCH")),
  deleteRecord: (tableId: number, recordId: number) =>
    request<{ ok: boolean; deleted: RowData }>(`/api/tables/${tableId}/records/${recordId}`, { method: "DELETE" }),
  billing: () => request<{ plan: string; providers: { stripe: boolean; mercadopago: boolean }; subscriptions: BillingSub[] }>("/api/billing"),
  checkout: (plan: string, provider: string, installments: number, payPercent: number) =>
    request<{ url: string }>("/api/billing/checkout", json({ plan, provider, installments, payPercent })),
  payRemaining: (subscriptionId: number) =>
    request<{ url: string }>(`/api/billing/subscriptions/${subscriptionId}/pay-remaining`, { method: "POST" }),
  cancelSubscription: (subscriptionId: number) =>
    request<{ ok: boolean; preservedPaidCents: number }>(`/api/billing/subscriptions/${subscriptionId}/cancel`, { method: "POST" }),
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
