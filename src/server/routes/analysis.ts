import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.ts';
import type { AiConfig } from '../ai/index.ts';
import {
  ApplyInput, CategoryCodesInput, CategoryInput, CellInput, CodeInput, InterpretationInput, InterpretationPatch, MemoInput, MemoPatch, MergeInput,
  RetireInput, SearchQuery, SuggestionDecision, SuggestRequest,
} from '../../shared/analysis.ts';
import {
  applyCode, createCategory, createCode, createInterpretation, createMemo, decideSuggestion, getAnalysis, getCoding, mergeCode, removeApplication,
  requestSuggestions, retireCode, saveCell, searchSegments, setCategoryCodes, updateInterpretation, updateMemo,
} from '../repositories/analysis.ts';
import { parse } from './validation.ts';

const P = z.object({ id: z.string().uuid() });
const PI = P.extend({ itemId: z.string().uuid() });

/** Análisis: codificación, sugerencias de IA revisables, categorías, memos, matriz e interpretaciones (hito 5). */
export function analysisRoutes(app: FastifyInstance, db: Db, ai: AiConfig) {
  /** Estado del proveedor de IA: nunca incluye la clave (REQ-113, REQ-114). */
  app.get('/api/ai/status', async () => ai.status);

  app.get('/api/projects/:id/analysis', async (req) => getAnalysis(db, parse(P, req.params).id));
  app.get('/api/projects/:id/analysis/transcripts/:itemId', async (req) => {
    const { id, itemId } = parse(PI, req.params);
    return getCoding(db, id, itemId);
  });
  app.get('/api/projects/:id/analysis/search', async (req) => {
    const { q, uncoded } = parse(SearchQuery, req.query);
    return searchSegments(db, parse(P, req.params).id, q, uncoded === '1');
  });

  app.post('/api/projects/:id/codes', async (req, reply) => {
    const body = parse(CodeInput, req.body);
    reply.code(201);
    return createCode(db, parse(P, req.params).id, body);
  });
  app.post('/api/projects/:id/codes/:itemId/merge', async (req) => {
    const { id, itemId } = parse(PI, req.params);
    return mergeCode(db, id, itemId, parse(MergeInput, req.body));
  });
  app.post('/api/projects/:id/codes/:itemId/retire', async (req) => {
    const { id, itemId } = parse(PI, req.params);
    return retireCode(db, id, itemId, parse(RetireInput, req.body).reason);
  });
  app.post('/api/projects/:id/code-applications', async (req, reply) => {
    const body = parse(ApplyInput, req.body);
    reply.code(201);
    return applyCode(db, parse(P, req.params).id, body);
  });
  app.delete('/api/projects/:id/code-applications/:itemId', async (req, reply) => {
    const { id, itemId } = parse(PI, req.params);
    removeApplication(db, id, itemId);
    reply.code(204);
  });

  app.post('/api/projects/:id/ai/suggestions', async (req, reply) => {
    const { transcriptId } = parse(SuggestRequest, req.body);
    const created = await requestSuggestions(db, ai.provider, parse(P, req.params).id, transcriptId);
    reply.code(201);
    return created;
  });
  app.post('/api/projects/:id/ai/suggestions/:itemId/decision', async (req) => {
    const { id, itemId } = parse(PI, req.params);
    return decideSuggestion(db, id, itemId, parse(SuggestionDecision, req.body));
  });

  app.post('/api/projects/:id/categories', async (req, reply) => {
    const body = parse(CategoryInput, req.body);
    reply.code(201);
    return createCategory(db, parse(P, req.params).id, body);
  });
  app.put('/api/projects/:id/categories/:itemId/codes', async (req) => {
    const { id, itemId } = parse(PI, req.params);
    return setCategoryCodes(db, id, itemId, parse(CategoryCodesInput, req.body).codeIds);
  });

  app.post('/api/projects/:id/memos', async (req, reply) => {
    const body = parse(MemoInput, req.body);
    reply.code(201);
    return createMemo(db, parse(P, req.params).id, body);
  });
  app.patch('/api/projects/:id/memos/:itemId', async (req) => {
    const { id, itemId } = parse(PI, req.params);
    return updateMemo(db, id, itemId, parse(MemoPatch, req.body));
  });

  app.put('/api/projects/:id/matrix/cells', async (req) => saveCell(db, parse(P, req.params).id, parse(CellInput, req.body)));

  app.post('/api/projects/:id/interpretations', async (req, reply) => {
    const body = parse(InterpretationInput, req.body);
    reply.code(201);
    return createInterpretation(db, parse(P, req.params).id, body);
  });
  app.patch('/api/projects/:id/interpretations/:itemId', async (req) => {
    const { id, itemId } = parse(PI, req.params);
    return updateInterpretation(db, id, itemId, parse(InterpretationPatch, req.body));
  });
}
