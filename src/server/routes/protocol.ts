import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.ts';
import { PilotRevisionInput, SaveProtocolInput, SaveTemplateInput } from '../../shared/api.ts';
import { PilotInput, PilotPatch, TEMPLATE_KINDS } from '../../shared/protocol.ts';
import { getProtocol, getTemplate, saveProtocol, saveTemplate } from '../repositories/protocol.ts';
import { createPilot, createPilotRevision, listPilots, updatePilot } from '../repositories/pilot.ts';
import { parse } from './validation.ts';

const P = z.object({ id: z.string().uuid() });
const PT = P.extend({ kind: z.enum(TEMPLATE_KINDS) });
const PP = P.extend({ pilotId: z.string().uuid() });

/** Protocolo, plantillas y pilotaje (REQ-080 a REQ-082). */
export function protocolRoutes(app: FastifyInstance, db: Db) {
  app.get('/api/projects/:id/protocol', async (req) => getProtocol(db, parse(P, req.params).id));
  app.post('/api/projects/:id/protocol', async (req, reply) => {
    const body = parse(SaveProtocolInput, req.body);
    reply.code(201);
    return saveProtocol(db, parse(P, req.params).id, body.content, body.changeReason ?? null);
  });

  app.get('/api/projects/:id/templates/:kind', async (req) => {
    const { id, kind } = parse(PT, req.params);
    return getTemplate(db, id, kind);
  });
  app.post('/api/projects/:id/templates/:kind', async (req, reply) => {
    const { id, kind } = parse(PT, req.params);
    const body = parse(SaveTemplateInput, req.body);
    reply.code(201);
    return saveTemplate(db, id, kind, body.text, body.changeReason ?? null);
  });

  app.get('/api/projects/:id/pilots', async (req) => listPilots(db, parse(P, req.params).id));
  app.post('/api/projects/:id/pilots', async (req, reply) => {
    const body = parse(PilotInput, req.body);
    reply.code(201);
    return createPilot(db, parse(P, req.params).id, body);
  });
  app.patch('/api/projects/:id/pilots/:pilotId', async (req) => {
    const { id, pilotId } = parse(PP, req.params);
    return updatePilot(db, id, pilotId, parse(PilotPatch, req.body));
  });
  app.post('/api/projects/:id/pilots/:pilotId/revision', async (req, reply) => {
    const { id, pilotId } = parse(PP, req.params);
    const body = parse(PilotRevisionInput, req.body);
    reply.code(201);
    return createPilotRevision(db, id, pilotId, body);
  });
}
