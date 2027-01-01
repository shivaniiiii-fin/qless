import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  CLINIC_A_ID,
  CLINIC_B_ID,
  createInMemoryTestContext,
  TEST_PASSWORD,
} from './testHelpers.js';

async function loginAs(
  app: Parameters<typeof request>[0],
  email: string,
) {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/v1/auth/login')
    .send({ email, password: TEST_PASSWORD });
  expect(res.status).toBe(200);
  return agent;
}

describe('RBAC permissions and clinic-level isolation', () => {
  it('blocks Clinic A users from reading or updating Clinic B data', async () => {
    const { app } = await createInMemoryTestContext();
    const adminA = await loginAs(app, 'admin.a@qless.test');

    const ownClinic = await adminA.get(`/api/v1/clinics/${CLINIC_A_ID}`);
    expect(ownClinic.status).toBe(200);
    expect(ownClinic.body.clinic.id).toBe(CLINIC_A_ID);

    const otherClinicRead = await adminA.get(`/api/v1/clinics/${CLINIC_B_ID}`);
    expect(otherClinicRead.status).toBe(403);

    const otherClinicWrite = await adminA
      .patch(`/api/v1/clinics/${CLINIC_B_ID}`)
      .send({ remoteJoiningEnabled: false });
    expect(otherClinicWrite.status).toBe(403);
  });

  it('enforces admin-only mutations for clinics, departments, doctors, and staff', async () => {
    const { app } = await createInMemoryTestContext();
    const receptionA = await loginAs(app, 'reception.a@qless.test');
    const doctorA = await loginAs(app, 'doctor.a@qless.test');

    // Receptionist & doctor can read their own clinic profile
    expect((await receptionA.get(`/api/v1/clinics/${CLINIC_A_ID}`)).status).toBe(
      200,
    );
    expect((await doctorA.get(`/api/v1/clinics/${CLINIC_A_ID}`)).status).toBe(200);

    // Receptionist & doctor cannot update clinic settings
    expect(
      (
        await receptionA
          .patch(`/api/v1/clinics/${CLINIC_A_ID}`)
          .send({ remoteJoiningEnabled: true })
      ).status,
    ).toBe(403);
    expect(
      (
        await doctorA
          .patch(`/api/v1/clinics/${CLINIC_A_ID}`)
          .send({ remoteJoiningEnabled: true })
      ).status,
    ).toBe(403);

    // Receptionist & doctor cannot manage departments, doctors, or staff
    expect(
      (await receptionA.post('/api/v1/departments').send({ name: 'ENT' })).status,
    ).toBe(403);
    expect(
      (await doctorA.post('/api/v1/doctors').send({ fullName: 'Dr. Test' })).status,
    ).toBe(403);
    expect((await receptionA.get('/api/v1/staff')).status).toBe(403);
    expect((await doctorA.get('/api/v1/staff')).status).toBe(403);
  });

  it('isolates departments and staff lists strictly by clinic', async () => {
    const { app } = await createInMemoryTestContext();
    const adminA = await loginAs(app, 'admin.a@qless.test');
    const adminB = await loginAs(app, 'admin.b@qless.test');

    const deptA = await adminA
      .post('/api/v1/departments')
      .send({ name: 'Pediatrics', defaultConsultDurationMinutes: 12 });
    expect(deptA.status).toBe(201);

    const listB = await adminB.get('/api/v1/departments');
    expect(listB.status).toBe(200);
    expect(listB.body.departments).toEqual([]);

    // Clinic B admin cannot modify Clinic A's department
    const crossUpdate = await adminB
      .patch(`/api/v1/departments/${deptA.body.department.id}`)
      .send({ name: 'Hijacked' });
    expect(crossUpdate.status).toBe(404);

    // Clinic B admin only sees Clinic B staff
    const staffB = await adminB.get('/api/v1/staff');
    expect(staffB.status).toBe(200);
    expect(staffB.body.staff.length).toBe(1);
    expect(staffB.body.staff[0].clinicId).toBe(CLINIC_B_ID);
    expect(staffB.body.staff[0].passwordHash).toBeUndefined();
  });

  it('keeps separate doctor operational settings per clinic and blocks cross-clinic department links', async () => {
    const { app } = await createInMemoryTestContext();
    const adminA = await loginAs(app, 'admin.a@qless.test');
    const adminB = await loginAs(app, 'admin.b@qless.test');

    const deptA = await adminA
      .post('/api/v1/departments')
      .send({ name: 'General Medicine' });
    expect(deptA.status).toBe(201);

    // Create Dr. Mehta in Clinic A with 10 min duration and Room 101
    const docInA = await adminA.post('/api/v1/doctors').send({
      fullName: 'Dr. Anita Mehta',
      specialty: 'General Physician',
      departmentId: deptA.body.department.id,
      defaultConsultDurationMinutes: 10,
      roomLabel: 'Room 101',
      consultationFeeDisplay: 500,
    });
    expect(docInA.status).toBe(201);
    const doctorId = docInA.body.doctor.doctorId;

    // Clinic B cannot see Dr. Mehta before association
    const beforeLink = await adminB.get(`/api/v1/doctors/${doctorId}`);
    expect(beforeLink.status).toBe(404);

    // Clinic B cannot link Clinic A's department ID to Dr. Mehta
    const badDeptLink = await adminB.post('/api/v1/doctors/associations').send({
      doctorId,
      departmentId: deptA.body.department.id,
      defaultConsultDurationMinutes: 20,
    });
    expect(badDeptLink.status).toBe(400);

    // Clinic B links Dr. Mehta with its own independent settings (20 min, Room B-4)
    const docInB = await adminB.post('/api/v1/doctors/associations').send({
      doctorId,
      defaultConsultDurationMinutes: 20,
      roomLabel: 'Room B-4',
      consultationFeeDisplay: 800,
    });
    expect(docInB.status).toBe(201);
    expect(docInB.body.doctor.defaultConsultDurationMinutes).toBe(20);
    expect(docInB.body.doctor.roomLabel).toBe('Room B-4');

    // Updating settings in Clinic B must NOT affect Clinic A
    const updatedB = await adminB
      .patch(`/api/v1/doctors/${doctorId}/settings`)
      .send({ defaultConsultDurationMinutes: 25, isAcceptingQueue: false });
    expect(updatedB.status).toBe(200);
    expect(updatedB.body.doctor.defaultConsultDurationMinutes).toBe(25);

    const checkA = await adminA.get(`/api/v1/doctors/${doctorId}`);
    expect(checkA.status).toBe(200);
    expect(checkA.body.doctor.defaultConsultDurationMinutes).toBe(10);
    expect(checkA.body.doctor.roomLabel).toBe('Room 101');
    expect(checkA.body.doctor.isAcceptingQueue).toBe(true);
  });

  it('prevents invalid UUID parameters from reaching data stores', async () => {
    const { app } = await createInMemoryTestContext();
    const adminA = await loginAs(app, 'admin.a@qless.test');

    const badClinicId = await adminA.get('/api/v1/clinics/not-a-uuid');
    expect(badClinicId.status).toBe(400);

    const badDeptId = await adminA
      .patch('/api/v1/departments/not-a-uuid')
      .send({ name: 'X-Ray' });
    expect(badDeptId.status).toBe(400);
  });

  it('prevents non-doctor staff from being linked to a doctor profile and prevents self-deactivation', async () => {
    const { app } = await createInMemoryTestContext();
    const adminA = await loginAs(app, 'admin.a@qless.test');

    const invalidRoleLink = await adminA.post('/api/v1/staff').send({
      email: 'desk@qless.test',
      password: TEST_PASSWORD,
      fullName: 'Front Desk',
      role: 'receptionist',
      doctorId: '33333333-3333-4333-8333-333333333333',
    });
    expect(invalidRoleLink.status).toBe(400);

    const selfDeactivate = await adminA
      .patch('/api/v1/staff/aaaa1111-1111-4111-8111-111111111111')
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(400);
  });
});
