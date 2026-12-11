import { z } from 'zod';
import {
  ApiError, AuditEventDto, DossierFieldDto, ListItemDto, ProjectDetail, ProjectSummary, type ListKind,
} from '../shared/api.ts';
import type { DossierFieldKey, FieldStatus, HelpLevel } from '../shared/dossier.ts';

async function request<T extends z.ZodType>(schema: T, method: string, url: string, body?: unknown): Promise<z.infer<T>> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? null : JSON.stringify(body),
  });
  if (!res.ok) {
    const parsed = ApiError.safeParse(await res.json().catch(() => ({})));
    const msg = parsed.success ? [parsed.data.error, ...(parsed.data.issues ?? [])].join(' · ') : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  if (res.status === 204) return schema.parse(undefined);
  return schema.parse(await res.json());
}

const Void = z.undefined();

export const api = {
  listProjects: () => request(z.array(ProjectSummary), 'GET', '/api/projects'),
  getProject: (id: string) => request(ProjectDetail, 'GET', `/api/projects/${id}`),
  createProject: (title: string) => request(ProjectDetail, 'POST', '/api/projects', { title }),
  updateProject: (id: string, patch: { title?: string; helpLevel?: HelpLevel }) =>
    request(ProjectDetail, 'PATCH', `/api/projects/${id}`, patch),
  deleteProject: (id: string, confirmTitle: string) => request(Void, 'DELETE', `/api/projects/${id}`, { confirmTitle }),
  setFields: (id: string, fields: { key: DossierFieldKey; value: string | null; status: FieldStatus }[]) =>
    request(z.array(DossierFieldDto), 'PUT', `/api/projects/${id}/fields`, { fields }),
  addItem: (id: string, kind: ListKind, text: string) => request(ListItemDto, 'POST', `/api/projects/${id}/${kind}`, { text }),
  updateItem: (id: string, kind: ListKind, itemId: string, patch: { text?: string; status?: FieldStatus }) =>
    request(ListItemDto, 'PATCH', `/api/projects/${id}/${kind}/${itemId}`, patch),
  deleteItem: (id: string, kind: ListKind, itemId: string) => request(Void, 'DELETE', `/api/projects/${id}/${kind}/${itemId}`),
  audit: (id: string) => request(z.array(AuditEventDto), 'GET', `/api/projects/${id}/audit`),
};
