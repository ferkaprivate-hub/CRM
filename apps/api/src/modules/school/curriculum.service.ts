import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { In } from 'typeorm';
import type { CopyCurriculumResultDto, CurriculumItemDto } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  ClassSubjectAssignment,
  CurriculumItem,
  Lesson,
  LessonType,
  SchoolClass,
  Subject,
} from '../../database/entities';
import type {
  CopyCurriculumDto,
  CreateCurriculumDto,
  CurriculumQueryDto,
  UpdateCurriculumDto,
} from './dto/school.dto';
import { SchoolAccessService } from './school-access.service';
import { SchoolConfigService } from './school-config.service';
import { className, lessonTypeRef, teacherName } from './school.serializers';

/**
 * What each grade studies and for how many lessons a week — the source of
 * truth the timetable and the grade journal are checked against.
 *
 * A curriculum row is (year, grade, subject, hours). Which classes of that
 * grade take it, and who teaches it in each, lives in
 * `class_subject_assignments`; the form edits both together.
 */
@Injectable()
export class CurriculumService {
  private readonly items: TenantRepository<CurriculumItem>;
  private readonly assignments: TenantRepository<ClassSubjectAssignment>;
  private readonly classes: TenantRepository<SchoolClass>;
  private readonly lessons: TenantRepository<Lesson>;
  private readonly subjects: TenantRepository<Subject>;
  private readonly lessonTypes: TenantRepository<LessonType>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly access: SchoolAccessService,
    private readonly config: SchoolConfigService,
  ) {
    this.items = repos.forEntity(CurriculumItem);
    this.assignments = repos.forEntity(ClassSubjectAssignment);
    this.classes = repos.forEntity(SchoolClass);
    this.lessons = repos.forEntity(Lesson);
    this.subjects = repos.forEntity(Subject);
    this.lessonTypes = repos.forEntity(LessonType);
  }

  async list(query: CurriculumQueryDto): Promise<CurriculumItemDto[]> {
    const items = await this.items.find({
      where: {
        academicYearId: query.academicYearId,
        ...(query.gradeLevel ? { gradeLevel: query.gradeLevel } : {}),
        ...(query.includeArchived === 'true' ? {} : { archived: false }),
      },
      relations: { subject: true, lessonType: true },
      order: { gradeLevel: 'ASC' },
    });
    const classes = await this.classes.find({ where: { academicYearId: query.academicYearId } });
    const classIds = classes.map((c) => c.id);
    const [assignments, lessons] = classIds.length
      ? await Promise.all([
          this.assignments.find({ where: { classId: In(classIds) }, relations: { teacher: true } }),
          this.lessons.find({ where: { classId: In(classIds) } }),
        ])
      : [[], []];

    // A teacher sees only the rows they teach.
    const teacher = await this.access.currentTeacher();

    const out: CurriculumItemDto[] = [];
    for (const item of items) {
      const gradeClasses = classes.filter((c) => c.gradeLevel === item.gradeLevel);
      const rows = assignments
        .filter((a) => a.subjectId === item.subjectId && gradeClasses.some((c) => c.id === a.classId))
        .map((a) => {
          const c = gradeClasses.find((x) => x.id === a.classId)!;
          return {
            assignmentId: a.id,
            classId: c.id,
            className: className(c),
            teacherId: a.teacherId,
            teacherName: teacherName(a.teacher),
            scheduledCount: lessons.filter((l) => l.classId === c.id && l.subjectId === item.subjectId).length,
          };
        })
        .sort((x, y) => x.className.localeCompare(y.className));
      if (teacher && !rows.some((r) => r.teacherId === teacher.id)) continue;
      out.push({
        id: item.id,
        academicYearId: item.academicYearId,
        gradeLevel: item.gradeLevel,
        subjectId: item.subjectId,
        subjectName: item.subject?.name ?? '',
        weeklyHours: item.weeklyHours,
        archived: item.archived,
        assignments: rows,
        ...lessonTypeRef(item.lessonTypeId, item.lessonType),
      });
    }
    return out.sort((a, b) => a.gradeLevel - b.gradeLevel || a.subjectName.localeCompare(b.subjectName));
  }

  private async findItem(id: string): Promise<CurriculumItem> {
    const item = await this.items.findOneById(id, { relations: { subject: true, lessonType: true } });
    if (!item) throw new NotFoundException(msg('notFound.curriculum'));
    return item;
  }

  /** The chosen classes must belong to this year and grade. */
  private async classesFor(yearId: string, gradeLevel: number, classIds: string[]): Promise<SchoolClass[]> {
    if (classIds.length === 0) return [];
    const found = await this.classes.find({ where: { id: In(classIds) } });
    for (const c of found) {
      if (c.academicYearId !== yearId || c.gradeLevel !== gradeLevel) {
        throw new BadRequestException(msg('school.classWrongGrade', { class: className(c), grade: gradeLevel }));
      }
    }
    if (found.length !== new Set(classIds).size) throw new NotFoundException(msg('notFound.schoolClass'));
    return found;
  }

  /**
   * Makes the assignment set for (subject, these classes) exactly `classIds`.
   * A class dropped from the list loses the subject's timetable lessons too —
   * the timetable may only hold assigned subjects. Grades are untouched.
   */
  private async syncAssignments(
    item: CurriculumItem,
    classIds: string[],
    teacherId: string | null | undefined,
  ): Promise<void> {
    const gradeClasses = await this.classes.find({
      where: { academicYearId: item.academicYearId, gradeLevel: item.gradeLevel },
    });
    const gradeClassIds = gradeClasses.map((c) => c.id);
    const existing = gradeClassIds.length
      ? await this.assignments.find({ where: { subjectId: item.subjectId, classId: In(gradeClassIds) } })
      : [];

    for (const a of existing) {
      if (!classIds.includes(a.classId)) {
        const orphaned = await this.lessons.find({ where: { classId: a.classId, subjectId: item.subjectId } });
        for (const l of orphaned) await this.lessons.delete(l.id);
        await this.assignments.delete(a.id);
      } else if (teacherId !== undefined && a.teacherId !== teacherId) {
        await this.assignments.update(a.id, { teacherId } as Partial<ClassSubjectAssignment>);
        const lessons = await this.lessons.find({ where: { classId: a.classId, subjectId: item.subjectId } });
        for (const l of lessons) await this.lessons.update(l.id, { teacherId } as Partial<Lesson>);
      }
    }
    for (const classId of classIds) {
      if (!existing.some((a) => a.classId === classId)) {
        await this.assignments.save(
          this.assignments.create({ classId, subjectId: item.subjectId, teacherId: teacherId ?? null }),
        );
      }
    }
  }

  async create(dto: CreateCurriculumDto): Promise<CurriculumItemDto> {
    await this.access.assertYearOpen(dto.academicYearId);
    let subjectId = dto.subjectId;
    if (!subjectId) {
      if (!dto.subjectName?.trim()) throw new BadRequestException(msg('school.subjectRequired'));
      subjectId = (await this.config.findOrCreateSubject(dto.subjectName)).id;
    } else if (!(await this.subjects.exists({ id: subjectId }))) {
      throw new NotFoundException(msg('notFound.subject'));
    }
    await this.classesFor(dto.academicYearId, dto.gradeLevel, dto.classIds);

    const item = await this.items.save(
      this.items.create({
        academicYearId: dto.academicYearId,
        gradeLevel: dto.gradeLevel,
        subjectId,
        weeklyHours: dto.weeklyHours,
        lessonTypeId: await this.resolveLessonType(dto.lessonTypeId),
      }),
    );
    await this.syncAssignments(item, dto.classIds, dto.teacherId ?? null);
    return this.one(item.id);
  }

  /** A type the school actually has, or its plain lesson when none is given. */
  private async resolveLessonType(id: string | null | undefined): Promise<string | null> {
    if (!id) return this.config.defaultLessonTypeId();
    await this.config.requireLessonType(id);
    return id;
  }

  async update(id: string, dto: UpdateCurriculumDto): Promise<CurriculumItemDto> {
    const item = await this.findItem(id);
    await this.access.assertYearOpen(item.academicYearId);
    const lessonTypeId = dto.lessonTypeId !== undefined ? await this.resolveLessonType(dto.lessonTypeId) : undefined;
    await this.items.update(id, {
      ...(dto.weeklyHours !== undefined ? { weeklyHours: dto.weeklyHours } : {}),
      ...(dto.archived !== undefined ? { archived: dto.archived } : {}),
      ...(lessonTypeId !== undefined ? { lessonTypeId } : {}),
    } as Partial<CurriculumItem>);

    // The timetable follows the curriculum: lessons already placed keep
    // teaching the same kind of lesson they were planned as.
    if (lessonTypeId !== undefined) {
      const classes = await this.classes.find({
        where: { academicYearId: item.academicYearId, gradeLevel: item.gradeLevel },
      });
      for (const c of classes) {
        const placed = await this.lessons.find({ where: { classId: c.id, subjectId: item.subjectId } });
        for (const l of placed) await this.lessons.update(l.id, { lessonTypeId } as Partial<Lesson>);
      }
    }

    if (dto.classIds !== undefined) {
      await this.classesFor(item.academicYearId, item.gradeLevel, dto.classIds);
      await this.syncAssignments(item, dto.classIds, dto.teacherId);
    } else if (dto.teacherId !== undefined) {
      const current = await this.one(id);
      await this.syncAssignments(item, current.assignments.map((a) => a.classId), dto.teacherId);
    }
    return this.one(id);
  }

  private async one(id: string): Promise<CurriculumItemDto> {
    const item = await this.findItem(id);
    const all = await this.list({ academicYearId: item.academicYearId, includeArchived: 'true' });
    const found = all.find((i) => i.id === id);
    if (!found) throw new NotFoundException(msg('notFound.curriculum'));
    return found;
  }

  /**
   * Creates the target year's curriculum from the source year as new rows —
   * history is never reused. Subjects and weekly hours always; teachers and
   * class assignments only if asked, matched by grade and section (7-A → 7-A).
   */
  async copy(dto: CopyCurriculumDto): Promise<CopyCurriculumResultDto> {
    if (dto.fromAcademicYearId === dto.toAcademicYearId) {
      throw new BadRequestException(msg('school.copySameYear'));
    }
    await this.access.requireYear(dto.fromAcademicYearId);
    await this.access.assertYearOpen(dto.toAcademicYearId);

    const [source, target] = await Promise.all([
      this.items.find({ where: { academicYearId: dto.fromAcademicYearId, archived: false } }),
      this.items.find({ where: { academicYearId: dto.toAcademicYearId } }),
    ]);
    const [sourceClasses, targetClasses] = await Promise.all([
      this.classes.find({ where: { academicYearId: dto.fromAcademicYearId } }),
      this.classes.find({ where: { academicYearId: dto.toAcademicYearId } }),
    ]);
    const sourceAssignments =
      dto.includeAssignments && sourceClasses.length
        ? await this.assignments.find({ where: { classId: In(sourceClasses.map((c) => c.id)) } })
        : [];

    let created = 0;
    let skipped = 0;
    for (const s of source) {
      if (target.some((t) => t.gradeLevel === s.gradeLevel && t.subjectId === s.subjectId)) {
        skipped++;
        continue;
      }
      const item = await this.items.save(
        this.items.create({
          academicYearId: dto.toAcademicYearId,
          gradeLevel: s.gradeLevel,
          subjectId: s.subjectId,
          weeklyHours: s.weeklyHours,
          lessonTypeId: s.lessonTypeId,
        }),
      );
      created++;

      if (dto.includeAssignments) {
        for (const a of sourceAssignments.filter((x) => x.subjectId === s.subjectId)) {
          const from = sourceClasses.find((c) => c.id === a.classId);
          if (!from || from.gradeLevel !== s.gradeLevel) continue;
          const to = targetClasses.find(
            (c) => c.gradeLevel === from.gradeLevel && c.section.toUpperCase() === from.section.toUpperCase(),
          );
          if (!to) continue;
          const exists = await this.assignments.exists({ classId: to.id, subjectId: item.subjectId });
          if (!exists) {
            await this.assignments.save(
              this.assignments.create({ classId: to.id, subjectId: item.subjectId, teacherId: a.teacherId }),
            );
          }
        }
      }
    }
    return { created, skipped };
  }
}
