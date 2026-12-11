import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.ts';
import { ChangeDecisionInput, CreateVersionInput, ImportInput } from '../../shared/api.ts';
import { PertinenceAnswers, PertinenceDecisionInput } from '../../shared/pertinence.ts';
import { alignmentFor, applyReview, createReview, createVersion, decideChange, getGuide, getReview, getVersion, importDraft, latestReview } from '../repositories/guide.ts';
import { createAssessment, decideAssessment, listAssessments } from '../repositories/pertinence.ts';
import { importerFor } from '../importers/index.ts';
import { parse, ValidationError } from './validation.ts';

const P = z.object({ id: z.string().uuid() });
const PV = P.extend({ versionId: z.string().uuid() });
const PR = P.extend({ reviewId: z.string().uuid() });
const PC = P.extend({ changeId: z.string().uuid() });
const PA = P.extend({ assessmentId: z.string().uuid() });

export function designRoutes(app: FastifyInstance, db: Db) {
  // Pertinencia (REQ-050 a REQ-052)
  app.get('/api/projects/:id/pertinence', async (req) => listAssessments(db, parse(P, req.params).id));
  app.post('/api/projects/:id/pertinence', async (req, reply) => {
    reply.code(201);
    return createAssessment(db, parse(P, req.params).id, parse(PertinenceAnswers, req.body));
  });
  app.post('/api/projects/:id/pertinence/:assessmentId/decision', async (req) => {
    const { id, assessmentId } = parse(PA, req.params);
    return decideAssessment(db, id, assessmentId, parse(PertinenceDecisionInput, req.body));
  });

  // Guía (REQ-060 a REQ-071)
  app.get('/api/projects/:id/guide', async (req) => getGuide(db, parse(P, req.params).id));
  app.get('/api/projects/:id/guide/versions/:versionId', async (req) => {
    const { id, versionId } = parse(PV, req.params);
    return getVersion(db, id, versionId);
  });
  app.post('/api/projects/:id/guide/versions', async (req, reply) => {
    const { id } = parse(P, req.params);
    const body = parse(CreateVersionInput, req.body);
    reply.code(201);
    return createVersion(db, id, { items: body.items, origin: body.parentVersionId ? 'revised' : 'created', parentVersionId: body.parentVersionId ?? null, changeReason: body.changeReason ?? null });
  });
  app.post('/api/projects/:id/guide/import', { bodyLimit: 15 * 1024 * 1024 }, async (req, reply) => {
    const { id } = parse(P, req.params);
    const body = parse(ImportInput, req.body);
    let text = body.text ?? '';
    if (body.fileBase64) {
      try {
        text = await importerFor(body.filename!).toText(Buffer.from(body.fileBase64, 'base64'));
      } catch (e) {
        throw new ValidationError([(e as Error).message]);
      }
    }
    reply.code(201);
    return importDraft(db, id, text, body.filename ?? null);
  });
  app.get('/api/projects/:id/guide/versions/:versionId/matrix', async (req) => {
    const { id, versionId } = parse(PV, req.params);
    return alignmentFor(db, id, versionId);
  });

  // Revisión (REQ-064 a REQ-067)
  app.post('/api/projects/:id/guide/versions/:versionId/review', async (req, reply) => {
    const { id, versionId } = parse(PV, req.params);
    reply.code(201);
    return createReview(db, id, versionId);
  });
  app.get('/api/projects/:id/guide/versions/:versionId/review', async (req) => {
    const { id, versionId } = parse(PV, req.params);
    return latestReview(db, id, versionId);
  });
  app.get('/api/projects/:id/guide/reviews/:reviewId', async (req) => {
    const { id, reviewId } = parse(PR, req.params);
    return getReview(db, id, reviewId);
  });
  app.patch('/api/projects/:id/guide/changes/:changeId', async (req) => {
    const { id, changeId } = parse(PC, req.params);
    return decideChange(db, id, changeId, parse(ChangeDecisionInput, req.body));
  });
  app.post('/api/projects/:id/guide/reviews/:reviewId/apply', async (req, reply) => {
    const { id, reviewId } = parse(PR, req.params);
    reply.code(201);
    return applyReview(db, id, reviewId);
  });
}
