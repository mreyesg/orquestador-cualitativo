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
import { MediaDto, ParticipantDto, SessionDto, SessionSummaryDto, type ConsentInput, type MarkerInput, type MediaUploadInput, type ParticipantInput, type SessionAction, type SessionInput, type SessionPatch } from '../shared/session.ts';
import {
  AiStatusDto, AnalysisDto, CategoryDto, CellDto, CodeDto, CodingDto, InterpretationDto, MemoDto, SearchResultDto, SuggestionDto,
  type CategoryInput, type CellInput, type CodeInput, type InterpretationInput, type InterpretationPatch, type MemoInput, type SuggestionDecision,
} from '../shared/analysis.ts';
import { ChecklistItemDto, ReportDto, ReportSummaryDto, type ChecklistStatus, type Guideline } from '../shared/report.ts';
import { ProjectImportResult, type CsvTable } from '../shared/exchange.ts';
import { ProviderDto, TranscriptDto, TranscriptSummaryDto, type CorrectionInput, type ImportTranscriptInput, type LocalTranscriptInput, type ManualTranscriptInput } from '../shared/transcript.ts';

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
  participants: (id: string) => request(z.array(ParticipantDto), 'GET', `/api/projects/${id}/participants`),
  createParticipant: (id: string, body: ParticipantInput) => request(ParticipantDto, 'POST', `/api/projects/${id}/participants`, body),
  recordConsent: (id: string, pid: string, body: ConsentInput) => request(ParticipantDto, 'POST', `/api/projects/${id}/participants/${pid}/consent`, body),
  sessions: (id: string) => request(z.array(SessionSummaryDto), 'GET', `/api/projects/${id}/sessions`),
  createSession: (id: string, body: SessionInput) => request(SessionDto, 'POST', `/api/projects/${id}/sessions`, body),
  session: (id: string, sid: string) => request(SessionDto, 'GET', `/api/projects/${id}/sessions/${sid}`),
  updateSession: (id: string, sid: string, patch: SessionPatch) => request(SessionDto, 'PATCH', `/api/projects/${id}/sessions/${sid}`, patch),
  sessionAction: (id: string, sid: string, action: SessionAction) => request(SessionDto, 'POST', `/api/projects/${id}/sessions/${sid}/actions`, { action }),
  addMarker: (id: string, sid: string, body: MarkerInput) => request(SessionDto, 'POST', `/api/projects/${id}/sessions/${sid}/markers`, body),
  closeSession: (id: string, sid: string) => request(SessionDto, 'POST', `/api/projects/${id}/sessions/${sid}/close`, {}),
  confirmSummary: (id: string, sid: string, summary: string) => request(SessionDto, 'POST', `/api/projects/${id}/sessions/${sid}/summary`, { summary }),
  addMedia: (id: string, sid: string, body: MediaUploadInput) => request(SessionDto, 'POST', `/api/projects/${id}/sessions/${sid}/media`, body),
  media: (id: string) => request(z.array(MediaDto), 'GET', `/api/projects/${id}/media`),
  mediaUrl: (id: string, mid: string) => `/api/projects/${id}/media/${mid}`,
  providers: () => request(z.array(ProviderDto), 'GET', '/api/transcription/providers'),
  transcripts: (id: string) => request(z.array(TranscriptSummaryDto), 'GET', `/api/projects/${id}/transcripts`),
  transcript: (id: string, tid: string, versionId?: string) =>
    request(TranscriptDto, 'GET', `/api/projects/${id}/transcripts/${tid}${versionId ? `?version=${versionId}` : ''}`),
  createManualTranscript: (id: string, body: ManualTranscriptInput) => request(TranscriptDto, 'POST', `/api/projects/${id}/transcripts`, body),
  importTranscript: (id: string, body: ImportTranscriptInput) => request(TranscriptDto, 'POST', `/api/projects/${id}/transcripts/import`, body),
  localTranscript: (id: string, body: LocalTranscriptInput) => request(TranscriptDto, 'POST', `/api/projects/${id}/transcripts/local`, body),
  correctTranscript: (id: string, tid: string, body: CorrectionInput) => request(TranscriptDto, 'POST', `/api/projects/${id}/transcripts/${tid}/versions`, body),

  aiStatus: () => request(AiStatusDto, 'GET', '/api/ai/status'),
  analysis: (id: string) => request(AnalysisDto, 'GET', `/api/projects/${id}/analysis`),
  coding: (id: string, tid: string) => request(CodingDto, 'GET', `/api/projects/${id}/analysis/transcripts/${tid}`),
  searchSegments: (id: string, q: string, uncoded: boolean) =>
    request(SearchResultDto, 'GET', `/api/projects/${id}/analysis/search?q=${encodeURIComponent(q)}&uncoded=${uncoded ? '1' : '0'}`),
  createCode: (id: string, body: CodeInput) => request(CodeDto, 'POST', `/api/projects/${id}/codes`, body),
  mergeCode: (id: string, codeId: string, targetCodeId: string, reason: string | null) => request(CodeDto, 'POST', `/api/projects/${id}/codes/${codeId}/merge`, { targetCodeId, reason }),
  retireCode: (id: string, codeId: string, reason: string | null) => request(CodeDto, 'POST', `/api/projects/${id}/codes/${codeId}/retire`, { reason }),
  applyCode: (id: string, codeId: string, segmentIds: string[]) =>
    request(z.object({ added: z.number(), skipped: z.number() }), 'POST', `/api/projects/${id}/code-applications`, { codeId, segmentIds }),
  removeApplication: (id: string, applicationId: string) => request(Void, 'DELETE', `/api/projects/${id}/code-applications/${applicationId}`),
  requestSuggestions: (id: string, transcriptId: string) => request(z.array(SuggestionDto), 'POST', `/api/projects/${id}/ai/suggestions`, { transcriptId }),
  decideSuggestion: (id: string, suggestionId: string, body: SuggestionDecision) =>
    request(SuggestionDto, 'POST', `/api/projects/${id}/ai/suggestions/${suggestionId}/decision`, body),
  createCategory: (id: string, body: CategoryInput) => request(CategoryDto, 'POST', `/api/projects/${id}/categories`, body),
  setCategoryCodes: (id: string, categoryId: string, codeIds: string[]) => request(CategoryDto, 'PUT', `/api/projects/${id}/categories/${categoryId}/codes`, { codeIds }),
  createMemo: (id: string, body: MemoInput) => request(MemoDto, 'POST', `/api/projects/${id}/memos`, body),
  updateMemo: (id: string, memoId: string, patch: { title?: string; body?: string }) => request(MemoDto, 'PATCH', `/api/projects/${id}/memos/${memoId}`, patch),
  saveCell: (id: string, body: CellInput) => request(CellDto, 'PUT', `/api/projects/${id}/matrix/cells`, body),
  createInterpretation: (id: string, body: InterpretationInput) => request(InterpretationDto, 'POST', `/api/projects/${id}/interpretations`, body),
  updateInterpretation: (id: string, iid: string, patch: InterpretationPatch) => request(InterpretationDto, 'PATCH', `/api/projects/${id}/interpretations/${iid}`, patch),
  reports: (id: string) => request(z.array(ReportSummaryDto), 'GET', `/api/projects/${id}/reports`),
  report: (id: string, reportId: string) => request(ReportDto, 'GET', `/api/projects/${id}/reports/${reportId}`),
  generateReport: (id: string) => request(ReportDto, 'POST', `/api/projects/${id}/reports`),
  reportDownloadUrl: (id: string, reportId: string, format: 'md' | 'html') => `/api/projects/${id}/reports/${reportId}/download?format=${format}`,
  checklist: (id: string) => request(z.array(ChecklistItemDto), 'GET', `/api/projects/${id}/checklist`),
  saveChecklistItem: (id: string, guideline: Guideline, itemKey: string, body: { status: ChecklistStatus; location: string }) =>
    request(ChecklistItemDto, 'PUT', `/api/projects/${id}/checklist/${guideline}/${itemKey}`, body),
  exportProjectUrl: (id: string) => `/api/projects/${id}/export/project.json`,
  exportAuditUrl: (id: string, format: 'csv' | 'json') => `/api/projects/${id}/export/audit/${format}`,
  exportCsvUrl: (id: string, table: CsvTable) => `/api/projects/${id}/export/csv/${table}`,
  importProject: (data: unknown) => request(ProjectImportResult, 'POST', '/api/projects/import', data),
};
