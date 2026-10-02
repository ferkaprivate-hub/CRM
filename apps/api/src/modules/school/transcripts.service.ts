import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import type { TranscriptDto, TranscriptSnapshot } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { Admin, Organization, SchoolClass, Transcript, User } from '../../database/entities';
import type { CreateTranscriptDto } from './dto/school.dto';
import { SchoolAccessService } from './school-access.service';
import { teacherName, toTranscriptDto } from './school.serializers';
import { overallResult, StudentRecordsService } from './student-records.service';

/**
 * The Tabel: an official academic record for one student and one year (or one
 * period of it).
 *
 * Generation freezes a snapshot of exactly what is printed and gives it a
 * unique number, `TR-<year>-<6 digits>`. The school can later show what
 * document TR-2026-000123 said and when it was issued, even after grades move.
 */
@Injectable()
export class TranscriptsService {
  private readonly transcripts: TenantRepository<Transcript>;
  private readonly classes: TenantRepository<SchoolClass>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly records: StudentRecordsService,
    private readonly access: SchoolAccessService,
    private readonly tenant: TenantContext,
    @InjectDataSource('admin') private readonly adminDataSource: DataSource,
  ) {
    this.transcripts = repos.forEntity(Transcript);
    this.classes = repos.forEntity(SchoolClass);
  }

  private async nameOf(type: string, id: string): Promise<string | null> {
    const repo = this.adminDataSource.getRepository(type === 'admin' ? Admin : User);
    const row = await repo.findOne({ where: { id } });
    return row?.fullName ?? null;
  }

  private async nextNumber(): Promise<string> {
    const orgId = this.tenant.requireOrganizationId();
    // Serializes concurrent generation within one school, so two Tabels can't
    // read the same count and share a number.
    await this.tenant.manager?.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`transcript:${orgId}`]);
    const prefix = `TR-${new Date().getUTCFullYear()}-`;
    const count = await this.transcripts
      .createQueryBuilder('t')
      .andWhere('t.document_number LIKE :prefix', { prefix: `${prefix}%` })
      .getCount();
    return `${prefix}${String(count + 1).padStart(6, '0')}`;
  }

  async create(dto: CreateTranscriptDto): Promise<TranscriptDto> {
    const record = await this.records.academic(dto.studentId);
    const student = await this.records.requireStudent(dto.studentId);
    const year = record.yearsWithClass.find((y) => y.academicYearId === dto.academicYearId);
    if (!year || !year.classId) throw new BadRequestException(msg('school.transcriptNoClass'));

    const period = dto.gradingPeriodId ? year.periods.find((p) => p.id === dto.gradingPeriodId) : null;
    if (dto.gradingPeriodId && !period) throw new BadRequestException(msg('school.periodOtherYear'));
    const shownPeriods = period ? [period] : year.periods;

    const rows = year.subjects.map((s) => ({
      subjectName: s.subjectName,
      periods: shownPeriods.map((p) => s.periodFinals[p.id] ?? null),
      final: period ? (s.periodFinals[period.id] ?? null) : s.yearFinal,
    }));

    const schoolClass = await this.classes.findOne({ where: { id: year.classId }, relations: { classTeacher: true } });
    const organization = await this.adminDataSource
      .getRepository(Organization)
      .findOne({ where: { id: this.tenant.requireOrganizationId() } });

    const snapshot: TranscriptSnapshot = {
      schoolName: organization?.name ?? '',
      student: {
        fullName: `${student.firstName} ${student.lastName}`.trim(),
        studentNumber: student.studentNumber,
        dateOfBirth: student.dateOfBirth,
      },
      academicYearName: year.academicYearName,
      gradeLevel: year.gradeLevel,
      className: year.className,
      classTeacherName: teacherName(schoolClass?.classTeacher),
      periodName: period?.name ?? null,
      periods: shownPeriods.map((p) => ({ id: p.id, name: p.name })),
      rows,
      overall: overallResult(rows.map((r) => r.final)),
    };

    const actor = this.access.actor();
    const saved = await this.transcripts.save(
      this.transcripts.create({
        studentId: dto.studentId,
        academicYearId: dto.academicYearId,
        gradingPeriodId: period?.id ?? null,
        documentNumber: await this.nextNumber(),
        snapshot,
        generatedByType: actor.type,
        generatedById: actor.id,
      }),
    );
    return toTranscriptDto(saved, await this.nameOf(actor.type, actor.id));
  }

  async findOne(id: string): Promise<TranscriptDto> {
    const t = await this.transcripts.findOneById(id);
    if (!t) throw new NotFoundException(msg('notFound.transcript'));
    return toTranscriptDto(t, await this.nameOf(t.generatedByType, t.generatedById));
  }

  async listForStudent(studentId: string): Promise<TranscriptDto[]> {
    const rows = await this.transcripts.find({ where: { studentId }, order: { createdAt: 'DESC' } });
    return Promise.all(rows.map(async (t) => toTranscriptDto(t, await this.nameOf(t.generatedByType, t.generatedById))));
  }
}
