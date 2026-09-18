import { ForbiddenException, Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import type { TeacherHomeDto } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { ClassSubjectAssignment, Lesson, StudentClassHistory } from '../../database/entities';
import { LessonSessionsService } from './lesson-sessions.service';
import { SchoolAccessService } from './school-access.service';
import { className, toLessonDto } from './school.serializers';

/** What a signed-in teacher sees first: their classes and their week. */
@Injectable()
export class TeacherHomeService {
  private readonly assignments: TenantRepository<ClassSubjectAssignment>;
  private readonly lessons: TenantRepository<Lesson>;
  private readonly history: TenantRepository<StudentClassHistory>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly access: SchoolAccessService,
    private readonly sessions: LessonSessionsService,
  ) {
    this.assignments = repos.forEntity(ClassSubjectAssignment);
    this.lessons = repos.forEntity(Lesson);
    this.history = repos.forEntity(StudentClassHistory);
  }

  async home(): Promise<TeacherHomeDto> {
    const teacher = await this.access.currentTeacher();
    if (!teacher) throw new ForbiddenException(msg('school.noTeacherProfile'));

    const assignments = (
      await this.assignments.find({
        where: { teacherId: teacher.id },
        relations: { schoolClass: { academicYear: true }, subject: true },
      })
    ).filter((a) => a.schoolClass.academicYear.status !== 'closed');

    const classIds = [...new Set(assignments.map((a) => a.classId))];
    const [members, lessons] = classIds.length
      ? await Promise.all([
          this.history.find({ where: { classId: In(classIds), endDate: IsNull() } }),
          this.lessons.find({
            where: { teacherId: teacher.id, classId: In(classIds), id: Not(IsNull()) },
            relations: { schoolClass: true, subject: true, teacher: true, lessonType: true },
          }),
        ])
      : [[], []];
    // Scoped to this teacher by the session service itself, as every teacher
    // query is — asking for the day is enough.
    const today = await this.sessions.day(this.sessions.today());

    return {
      teacherId: teacher.id,
      fullName: `${teacher.firstName} ${teacher.lastName}`.trim(),
      assignments: assignments
        .map((a) => ({
          assignmentId: a.id,
          classId: a.classId,
          className: className(a.schoolClass),
          academicYearId: a.schoolClass.academicYearId,
          subjectId: a.subjectId,
          subjectName: a.subject?.name ?? '',
          studentCount: members.filter((m) => m.classId === a.classId).length,
        }))
        .sort((x, y) => x.className.localeCompare(y.className) || x.subjectName.localeCompare(y.subjectName)),
      lessons: lessons.map(toLessonDto),
      today,
    };
  }
}
