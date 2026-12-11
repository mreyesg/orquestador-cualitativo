import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.ts';
import type { StorageAdapter } from '../storage/index.ts';
import {
  CreateProjectInput, DeleteProjectInput, ListItemInput, ListItemPatch, ListKind, UpdateFieldsInput, UpdateProjectInput,
} from '../../shared/api.ts';
import {
  addListItem, createProject, deleteListItem, deleteProject, getProject, listProjects, setFields, updateListItem, updateProject,
} from '../repositories/projects.ts';
import { listAudit } from '../audit.ts';
import { parse } from './validation.ts';

const IdParams = z.object({ id: z.string().uuid() });
const ItemParams = z.object({ id: z.string().uuid(), kind: ListKind, itemId: z.string().uuid() });
const KindParams = z.object({ id: z.string().uuid(), kind: ListKind });

export function projectRoutes(app: FastifyInstance, db: Db, storage: StorageAdapter) {
  app.get('/api/projects', async () => listProjects(db));

  app.post('/api/projects', async (req, reply) => {
    const body = parse(CreateProjectInput, req.body);
    reply.code(201);
    return createProject(db, body);
  });

  app.get('/api/projects/:id', async (req) => getProject(db, parse(IdParams, req.params).id));

  app.patch('/api/projects/:id', async (req) => updateProject(db, parse(IdParams, req.params).id, parse(UpdateProjectInput, req.body)));

  app.delete('/api/projects/:id', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    deleteProject(db, id, parse(DeleteProjectInput, req.body).confirmTitle);
    await storage.removeProject(id);
    reply.code(204);
  });

  app.put('/api/projects/:id/fields', async (req) => {
    const { id } = parse(IdParams, req.params);
    return setFields(db, id, parse(UpdateFieldsInput, req.body).fields);
  });

  app.post('/api/projects/:id/:kind', async (req, reply) => {
    const { id, kind } = parse(KindParams, req.params);
    reply.code(201);
    return addListItem(db, kind, id, parse(ListItemInput, req.body));
  });

  app.patch('/api/projects/:id/:kind/:itemId', async (req) => {
    const { id, kind, itemId } = parse(ItemParams, req.params);
    return updateListItem(db, kind, id, itemId, parse(ListItemPatch, req.body));
  });

  app.delete('/api/projects/:id/:kind/:itemId', async (req, reply) => {
    const { id, kind, itemId } = parse(ItemParams, req.params);
    deleteListItem(db, kind, id, itemId);
    reply.code(204);
  });

  app.get('/api/projects/:id/audit', async (req) => {
    // La bitácora sobrevive al borrado del proyecto, por eso no exige que exista.
    return listAudit(db, parse(IdParams, req.params).id);
  });
}
