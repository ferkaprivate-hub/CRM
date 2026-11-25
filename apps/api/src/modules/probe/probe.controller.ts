import {
  Controller,
  Get,
  Headers,
  InternalServerErrorException,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Public } from '../../common/decorators/public.decorator';
import { DataSource } from 'typeorm';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { TenantContext } from '../../common/tenant/tenant-context';
import { Student } from '../../database/entities';
import { DebtorsTelegramSweep } from '../debtors/debtors-telegram.sweep';

/**
 * Temporary scaffolding that proves the tenant machinery works end to end,
 * before there is any auth to prove it through.
 *
 * Registered only when NODE_ENV is not production, and deleted once the real
 * modules and their two-organization seed exist.
 */
@Public()
@Controller('probe')
export class ProbeController {
  constructor(
    private readonly repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly debtorLists: DebtorsTelegramSweep,
  ) {}

  /** The morning debtor lists, now rather than at 10:00. Development only. */
  @Post('debtors-telegram')
  debtorsTelegram() {
    return this.debtorLists.run({ anyTime: true });
  }

  /** Which organization the request is bound to, and how it got there. */
  @Get('context')
  context(): Record<string, unknown> {
    return {
      organizationId: this.tenant.organizationId,
      actor: this.tenant.actor,
      requestId: this.tenant.requestId,
      hasTransactionalManager: Boolean(this.tenant.manager),
    };
  }

  /**
   * Reads students through the tenant repository. The caller supplies no
   * filter — if the result is scoped, that is the machinery doing it.
   */
  @Get('students')
  async students(): Promise<Record<string, unknown>> {
    const repo = this.repos.forEntity(Student);
    const rows = await repo.find({ order: { firstName: 'ASC' } });
    return {
      organizationId: this.tenant.organizationId,
      count: rows.length,
      students: rows.map((s) => `${s.firstName} ${s.lastName}`),
    };
  }

  /** The same read expressed as a query builder, which RLS also has to admit. */
  @Get('students-qb')
  async studentsViaBuilder(): Promise<Record<string, unknown>> {
    const rows = await this.repos
      .forEntity(Student)
      .createQueryBuilder('student')
      .select(['student.firstName', 'student.lastName'])
      .orderBy('student.first_name', 'ASC')
      .getMany();
    return { count: rows.length, students: rows.map((s) => `${s.firstName} ${s.lastName}`) };
  }

  /**
   * Deliberately clobbers the tenant predicate with `.where()` instead of
   * `.andWhere()`. The development-only SQL assertion must catch it.
   */
  @Get('assert-unscoped')
  async assertUnscoped(): Promise<Record<string, unknown>> {
    const qb = this.repos.forEntity(Student).createQueryBuilder('student');
    qb.where('1 = 1');
    try {
      await qb.getMany();
      return { assertionFired: false, note: 'BAD — the unscoped query was allowed to run' };
    } catch (error) {
      return {
        assertionFired: true,
        message: error instanceof Error ? error.message.split('\n')[0] : String(error),
      };
    }
  }

  /**
   * Raw SQL on the crm_app pool with no `app.org_id` set on that connection.
   * RLS alone decides the answer here; it must be zero.
   */
  @Get('rls-bare')
  async rlsBare(): Promise<Record<string, unknown>> {
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    try {
      const rows = await runner.query('SELECT count(*)::int AS n FROM students');
      const who = await runner.query('SELECT current_user AS who');
      return {
        connectedAs: who[0].who,
        visibleStudents: rows[0].n,
        note: 'Must be 0: this connection never had app.org_id set.',
      };
    } finally {
      await runner.release();
    }
  }

  /**
   * Triggers a real constraint violation so the error filter can be inspected.
   *
   * Postgres puts the offending row's values in `error.detail`; the response
   * must carry a human sentence and nothing else, with the raw detail confined
   * to the server log.
   */
  @Get('pg-error')
  async pgError(@Query('kind') kind = 'check'): Promise<never> {
    const repo = this.repos.forEntity(Student);
    const manager = this.tenant.manager ?? this.dataSource.manager;

    if (kind === 'unique') {
      // Two identical monthly bills: violates ux_payments_monthly.
      const student = await repo.find({ take: 1 });
      if (!student.length) throw new InternalServerErrorException('Seed a student first.');
      const org = this.tenant.requireOrganizationId();
      const course = await manager.query(
        'SELECT id FROM courses WHERE organization_id = $1 LIMIT 1',
        [org],
      );
      if (!course.length) throw new InternalServerErrorException('Seed a course first.');
      for (let i = 0; i < 2; i++) {
        await manager.query(
          `INSERT INTO payments (organization_id, student_id, course_id, amount, amount_paid, billing_month, payment_type, status)
           VALUES ($1, $2, $3, 100000, 0, '2026-07-01', 'monthly', 'pending')`,
          [org, student[0].id, course[0].id],
        );
      }
    }

    // Violates ck_students_status.
    await manager.query(
      `INSERT INTO students (organization_id, first_name, last_name, status) VALUES ($1, 'Bad', 'Status', 'deleted')`,
      [this.tenant.requireOrganizationId()],
    );
    throw new InternalServerErrorException('unreachable');
  }

  /**
   * Inserts a student, then fails. Because POST is a mutating verb the
   * interceptor wraps it in a transaction, so the student must NOT survive.
   */
  @Post('rollback')
  async rollback(): Promise<never> {
    const repo = this.repos.forEntity(Student);
    await repo.save(repo.create({ firstName: 'Rolled', lastName: 'Back', status: 'active' }));
    throw new InternalServerErrorException('deliberate failure after a successful insert');
  }

  /** Writes through the tenant repository, which stamps the organization. */
  @Get('write')
  async write(@Query('name') name = 'Probe'): Promise<Record<string, unknown>> {
    const repo = this.repos.forEntity(Student);
    const saved = await repo.save(
      repo.create({ firstName: name, lastName: 'Probe', status: 'active' }),
    );
    return { id: saved.id, stampedOrganizationId: saved.organizationId };
  }

  /**
   * Attempts to write into an organization other than the request's. The
   * subscriber must refuse before the statement is ever sent.
   */
  @Get('write-cross-tenant')
  async writeCrossTenant(@Headers('x-target-org') targetOrg: string): Promise<
    Record<string, unknown>
  > {
    if (!targetOrg) throw new InternalServerErrorException('Send an x-target-org header.');
    const repo = this.repos.forEntity(Student);
    const entity = repo.create({ firstName: 'Cross', lastName: 'Tenant', status: 'active' });
    entity.organizationId = targetOrg;
    try {
      await repo.unsafeRepository.save(entity);
      return { blocked: false, note: 'BAD — a cross-tenant write succeeded' };
    } catch (error) {
      return { blocked: true, message: error instanceof Error ? error.message : String(error) };
    }
  }
}
