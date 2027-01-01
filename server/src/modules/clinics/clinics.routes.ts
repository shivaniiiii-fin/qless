import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { requireClinicScope, requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import type { createClinicsService } from './clinics.service.js';
import { updateClinicSchema } from './clinics.types.js';

const clinicIdParamsSchema = z.object({
  clinicId: z.string().uuid('Invalid clinic ID'),
});

export function createClinicsRouter(
  requireAuth: RequestHandler,
  clinicsService: ReturnType<typeof createClinicsService>,
): Router {
  const router = Router();

  router.use(requireAuth);

  router.get(
    '/:clinicId',
    validateParams(clinicIdParamsSchema),
    requireClinicScope('clinicId'),
    async (req, res, next) => {
      try {
        const clinic = await clinicsService.getClinicForUser(
          req.auth!,
          req.params.clinicId,
        );
        res.json({ clinic });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:clinicId',
    validateParams(clinicIdParamsSchema),
    requireClinicScope('clinicId'),
    requireRole('admin'),
    validateBody(updateClinicSchema),
    async (req, res, next) => {
      try {
        const clinic = await clinicsService.updateClinicSettings(
          req.auth!,
          req.params.clinicId,
          req.body,
        );
        res.json({ clinic });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
