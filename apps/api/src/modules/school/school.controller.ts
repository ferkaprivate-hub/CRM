import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type {
  CurriculumItemDto,
  FinalGradeDto,
  GradeDto,
  LessonDto,
  LessonSessionDetailDto,
  LessonTypeDto,
  SaveAttendanceResultDto,
  SaveGradesResultDto,
  SchoolClassDto,
  TranscriptDto,
} from '@edu/contracts';
import { AuditLog } from '../../common/audit/audit.decorator';
import { SchoolOnly, TeacherAccess } from '../../common/decorators/access.decorator';
import { AcademicYearsService } from './academic-years.service';
import { ClassesService, type RemovalResult, type TransferResult } from './classes.service';
import { CurriculumService } from './curriculum.service';
import {
  AddClassStudentsDto,
  AttendanceReportQueryDto,
  ClassListQueryDto,
  CopyCurriculumDto,
  CreateAcademicYearDto,
  CreateCurriculumDto,
  CreateGradeDto,
  CreateLessonDto,
  CreateLessonTypeDto,
  CreateSchoolClassDto,
  CreateSubjectDto,
  CreateTimeSlotDto,
  CreateTranscriptDto,
  CurriculumQueryDto,
  DayQueryDto,
  GradeReportQueryDto,
  JournalQueryDto,
  LessonQueryDto,
  OpenLessonSessionDto,
  RemoveFromSchoolDto,
  RoomConflictQueryDto,
  SaveAttendanceDto,
  SaveSessionGradesDto,
  SessionQueryDto,
  SetFinalGradeDto,
  StudentAttendanceQueryDto,
  TranscriptQueryDto,
  TransferStudentDto,
  UpdateAcademicYearDto,
  UpdateAssignmentDto,
  UpdateCurriculumDto,
  UpdateGradeDto,
  UpdateGradingPeriodDto,
  UpdateLessonDto,
  UpdateLessonSessionDto,
  UpdateLessonTypeDto,
  UpdateSchoolClassDto,
  UpdateSchoolSettingsDto,
  UpdateSubjectDto,
  UpdateTimeSlotDto,
  YearJournalQueryDto,
} from './dto/school.dto';
import { GradesService } from './grades.service';
import { LessonSessionsService } from './lesson-sessions.service';
import { ScheduleService } from './schedule.service';
import { SchoolConfigService } from './school-config.service';
import { SchoolReportsService } from './school-reports.service';
import { StudentRecordsService } from './student-records.service';
import { TeacherHomeService } from './teacher-home.service';
import { TranscriptsService } from './transcripts.service';

/**
 * Private-school routes. The whole surface is `@SchoolOnly()`; routes a teacher
 * needs carry `@TeacherAccess()`, and everything else stays closed to them.
 */

@Controller('school')
@SchoolOnly()
export class SchoolSetupController {
  constructor(
    private readonly years: AcademicYearsService,
    private readonly config: SchoolConfigService,
  ) {}

  @Get('academic-years')
  @TeacherAccess()
  listYears() {
    return this.years.list();
  }

  @Post('academic-years')
  createYear(@Body() dto: CreateAcademicYearDto) {
    return this.years.create(dto);
  }

  @Patch('academic-years/:id')
  updateYear(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAcademicYearDto) {
    return this.years.update(id, dto);
  }

  @Delete('academic-years/:id')
  removeYear(@Param('id', ParseUUIDPipe) id: string) {
    return this.years.remove(id);
  }

  @Patch('grading-periods/:id')
  @AuditLog({
    entityType: 'grading_period',
    action: 'update',
    describe: (p: { id: string; name: string; locked: boolean }) => ({
      entityId: p.id,
      entityName: p.name,
      description: `Updated grading period ${p.name}${p.locked ? ' (locked)' : ''}`,
      metadata: { locked: p.locked },
    }),
  })
  updatePeriod(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGradingPeriodDto) {
    return this.years.updatePeriod(id, dto);
  }

  @Get('time-slots')
  @TeacherAccess()
  listSlots() {
    return this.config.listSlots();
  }

  @Post('time-slots')
  createSlot(@Body() dto: CreateTimeSlotDto) {
    return this.config.createSlot(dto);
  }

  @Patch('time-slots/:id')
  updateSlot(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTimeSlotDto) {
    return this.config.updateSlot(id, dto);
  }

  @Delete('time-slots/:id')
  removeSlot(@Param('id', ParseUUIDPipe) id: string) {
    return this.config.removeSlot(id);
  }

  @Get('settings')
  @TeacherAccess()
  getSettings() {
    return this.config.getSettings();
  }

  @Patch('settings')
  updateSettings(@Body() dto: UpdateSchoolSettingsDto) {
    return this.config.updateSettings(dto);
  }

  @Get('subjects')
  @TeacherAccess()
  listSubjects(@Query('includeArchived') includeArchived?: string) {
    return this.config.listSubjects(includeArchived === 'true');
  }

  @Post('subjects')
  createSubject(@Body() dto: CreateSubjectDto) {
    return this.config.createSubject(dto);
  }

  @Patch('subjects/:id')
  updateSubject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSubjectDto) {
    return this.config.updateSubject(id, dto);
  }

  @Get('lesson-types')
  @TeacherAccess()
  listLessonTypes(@Query('includeArchived') includeArchived?: string) {
    return this.config.listLessonTypes(includeArchived === 'true');
  }

  @Post('lesson-types')
  @AuditLog({
    entityType: 'lesson_type',
    action: 'create',
    describe: (t: LessonTypeDto) => ({
      entityId: t.id,
      entityName: t.name,
      description: `Added lesson type ${t.name}`,
    }),
  })
  createLessonType(@Body() dto: CreateLessonTypeDto) {
    return this.config.createLessonType(dto);
  }

  @Patch('lesson-types/:id')
  updateLessonType(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLessonTypeDto) {
    return this.config.updateLessonType(id, dto);
  }

  @Delete('lesson-types/:id')
  @AuditLog({
    entityType: 'lesson_type',
    action: 'delete',
    describe: (t: LessonTypeDto) => ({
      entityId: t.id,
      entityName: t.name,
      description: `Deleted lesson type ${t.name}`,
    }),
  })
  removeLessonType(@Param('id', ParseUUIDPipe) id: string) {
    return this.config.removeLessonType(id);
  }
}

@Controller('school')
@SchoolOnly()
export class SchoolClassesController {
  constructor(
    private readonly classes: ClassesService,
    private readonly records: StudentRecordsService,
  ) {}

  @Get('classes')
  list(@Query() query: ClassListQueryDto) {
    return this.classes.list(query);
  }

  @Get('classes/:id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.classes.findOne(id);
  }

  @Post('classes')
  @AuditLog({
    entityType: 'school_class',
    action: 'create',
    describe: (c: SchoolClassDto) => ({ entityId: c.id, entityName: c.name, description: `Created class ${c.name}` }),
  })
  create(@Body() dto: CreateSchoolClassDto) {
    return this.classes.create(dto);
  }

  @Patch('classes/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSchoolClassDto) {
    return this.classes.update(id, dto);
  }

  @Delete('classes/:id')
  @AuditLog({
    entityType: 'school_class',
    action: 'delete',
    describe: (c: SchoolClassDto) => ({ entityId: c.id, entityName: c.name, description: `Deleted class ${c.name}` }),
  })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.classes.remove(id);
  }

  @Get('classes/:id/students')
  members(@Param('id', ParseUUIDPipe) id: string) {
    return this.classes.members(id);
  }

  @Post('classes/:id/students')
  addStudents(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AddClassStudentsDto) {
    return this.classes.addStudents(id, dto);
  }

  @Get('classes/:id/subjects')
  subjects(@Param('id', ParseUUIDPipe) id: string) {
    return this.classes.subjects(id);
  }

  @Patch('assignments/:id')
  updateAssignment(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAssignmentDto) {
    return this.classes.updateAssignment(id, dto.teacherId ?? null);
  }

  @Post('students/:id/transfer')
  @AuditLog({
    entityType: 'student',
    action: 'transfer',
    describe: (r: TransferResult) => ({
      entityId: r.studentId,
      entityName: r.studentName,
      description: `Moved "${r.studentName}" from ${r.fromClass} to ${r.toClass}`,
      metadata: { fromClass: r.fromClass, toClass: r.toClass, date: r.date },
    }),
  })
  transfer(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TransferStudentDto) {
    return this.classes.transfer(id, dto);
  }

  @Post('students/:id/remove')
  @AuditLog({
    entityType: 'student',
    action: 'remove_from_school',
    describe: (r: RemovalResult) => ({
      entityId: r.studentId,
      entityName: r.studentName,
      description: `Removed "${r.studentName}" from the school as of ${r.date}`,
      metadata: { date: r.date },
    }),
  })
  removeFromSchool(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RemoveFromSchoolDto) {
    return this.classes.removeFromSchool(id, dto);
  }

  @Get('students/:id/academic')
  async academic(@Param('id', ParseUUIDPipe) id: string) {
    const { yearsWithClass: _internal, ...record } = await this.records.academic(id);
    return record;
  }
}

@Controller('school/curriculum')
@SchoolOnly()
export class CurriculumController {
  constructor(private readonly curriculum: CurriculumService) {}

  @Get()
  @TeacherAccess()
  list(@Query() query: CurriculumQueryDto) {
    return this.curriculum.list(query);
  }

  @Post()
  @AuditLog({
    entityType: 'curriculum',
    action: 'create',
    describe: (c: CurriculumItemDto) => ({
      entityId: c.id,
      entityName: c.subjectName,
      description: `Added ${c.subjectName} to grade ${c.gradeLevel} (${c.weeklyHours} h/week)`,
    }),
  })
  create(@Body() dto: CreateCurriculumDto) {
    return this.curriculum.create(dto);
  }

  @Patch(':id')
  @AuditLog({
    entityType: 'curriculum',
    action: 'update',
    describe: (c: CurriculumItemDto) => ({
      entityId: c.id,
      entityName: c.subjectName,
      description: `Updated ${c.subjectName} in grade ${c.gradeLevel}`,
    }),
  })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCurriculumDto) {
    return this.curriculum.update(id, dto);
  }

  @Post('copy')
  copy(@Body() dto: CopyCurriculumDto) {
    return this.curriculum.copy(dto);
  }
}

const lessonAudit = (verb: string) => (l: LessonDto) => ({
  entityId: l.id,
  entityName: `${l.className} ${l.subjectName}`,
  description: `${verb} lesson: ${l.className}, ${l.subjectName}, day ${l.dayOfWeek}`,
  metadata: { classId: l.classId, dayOfWeek: l.dayOfWeek, timeSlotId: l.timeSlotId },
});

@Controller('school/lessons')
@SchoolOnly()
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get()
  @TeacherAccess()
  list(@Query() query: LessonQueryDto) {
    return this.schedule.list(query);
  }

  /** Asked before saving: what else is in this room at this time. */
  @Get('room-conflicts')
  roomConflicts(@Query() query: RoomConflictQueryDto) {
    return this.schedule.roomConflicts(query);
  }

  @Post()
  @AuditLog({ entityType: 'lesson', action: 'create', describe: lessonAudit('Added') })
  create(@Body() dto: CreateLessonDto) {
    return this.schedule.create(dto);
  }

  @Patch(':id')
  @AuditLog({ entityType: 'lesson', action: 'update', describe: lessonAudit('Changed') })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLessonDto) {
    return this.schedule.update(id, dto);
  }

  @Delete(':id')
  @AuditLog({ entityType: 'lesson', action: 'delete', describe: lessonAudit('Removed') })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.schedule.remove(id);
  }
}

const gradeAudit = (verb: string) => (g: GradeDto) => ({
  entityId: g.id,
  entityName: null,
  description: `${verb} grade ${g.value} (${g.lessonTypeName ?? 'lesson'}, ${g.gradeDate})`,
  metadata: { studentId: g.studentId, subjectId: g.subjectId, classId: g.classId, value: g.value },
});

@Controller('school')
@SchoolOnly()
export class GradesController {
  constructor(
    private readonly grades: GradesService,
    private readonly home: TeacherHomeService,
  ) {}

  @Get('me')
  @TeacherAccess()
  me() {
    return this.home.home();
  }

  @Get('journal')
  @TeacherAccess()
  journal(@Query() query: JournalQueryDto) {
    return this.grades.journal(query);
  }

  @Get('journal/year')
  @TeacherAccess()
  yearJournal(@Query() query: YearJournalQueryDto) {
    return this.grades.yearJournal(query);
  }

  @Post('grades')
  @TeacherAccess()
  @AuditLog({ entityType: 'grade', action: 'create', describe: gradeAudit('Entered') })
  createGrade(@Body() dto: CreateGradeDto) {
    return this.grades.createGrade(dto);
  }

  @Patch('grades/:id')
  @TeacherAccess()
  @AuditLog({ entityType: 'grade', action: 'update', describe: gradeAudit('Changed') })
  updateGrade(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGradeDto) {
    return this.grades.updateGrade(id, dto);
  }

  @Delete('grades/:id')
  @TeacherAccess()
  @AuditLog({ entityType: 'grade', action: 'delete', describe: gradeAudit('Voided') })
  voidGrade(@Param('id', ParseUUIDPipe) id: string) {
    return this.grades.voidGrade(id);
  }

  @Put('final-grades')
  @TeacherAccess()
  @AuditLog({
    entityType: 'final_grade',
    action: 'confirm',
    describe: (f: FinalGradeDto) => ({
      entityId: f.id,
      entityName: null,
      description: `Confirmed ${f.gradingPeriodId ? 'period' : 'year'} grade ${f.value}`,
      metadata: { studentId: f.studentId, subjectId: f.subjectId, value: f.value },
    }),
  })
  setFinal(@Body() dto: SetFinalGradeDto) {
    return this.grades.setFinal(dto);
  }
}

@Controller('school/transcripts')
@SchoolOnly()
export class TranscriptsController {
  constructor(private readonly transcripts: TranscriptsService) {}

  @Post()
  @AuditLog({
    entityType: 'student',
    action: 'transcript',
    describe: (t: TranscriptDto) => ({
      entityId: t.studentId,
      entityName: t.snapshot.student.fullName,
      description: `Generated Tabel ${t.documentNumber}`,
      metadata: { document: t.documentNumber },
    }),
  })
  create(@Body() dto: CreateTranscriptDto) {
    return this.transcripts.create(dto);
  }

  @Get()
  list(@Query() query: TranscriptQueryDto) {
    return this.transcripts.listForStudent(query.studentId);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.transcripts.findOne(id);
  }
}

const sessionLabel = (s: { className: string; subjectName: string; date: string }) =>
  `${s.className} ${s.subjectName} (${s.date})`;

/**
 * Lessons as they happen. Every route here is a teacher's daily work, so all
 * of them are `@TeacherAccess()`; the service is what keeps a teacher to their
 * own classes.
 */
@Controller('school/sessions')
@SchoolOnly()
@TeacherAccess()
export class LessonSessionsController {
  constructor(private readonly sessions: LessonSessionsService) {}

  @Get()
  journal(@Query() query: SessionQueryDto) {
    return this.sessions.journal(query);
  }

  @Get('day')
  day(@Query() query: DayQueryDto) {
    return this.sessions.day(query.date, { classId: query.classId, teacherId: query.teacherId });
  }

  @Post('open')
  @AuditLog({
    entityType: 'lesson_session',
    action: 'open',
    describe: (s: LessonSessionDetailDto) => ({
      entityId: s.id,
      entityName: sessionLabel(s),
      description: `Opened lesson ${sessionLabel(s)}`,
      metadata: { classId: s.classId, subjectId: s.subjectId, date: s.date },
    }),
  })
  open(@Body() dto: OpenLessonSessionDto) {
    return this.sessions.open(dto);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.detail(id);
  }

  @Patch(':id')
  @AuditLog({
    entityType: 'lesson_session',
    action: 'update',
    describe: (s: LessonSessionDetailDto) => ({
      entityId: s.id,
      entityName: sessionLabel(s),
      description: `Updated lesson ${sessionLabel(s)}`,
      metadata: { topic: s.topic, status: s.status },
    }),
  })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLessonSessionDto) {
    return this.sessions.update(id, dto);
  }

  @Put(':id/attendance')
  @AuditLog({
    entityType: 'lesson_session',
    action: 'attendance',
    // Old → new for every line that moved: "Aziz Karimov: present → absent".
    describe: (r: SaveAttendanceResultDto) => ({
      entityId: r.session.id,
      entityName: sessionLabel(r.session),
      description: r.changes.length
        ? `Attendance for ${sessionLabel(r.session)}: ${r.changes
            .map((c) => `${c.fullName} ${c.from ?? '—'} → ${c.to}`)
            .join(', ')}`
        : `Attendance for ${sessionLabel(r.session)} confirmed unchanged`,
      metadata: { changes: r.changes, completed: r.completed },
    }),
  })
  saveAttendance(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveAttendanceDto) {
    return this.sessions.saveAttendance(id, dto);
  }

  @Post(':id/attendance/all-present')
  @AuditLog({
    entityType: 'lesson_session',
    action: 'attendance',
    describe: (r: SaveAttendanceResultDto) => ({
      entityId: r.session.id,
      entityName: sessionLabel(r.session),
      description: `Marked ${r.changes.length} present in ${sessionLabel(r.session)}`,
      metadata: { changes: r.changes },
    }),
  })
  markAllPresent(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.markAllPresent(id);
  }

  @Put(':id/grades')
  @AuditLog({
    entityType: 'lesson_session',
    action: 'grades',
    describe: (r: SaveGradesResultDto) => ({
      entityId: r.session.id,
      entityName: sessionLabel(r.session),
      description: r.changes.length
        ? `Grades for ${sessionLabel(r.session)}: ${r.changes
            .map((c) => `${c.fullName} ${c.from ?? '—'} → ${c.to ?? '—'}`)
            .join(', ')}`
        : `Grades for ${sessionLabel(r.session)} confirmed unchanged`,
      metadata: { changes: r.changes, completed: r.completed },
    }),
  })
  saveGrades(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveSessionGradesDto) {
    return this.sessions.saveGrades(id, dto);
  }
}

/**
 * Reading, not doing: the day across the school and the two reports. Closed to
 * teachers — these deliberately cross every class.
 */
@Controller('school')
@SchoolOnly()
export class SchoolReportsController {
  constructor(private readonly reports: SchoolReportsService) {}

  @Get('monitoring')
  monitoring(@Query() query: DayQueryDto) {
    return this.reports.monitoring(query.date);
  }

  @Get('reports/attendance')
  attendance(@Query() query: AttendanceReportQueryDto) {
    return this.reports.attendanceReport(query);
  }

  @Get('reports/grades')
  grades(@Query() query: GradeReportQueryDto) {
    return this.reports.gradeReport(query);
  }

  @Get('students/:id/attendance')
  studentAttendance(@Param('id', ParseUUIDPipe) id: string, @Query() query: StudentAttendanceQueryDto) {
    return this.reports.studentAttendance(id, query);
  }
}
