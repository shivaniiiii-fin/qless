import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middleware/auth.js';
import {
  uuidParamSchema,
  validateBody,
  validateParams,
} from '../../middleware/validate.js';
import type { createStaffService } from './staff.service.js';
import { createStaffSchema, updateStaffSchema } from './staff.types.js';

export function createStaffRouter(
  requireAuth: RequestHandler,
  staffService: ReturnType<typeof createStaffService>,
): Router {
  const router = Router();

  router.use(requireAuth, requireRole('admin'));

  router.get('/', async (req, res, next) => {
    try {
      const staff = await staffService.listStaff(req.auth!);
      res.json({ staff });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', validateBody(createStaffSchema), async (req, res, next) => {
    try {
      const user = await staffService.createStaff(req.auth!, req.body);
      res.status(201).json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id',
    validateParams(uuidParamSchema),
    validateBody(updateStaffSchema),
    async (req, res, next) => {
      try {
        const user = await staffService.updateStaff(
          req.auth!,
          req.params.id,
          req.body,
        );
        res.json({ user });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
