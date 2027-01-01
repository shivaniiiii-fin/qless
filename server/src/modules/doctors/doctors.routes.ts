import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middleware/auth.js';
import {
  uuidParamSchema,
  validateBody,
  validateParams,
} from '../../middleware/validate.js';
import type { createDoctorsService } from './doctors.service.js';
import {
  createDoctorInClinicSchema,
  linkExistingDoctorSchema,
  updateDoctorClinicSettingsSchema,
} from './doctors.types.js';

export function createDoctorsRouter(
  requireAuth: RequestHandler,
  doctorsService: ReturnType<typeof createDoctorsService>,
): Router {
  const router = Router();

  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const doctors = await doctorsService.listForClinic(req.auth!);
      res.json({ doctors });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/:id',
    validateParams(uuidParamSchema),
    async (req, res, next) => {
      try {
        const doctor = await doctorsService.getDoctorInClinic(
          req.auth!,
          req.params.id,
        );
        res.json({ doctor });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/',
    requireRole('admin'),
    validateBody(createDoctorInClinicSchema),
    async (req, res, next) => {
      try {
        const doctor = await doctorsService.createDoctor(req.auth!, req.body);
        res.status(201).json({ doctor });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/associations',
    requireRole('admin'),
    validateBody(linkExistingDoctorSchema),
    async (req, res, next) => {
      try {
        const doctor = await doctorsService.linkExistingDoctor(
          req.auth!,
          req.body,
        );
        res.status(201).json({ doctor });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:id/settings',
    requireRole('admin'),
    validateParams(uuidParamSchema),
    validateBody(updateDoctorClinicSettingsSchema),
    async (req, res, next) => {
      try {
        const doctor = await doctorsService.updateDoctorSettings(
          req.auth!,
          req.params.id,
          req.body,
        );
        res.json({ doctor });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
