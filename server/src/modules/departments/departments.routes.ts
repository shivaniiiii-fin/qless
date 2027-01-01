import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middleware/auth.js';
import {
  uuidParamSchema,
  validateBody,
  validateParams,
} from '../../middleware/validate.js';
import type { createDepartmentsService } from './departments.service.js';
import {
  createDepartmentSchema,
  updateDepartmentSchema,
} from './departments.types.js';

export function createDepartmentsRouter(
  requireAuth: RequestHandler,
  departmentsService: ReturnType<typeof createDepartmentsService>,
): Router {
  const router = Router();

  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const departments = await departmentsService.listForClinic(req.auth!);
      res.json({ departments });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    requireRole('admin'),
    validateBody(createDepartmentSchema),
    async (req, res, next) => {
      try {
        const department = await departmentsService.createDepartment(
          req.auth!,
          req.body,
        );
        res.status(201).json({ department });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id',
    requireRole('admin'),
    validateParams(uuidParamSchema),
    validateBody(updateDepartmentSchema),
    async (req, res, next) => {
      try {
        const department = await departmentsService.updateDepartment(
          req.auth!,
          req.params.id,
          req.body,
        );
        res.json({ department });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
