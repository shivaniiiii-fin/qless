import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { requireRole } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import type { createQueuesService } from './queues.service.js';
import {
  confirmPaymentSchema,
  correctTimestampSchema,
  openQueueSchema,
  overrideEntrySchema,
  qrSelfRegisterSchema,
  reasonOptionalSchema,
  registerWalkInSchema,
  updateDoctorAvailabilitySchema,
  updateQueueStatusSchema,
} from './queues.types.js';

const queueIdParams = z.object({ queueId: z.string().uuid('Invalid queue ID') });
const entryIdParams = z.object({ entryId: z.string().uuid('Invalid entry ID') });
const clinicSlugParams = z.object({
  clinicSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Invalid clinic slug'),
});
const accessTokenParams = z.object({
  accessToken: z.string().trim().min(16).max(128),
});

export function createQueuesRouter(
  requireAuth: RequestHandler,
  queuesService: ReturnType<typeof createQueuesService>,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const date =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : undefined;
      const doctorId =
        typeof req.query.doctorId === 'string' &&
        z.string().uuid().safeParse(req.query.doctorId).success
          ? req.query.doctorId
          : undefined;

      const queues = await queuesService.listQueues(req.auth!, {
        date,
        doctorId,
      });
      res.json({ queues });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    requireRole('admin', 'receptionist'),
    validateBody(openQueueSchema),
    async (req, res, next) => {
      try {
        const result = await queuesService.openQueue(req.auth!, req.body);
        res.status(result.created ? 201 : 200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:queueId',
    validateParams(queueIdParams),
    async (req, res, next) => {
      try {
        const snapshot = await queuesService.getQueueSnapshot(
          req.auth!,
          req.params.queueId,
        );
        res.json(snapshot);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:queueId/status',
    requireRole('admin', 'receptionist'),
    validateParams(queueIdParams),
    validateBody(updateQueueStatusSchema),
    async (req, res, next) => {
      try {
        const queue = await queuesService.updateQueueStatus(
          req.auth!,
          req.params.queueId,
          req.body,
        );
        res.json({ queue });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/:queueId/doctor-availability',
    validateParams(queueIdParams),
    validateBody(updateDoctorAvailabilitySchema),
    async (req, res, next) => {
      try {
        const queue = await queuesService.updateDoctorAvailability(
          req.auth!,
          req.params.queueId,
          req.body,
        );
        res.json({ queue });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:queueId/walk-ins',
    requireRole('admin', 'receptionist'),
    validateParams(queueIdParams),
    validateBody(registerWalkInSchema),
    async (req, res, next) => {
      try {
        const result = await queuesService.registerWalkIn(
          req.auth!,
          req.params.queueId,
          req.body,
        );
        res.status(result.replayed ? 200 : 201).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:queueId/call-next',
    validateParams(queueIdParams),
    async (req, res, next) => {
      try {
        const entry = await queuesService.callNext(
          req.auth!,
          req.params.queueId,
        );
        res.json({ entry });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:queueId/events',
    validateParams(queueIdParams),
    async (req, res, next) => {
      try {
        const events = await queuesService.listQueueEvents(
          req.auth!,
          req.params.queueId,
        );
        res.json({ events });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createQueueEntriesRouter(
  requireAuth: RequestHandler,
  queuesService: ReturnType<typeof createQueuesService>,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.post(
    '/:entryId/confirm-arrival',
    requireRole('admin', 'receptionist'),
    validateParams(entryIdParams),
    validateBody(reasonOptionalSchema),
    async (req, res, next) => {
      try {
        const entry = await queuesService.confirmArrival(
          req.auth!,
          req.params.entryId,
          req.body.reason,
        );
        res.json({ entry });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:entryId/confirm-payment',
    requireRole('admin', 'receptionist'),
    validateParams(entryIdParams),
    validateBody(confirmPaymentSchema),
    async (req, res, next) => {
      try {
        const result = await queuesService.confirmPayment(
          req.auth!,
          req.params.entryId,
          req.body.note,
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:entryId/start-consultation',
    validateParams(entryIdParams),
    async (req, res, next) => {
      try {
        const entry = await queuesService.startConsultation(
          req.auth!,
          req.params.entryId,
        );
        res.json({ entry });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:entryId/complete-consultation',
    validateParams(entryIdParams),
    async (req, res, next) => {
      try {
        const entry = await queuesService.completeConsultation(
          req.auth!,
          req.params.entryId,
        );
        res.json({ entry });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:entryId/cancel',
    requireRole('admin', 'receptionist'),
    validateParams(entryIdParams),
    validateBody(reasonOptionalSchema),
    async (req, res, next) => {
      try {
        const entry = await queuesService.cancelEntry(
          req.auth!,
          req.params.entryId,
          req.body.reason,
        );
        res.json({ entry });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:entryId/no-show',
    requireRole('admin', 'receptionist'),
    validateParams(entryIdParams),
    validateBody(reasonOptionalSchema),
    async (req, res, next) => {
      try {
        const entry = await queuesService.markNoShow(
          req.auth!,
          req.params.entryId,
          req.body.reason,
        );
        res.json({ entry });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:entryId/override',
    requireRole('admin', 'receptionist'),
    validateParams(entryIdParams),
    validateBody(overrideEntrySchema),
    async (req, res, next) => {
      try {
        const entry = await queuesService.overrideEntry(
          req.auth!,
          req.params.entryId,
          req.body,
        );
        res.json({ entry });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:entryId/correct-timestamp',
    requireRole('admin', 'receptionist'),
    validateParams(entryIdParams),
    validateBody(correctTimestampSchema),
    async (req, res, next) => {
      try {
        const entry = await queuesService.correctTimestamp(
          req.auth!,
          req.params.entryId,
          req.body,
        );
        res.json({ entry });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:entryId/events',
    validateParams(entryIdParams),
    async (req, res, next) => {
      try {
        const events = await queuesService.listEntryEvents(
          req.auth!,
          req.params.entryId,
        );
        res.json({ events });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export function createPublicQueueRouter(
  queuesService: ReturnType<typeof createQueuesService>,
  options: { qrRateLimitMax?: number; statusRateLimitMax?: number } = {},
): Router {
  const router = Router();

  const qrRegisterLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: options.qrRateLimitMax ?? 15,
    message: 'Too many QR registration attempts. Please wait a minute and try again.',
  });

  const statusLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: options.statusRateLimitMax ?? 60,
    message: 'Too many status requests. Please wait a moment and try again.',
  });

  router.get(
    '/clinics/:clinicSlug',
    statusLimiter,
    validateParams(clinicSlugParams),
    async (req, res, next) => {
      try {
        const info = await queuesService.getPublicClinicInfo(
          req.params.clinicSlug,
        );
        res.json(info);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/clinics/:clinicSlug/qr-register',
    qrRegisterLimiter,
    validateParams(clinicSlugParams),
    validateBody(qrSelfRegisterSchema),
    async (req, res, next) => {
      try {
        const result = await queuesService.registerQrWalkIn(
          req.params.clinicSlug,
          req.body,
        );
        res.status(result.replayed ? 200 : 201).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/patient-status/:accessToken',
    statusLimiter,
    validateParams(accessTokenParams),
    async (req, res, next) => {
      try {
        const status = await queuesService.getPatientStatusByToken(
          req.params.accessToken,
        );
        res.json(status);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
