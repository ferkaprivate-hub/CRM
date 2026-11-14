import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import type {
  ClassMemberDto,
  ClassSubjectDto,
  SchoolClassDto,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  ClassSubjectAssignment,
  Course,
  CurriculumItem,
  Lesson,
  SchoolClass,
  Student,
  StudentClassHistory,
  StudentExit,
} from '../../database/entities';
import type {
  AddClassStudentsDto,
  ClassListQueryDto,
  CreateSchoolClassDto,
  RemoveFromSchoolDto,
  TransferStudentDto,
  UpdateSchoolClassDto,
} from './dto/school.dto';
import { SchoolAccessService } from './school-access.service';
import { SchoolGroupDatesService } from './school-group-dates.service';
import { className, lessonTypeRef, teacherName } from './school.serializers';

const fullName = (s: Pick<Student, 'firstName' | 'lastName'>) => `${s.firstName} ${s.lastName}`.trim();

export interface TransferResult {
  studentId: string;
  studentName: string;
  fromClass: string;
  toClass: string;
  date: string;
}

export interface RemovalResult {
  studentId: string;
  studentName: string;
  date: string;
}

@Injectable()
export class ClassesService {
  private readonly classes: TenantRepository<SchoolClass>;
  private readonly history: TenantRepository<StudentClassHistory>;
  private readonly students: TenantRepository<Student>;
  private readonly exits: TenantRepository<StudentExit>;
  private readonly assignments: TenantRepository<ClassSubjectAssignment>;
  private readonly curriculum: TenantRepository<CurriculumItem>;
  private readonly lessons: TenantRepository<Lesson>;
  private readonly courses: TenantRepository<Course>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly access: SchoolAccessService,
    private readonly groupDates: SchoolGroupDatesService,
  ) {
    this.classes = repos.forEntity(SchoolClass);
    this.history = repos.forEntity(StudentClassHistory);
    this.students = repos.forEntity(Student);
    this.exits = repos.forEntity(StudentExit);
    this.assignments = repos.forEntity(ClassSubjectAssignment);
    this.curriculum = repos.forEntity(CurriculumItem);
    this.lessons = repos.forEntity(Lesson);
    this.courses = repos.forEntity(Course);
  }

  async requireClass(id: string): Promise<SchoolClass> {
    const found = await this.classes.findOne({
      where: { id },
      relations: { academicYear: true, classTeacher: true, course: true },
    });
    if (!found) throw new NotFoundException(msg('notFound.schoolClass'));
    return found;
  }

  private async openCounts(classIds: string[]): Promise<Map<string, number>> {
    if (classIds.length === 0) return new Map();
    const rows = await this.history
      .createQueryBuilder('h')
      .select('h.class_id', 'classId')
      .addSelect('COUNT(*)', 'count')
      .andWhere('h.end_date IS NULL')
      .andWhere('h.class_id IN (:...ids)', { ids: classIds })
      .groupBy('h.class_id')
      .getRawMany<{ classId: string; count: string }>();
    return new Map(rows.map((r) => [r.classId, Number(r.count)]));
  }

  private toDto(c: SchoolClass, studentCount: number): SchoolClassDto {
    return {
      id: c.id,
      academicYearId: c.academicYearId,
      academicYearName: c.academicYear?.name ?? '',
      gradeLevel: c.gradeLevel,
      section: c.section,
      name: className(c),
      classTeacherId: c.classTeacherId,
      classTeacherName: teacherName(c.classTeacher),
      courseId: c.courseId,
      courseName: c.course?.name ?? null,
      studentCount,
      createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt),
    };
  }

  async list(query: ClassListQueryDto): Promise<SchoolClassDto[]> {
    const rows = await this.classes.find({
      where: {
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
        ...(query.gradeLevel ? { gradeLevel: query.gradeLevel } : {}),
      },
      relations: { academicYear: true, classTeacher: true, course: true },
      order: { gradeLevel: 'ASC', section: 'ASC' },
    });
    const term = query.search?.trim().toLowerCase();
    const filtered = term
      ? rows.filter(
          (c) =>
            className(c).toLowerCase().includes(term) ||
            (teacherName(c.classTeacher) ?? '').toLowerCase().includes(term),
        )
      : rows;
    const counts = await this.openCounts(filtered.map((c) => c.id));
    return filtered.map((c) => this.toDto(c, counts.get(c.id) ?? 0));
  }

  /**
   * Say which group a class belongs to, or none. Both groups' end dates follow,
   * since a group ends with the school year of its classes.
   */
  async setGroup(id: string, courseId: string | null): Promise<SchoolClassDto> {
    const before = await this.requireClass(id);
    if (courseId && !(await this.courses.findOneById(courseId))) {
      throw new NotFoundException(msg('notFound.group'));
    }
    await this.classes.update(id, { courseId });
    await this.groupDates.sync([before.courseId, courseId]);
    return this.findOne(id);
  }

  async findOne(id: string): Promise<SchoolClassDto> {
    const c = await this.requireClass(id);
    const counts = await this.openCounts([c.id]);
    return this.toDto(c, counts.get(c.id) ?? 0);
  }

  async create(dto: CreateSchoolClassDto): Promise<SchoolClassDto> {
    await this.access.assertYearOpen(dto.academicYearId);
    const saved = await this.classes.save(
      this.classes.create({
        academicYearId: dto.academicYearId,
        gradeLevel: dto.gradeLevel,
        section: dto.section.trim().toUpperCase(),
        classTeacherId: dto.classTeacherId ?? null,
      }),
    );
    return this.findOne(saved.id);
  }

  async update(id: string, dto: UpdateSchoolClassDto): Promise<SchoolClassDto> {
    const c = await this.requireClass(id);
    await this.access.assertYearOpen(c.academicYear);
    await this.classes.update(id, {
      ...(dto.section !== undefined ? { section: dto.section.trim().toUpperCase() } : {}),
      ...(dto.classTeacherId !== undefined ? { classTeacherId: dto.classTeacherId } : {}),
    } as Partial<SchoolClass>);
    return this.findOne(id);
  }

  /** Only a class with no history can go; the database refuses otherwise. */
  async remove(id: string): Promise<SchoolClassDto> {
    const current = await this.findOne(id);
    await this.classes.delete(id);
    await this.groupDates.sync([current.courseId]);
    return current;
  }

  // ── Membership ────────────────────────────────────────────────────────

  async members(classId: string): Promise<ClassMemberDto[]> {
    await this.requireClass(classId);
    const rows = await this.history.find({
      where: { classId, endDate: IsNull() },
      relations: { student: true },
    });
    return rows
      .map((h) => ({
        historyId: h.id,
        studentId: h.studentId,
        fullName: fullName(h.student),
        studentNumber: h.student.studentNumber,
        status: h.student.status,
        startDate: h.startDate,
      }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  async addStudents(classId: string, dto: AddClassStudentsDto): Promise<ClassMemberDto[]> {
    const c = await this.requireClass(classId);
    await this.access.assertYearOpen(c.academicYear);

    const students = await this.students.find({ where: { id: In(dto.studentIds) } });
    if (students.length !== new Set(dto.studentIds).size) {
      throw new NotFoundException(msg('notFound.student'));
    }
    const open = await this.history.find({
      where: { studentId: In(dto.studentIds), academicYearId: c.academicYearId, endDate: IsNull() },
      relations: { schoolClass: true },
    });

    for (const s of students) {
      if (s.status !== 'active') {
        throw new BadRequestException(msg('school.studentNotActive', { student: fullName(s) }));
      }
      const already = open.find((h) => h.studentId === s.id);
      if (already) {
        throw new ConflictException(
          msg('school.alreadyInClass', { student: fullName(s), class: className(already.schoolClass) }),
        );
      }
    }

    await this.history.save(
      students.map((s) =>
        this.history.create({
          studentId: s.id,
          classId,
          academicYearId: c.academicYearId,
          startDate: dto.startDate,
        }),
      ),
    );
    return this.members(classId);
  }

  /**
   * Moves a student to another class of the same academic year: the current
   * membership ends on `date` and a new one starts on `date`. Nothing is
   * overwritten — the old class stays in the student's history.
   */
  async transfer(studentId: string, dto: TransferStudentDto): Promise<TransferResult> {
    const student = await this.students.findOneById(studentId);
    if (!student) throw new NotFoundException(msg('notFound.student'));
    const target = await this.requireClass(dto.toClassId);
    await this.access.assertYearOpen(target.academicYear);

    const open = await this.history.findOne({
      where: { studentId, academicYearId: target.academicYearId, endDate: IsNull() },
      relations: { schoolClass: true },
    });
    if (!open) {
      const elsewhere = await this.history.exists({ studentId, endDate: IsNull() });
      throw new BadRequestException(msg(elsewhere ? 'school.transferOtherYear' : 'school.notInClass'));
    }
    if (open.classId === target.id) throw new BadRequestException(msg('school.transferSameClass'));
    if (dto.date < open.startDate) {
      throw new BadRequestException(msg('school.dateBeforeStart', { date: open.startDate }));
    }

    await this.history.update(open.id, { endDate: dto.date, endReason: 'transfer' } as Partial<StudentClassHistory>);
    await this.history.save(
      this.history.create({
        studentId,
        classId: target.id,
        academicYearId: target.academicYearId,
        startDate: dto.date,
      }),
    );
    return {
      studentId,
      studentName: fullName(student),
      fromClass: className(open.schoolClass),
      toClass: className(target),
      date: dto.date,
    };
  }

  /**
   * The student leaves the school on `date`. Every open membership ends, the
   * status becomes `transferred`, and the departure is recorded. Grades,
   * history and Tabels all stay — nothing is deleted.
   */
  async removeFromSchool(studentId: string, dto: RemoveFromSchoolDto): Promise<RemovalResult> {
    const student = await this.students.findOneById(studentId);
    if (!student) throw new NotFoundException(msg('notFound.student'));

    const open = await this.history.find({ where: { studentId, endDate: IsNull() } });
    for (const h of open) {
      if (dto.date < h.startDate) {
        throw new BadRequestException(msg('school.dateBeforeStart', { date: h.startDate }));
      }
    }
    for (const h of open) {
      await this.history.update(h.id, { endDate: dto.date, endReason: 'removed' } as Partial<StudentClassHistory>);
    }
    await this.students.update(studentId, { status: 'transferred' } as Partial<Student>);
    await this.exits.save(
      this.exits.create({
        studentId,
        exitDate: dto.date,
        reason: dto.reason?.trim() || null,
        destinationSchool: dto.destinationSchool?.trim() || null,
      }),
    );
    return { studentId, studentName: fullName(student), date: dto.date };
  }

  // ── Subjects of a class ───────────────────────────────────────────────

  async subjects(classId: string): Promise<ClassSubjectDto[]> {
    const c = await this.requireClass(classId);
    const [assignments, curriculum, lessons] = await Promise.all([
      this.assignments.find({ where: { classId }, relations: { subject: true, teacher: true } }),
      this.curriculum.find({
        where: { academicYearId: c.academicYearId, gradeLevel: c.gradeLevel },
        relations: { lessonType: true },
      }),
      this.lessons.find({ where: { classId } }),
    ]);
    const planned = new Map(curriculum.map((ci) => [ci.subjectId, ci]));
    return assignments
      .map((a) => ({
        assignmentId: a.id,
        subjectId: a.subjectId,
        subjectName: a.subject?.name ?? '',
        teacherId: a.teacherId,
        teacherName: teacherName(a.teacher),
        weeklyHours: planned.get(a.subjectId)?.weeklyHours ?? 0,
        scheduledCount: lessons.filter((l) => l.subjectId === a.subjectId).length,
        ...lessonTypeRef(
          planned.get(a.subjectId)?.lessonTypeId ?? null,
          planned.get(a.subjectId)?.lessonType,
        ),
      }))
      .sort((x, y) => x.subjectName.localeCompare(y.subjectName));
  }

  /**
   * Changes who teaches a subject in one class. The class's existing lessons of
   * that subject move to the new teacher too; if that clashes with the new
   * teacher's timetable, the database's conflict index refuses the whole change.
   */
  async updateAssignment(id: string, teacherId: string | null): Promise<ClassSubjectDto[]> {
    const assignment = await this.assignments.findOne({ where: { id }, relations: { schoolClass: { academicYear: true } } });
    if (!assignment) throw new NotFoundException(msg('notFound.assignment'));
    await this.access.assertYearOpen(assignment.schoolClass.academicYear);
    await this.assignments.update(id, { teacherId } as Partial<ClassSubjectAssignment>);
    const lessons = await this.lessons.find({
      where: { classId: assignment.classId, subjectId: assignment.subjectId },
    });
    for (const l of lessons) await this.lessons.update(l.id, { teacherId } as Partial<Lesson>);
    return this.subjects(assignment.classId);
  }
}
