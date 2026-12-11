import { z } from 'zod';
import {
  AlignmentDto, ApiError, AuditEventDto, ChangeDto, DossierFieldDto, GuideDto, GuideVersionDto, ImportResult, ListItemDto, PertinenceDto,
  PilotDto, ProjectDetail, ProjectSummary, ProtocolDto, ReviewDto, TemplateDto, type ListKind,
} from '../shared/api.ts';
import type { PilotInput, PilotPatch, ProtocolContent, TemplateKind } from '../shared/protocol.ts';
import type { DossierFieldKey, EntryPoint, FieldStatus, HelpLevel } from '../shared/dossier.ts';
import { CartridgeSummary } from '../shared/cartridge.ts';
import type { GuideItemInput } from '../shared/guide.ts';
import type { PertinenceAnswers } from '../shared/pertinence.ts';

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
  createProject: (title: string, entryPoint?: EntryPoint) => request(ProjectDetail, 'POST', '/api/projects', entryPoint ? { title, entryPoint } : { title }),
  cartridges: () => request(z.array(CartridgeSummary), 'GET', '/api/cartridges'),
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
  pertinence: (id: string) => request(z.array(PertinenceDto), 'GET', `/api/projects/${id}/pertinence`),
  assess: (id: string, answers: PertinenceAnswers) => request(PertinenceDto, 'POST', `/api/projects/${id}/pertinence`, answers),
  decidePertinence: (id: string, aid: string, decision: 'follow' | 'proceed_against', justification?: string) =>
    request(PertinenceDto, 'POST', `/api/projects/${id}/pertinence/${aid}/decision`, justification ? { decision, justification } : { decision }),
  guide: (id: string) => request(GuideDto, 'GET', `/api/projects/${id}/guide`),
  version: (id: string, vid: string) => request(GuideVersionDto, 'GET', `/api/projects/${id}/guide/versions/${vid}`),
  saveVersion: (id: string, items: GuideItemInput[], changeReason: string, parentVersionId: string | null) =>
    request(GuideVersionDto, 'POST', `/api/projects/${id}/guide/versions`, { items, ...(changeReason.trim() ? { changeReason } : {}), parentVersionId }),
  importDraft: (id: string, body: { text: string } | { filename: string; fileBase64: string }) =>
    request(ImportResult, 'POST', `/api/projects/${id}/guide/import`, body),
  matrix: (id: string, vid: string) => request(AlignmentDto, 'GET', `/api/projects/${id}/guide/versions/${vid}/matrix`),
  latestReview: (id: string, vid: string) => request(ReviewDto.nullable(), 'GET', `/api/projects/${id}/guide/versions/${vid}/review`),
  createReview: (id: string, vid: string) => request(ReviewDto, 'POST', `/api/projects/${id}/guide/versions/${vid}/review`),
  decideChange: (id: string, cid: string, decision: 'accepted' | 'modified' | 'rejected', finalText?: string) =>
    request(ChangeDto, 'PATCH', `/api/projects/${id}/guide/changes/${cid}`, finalText ? { decision, finalText } : { decision }),
  applyReview: (id: string, rid: string) => request(GuideVersionDto, 'POST', `/api/projects/${id}/guide/reviews/${rid}/apply`),
  protocol: (id: string) => request(ProtocolDto, 'GET', `/api/projects/${id}/protocol`),
  saveProtocol: (id: string, content: ProtocolContent, changeReason: string) =>
    request(ProtocolDto, 'POST', `/api/projects/${id}/protocol`, { content, ...(changeReason.trim() ? { changeReason } : {}) }),
  template: (id: string, kind: TemplateKind) => request(TemplateDto, 'GET', `/api/projects/${id}/templates/${kind}`),
  saveTemplate: (id: string, kind: TemplateKind, text: string, changeReason: string) =>
    request(TemplateDto, 'POST', `/api/projects/${id}/templates/${kind}`, { text, ...(changeReason.trim() ? { changeReason } : {}) }),
  pilots: (id: string) => request(z.array(PilotDto), 'GET', `/api/projects/${id}/pilots`),
  createPilot: (id: string, body: PilotInput) => request(PilotDto, 'POST', `/api/projects/${id}/pilots`, body),
  updatePilot: (id: string, pid: string, patch: PilotPatch) => request(PilotDto, 'PATCH', `/api/projects/${id}/pilots/${pid}`, patch),
  pilotRevision: (id: string, pid: string, items: GuideItemInput[], changeReason: string) =>
    request(z.object({ pilot: PilotDto, version: GuideVersionDto }), 'POST', `/api/projects/${id}/pilots/${pid}/revision`, { items, changeReason }),
};
