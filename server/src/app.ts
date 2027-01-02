import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import type { AppConfig } from './config/env.js';
import type { DatabaseHandle } from './config/database.js';
import { createRequireAuth } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import {
  createHealthRouter,
  type DatabaseHealthChecker,
} from './modules/health/health.routes.js';
import {
  createPgClinicsRepository,
  type ClinicsRepository,
} from './modules/clinics/clinics.repository.js';
import { createClinicsService } from './modules/clinics/clinics.service.js';
import { createClinicsRouter } from './modules/clinics/clinics.routes.js';
import {
  createPgDepartmentsRepository,
  type DepartmentsRepository,
} from './modules/departments/departments.repository.js';
import { createDepartmentsService } from './modules/departments/departments.service.js';
import { createDepartmentsRouter } from './modules/departments/departments.routes.js';
import {
  createPgDoctorsRepository,
  type DoctorsRepository,
} from './modules/doctors/doctors.repository.js';
import { createDoctorsService } from './modules/doctors/doctors.service.js';
import { createDoctorsRouter } from './modules/doctors/doctors.routes.js';
import {
  createPgStaffRepository,
  type StaffRepository,
} from './modules/staff/staff.repository.js';
import { createStaffService } from './modules/staff/staff.service.js';
import { createStaffRouter } from './modules/staff/staff.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import {
  createPgQueuesRepository,
  type QueuesRepository,
} from './modules/queues/queues.repository.js';
import { createQueuesService } from './modules/queues/queues.service.js';
import {
  createPublicQueueRouter,
  createQueueEntriesRouter,
  createQueuesRouter,
} from './modules/queues/queues.routes.js';

export interface AppDependencies {
  config: AppConfig;
  dbChecker: DatabaseHealthChecker;
  clinicsRepo: ClinicsRepository;
  departmentsRepo: DepartmentsRepository;
  doctorsRepo: DoctorsRepository;
  staffRepo: StaffRepository;
  queuesRepo: QueuesRepository;
  passwordSaltRounds?: number;
  qrRateLimitMax?: number;
  statusRateLimitMax?: number;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser requests (no Origin header) and explicitly configured origins.
        if (!origin || deps.config.clientOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const requireAuth = createRequireAuth({
    jwtSecret: deps.config.jwtSecret,
    cookieName: deps.config.cookieName,
  });

  const clinicsService = createClinicsService(deps.clinicsRepo);
  const departmentsService = createDepartmentsService(deps.departmentsRepo);
  const doctorsService = createDoctorsService(
    deps.doctorsRepo,
    deps.departmentsRepo,
  );
  const staffService = createStaffService(
    deps.staffRepo,
    deps.doctorsRepo,
    deps.passwordSaltRounds,
  );
  const authService = createAuthService(deps.staffRepo, {
    jwtSecret: deps.config.jwtSecret,
    jwtExpiresIn: deps.config.jwtExpiresIn,
  });
  const queuesService = createQueuesService(
    deps.queuesRepo,
    deps.clinicsRepo,
    deps.doctorsRepo,
    deps.departmentsRepo,
  );

  app.use('/api/v1/health', createHealthRouter(deps.dbChecker));
  app.use(
    '/api/v1/auth',
    createAuthRouter(requireAuth, authService, {
      cookieName: deps.config.cookieName,
      cookieSecure: deps.config.cookieSecure,
    }),
  );
  app.use('/api/v1/clinics', createClinicsRouter(requireAuth, clinicsService));
  app.use(
    '/api/v1/departments',
    createDepartmentsRouter(requireAuth, departmentsService),
  );
  app.use('/api/v1/doctors', createDoctorsRouter(requireAuth, doctorsService));
  app.use('/api/v1/staff', createStaffRouter(requireAuth, staffService));
  app.use('/api/v1/queues', createQueuesRouter(requireAuth, queuesService));
  app.use(
    '/api/v1/queue-entries',
    createQueueEntriesRouter(requireAuth, queuesService),
  );
  app.use(
    '/api/v1/public',
    createPublicQueueRouter(queuesService, {
      qrRateLimitMax: deps.qrRateLimitMax,
      statusRateLimitMax: deps.statusRateLimitMax,
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export function createProductionApp(
  config: AppConfig,
  db: DatabaseHandle,
): Express {
  return createApp({
    config,
    dbChecker: db,
    clinicsRepo: createPgClinicsRepository(db),
    departmentsRepo: createPgDepartmentsRepository(db),
    doctorsRepo: createPgDoctorsRepository(db),
    staffRepo: createPgStaffRepository(db),
    queuesRepo: createPgQueuesRepository(db),
  });
}
