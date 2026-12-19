import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import {
  type DateOnly,
  isLanguage,
  type Language,
  OPEN_TASK_STATUSES,
  PAYMENT_STOP_EXTRA_MAX_DAYS,
  type PaymentStopOutcome,
  type PaymentStopsSettingsDto,
  type UpdatePaymentStopsSettingsInput,
} from '@edu/contracts';
import { firstDayOfMonth, monthKeyOf } from '@edu/core';
import { msg, translate } from '../../common/i18n';
import { ClockService } from '../../common/services/clock.service';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  Enrollment,
  type Notification,
  PaymentStop,
  PaymentStopPeriod,
  Settings,
  Task,
  User,
} from '../../database/entities';
import { GroupAccessService } from '../courses/group-access.service';
import { groupPhase } from '../courses/group-phase';
import { type LateMonth, lateMonths } from '../finance/late-months';
import { type EnrollmentTimeline, PaymentTimelineService } from '../finance/payment-timeline.service';
import { NotificationsService } from '../notifications/notifications.service';
import { dottedDate } from '../schedules/lesson-dates';
import { addDays } from '../school/school.dates';
import { SettingsService } from '../settings/settings.service';
import { PaymentStopsReader, sumOwed } from './payment-stops.reader';
import { firstStopDate, nextStopDate } from './stop-dates';

/** Which cases a change can have ended: a student's, a group's, one pair's, or (empty) the whole centre's. */
export interface StopScope {
  studentId?: string;
  courseId?: string;
}

/** What saving the settings really changed, for the activity log. */
export interface PaymentStopsChange {
  switched: 'on' | 'off' | null;
  /** Students let back by turning it off. */
  released: number;
  /** Who gets the tasks from now on, when that was changed. */
  taskOwnerName: string | null;
}

/** Rows written in one statement; a night with more students takes a few. */
const CHUNK = 200;

const languageOf = (user: Pick<User, 'language'>): Language => (isLanguage(user.language) ? user.language : 'uz');

/** The late months that "Continue studies" has not forgiven in this enrolment: the ones that stop a student. */
const unforgiven = (enrollment: Enrollment, late: LateMonth[]): LateMonth[] => {
  if (!enrollment.stopsForgivenMonth) return late;
  const forgiven = monthKeyOf(enrollment.stopsForgivenMonth);
  return late.filter((m) => m.monthKey > forgiven);
};

const isStoppedNow = (stop: PaymentStop): boolean => (stop.periods ?? []).some((p) => p.resumedOn === null);

/** A date that is never before `from`: nothing ends before it began, whatever the server's clock says. */
const notBefore = (date: DateOnly, from: DateOnly): DateOnly => (date < from ? from : date);

/**
 * Students stopped in a group for an unpaid fee, at course centres (the
 * owner's decisions of 2026-12-14).
 *
 * - **Who is late** is exactly the Debtors rule (`lateMonths`).
 * - **Stopping** happens once a day, in the night (`night`, called by
 *   `PaymentStopsSweep`), never in the middle of a day: a correction that makes
 *   a student owe again waits for it.
 * - **Letting back** happens at once, in the transaction of whatever cleared
 *   the debt: every path that can do so calls `refresh`. The sweep asks the
 *   same question every few minutes, so a payment saved while the night run was
 *   reading heals by itself.
 * - One case (`PaymentStop`) is one task, which opens and closes with it.
 *
 * Everything that changes a case runs under one lock per centre (`lock`), taken
 * **after** any settings, payment, enrolment or schedule rows the caller holds
 * and **before** any case or task, always in that order, so two of them can
 * never wait for each other.
 */
@Injectable()
export class PaymentStopsService {
  private readonly stops: TenantRepository<PaymentStop>;
  private readonly periods: TenantRepository<PaymentStopPeriod>;
  private readonly tasks: TenantRepository<Task>;
  private readonly enrollments: TenantRepository<Enrollment>;
  private readonly settings: TenantRepository<Settings>;
  private readonly users: TenantRepository<User>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
    private readonly clock: ClockService,
    private readonly timelines: PaymentTimelineService,
    private readonly settingsService: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly access: GroupAccessService,
    private readonly reader: PaymentStopsReader,
  ) {
    this.stops = repos.forEntity(PaymentStop);
    this.periods = repos.forEntity(PaymentStopPeriod);
    this.tasks = repos.forEntity(Task);
    this.enrollments = repos.forEntity(Enrollment);
    this.settings = repos.forEntity(Settings);
    this.users = repos.forEntity(User);
  }

  /** One change to this centre's cases at a time, until the transaction ends. */
  async lock(): Promise<void> {
    const key = `payment_stops:${this.tenant.requireOrganizationId()}`;
    await this.stops.unsafeRepository.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [key]);
  }

  // ── The night ─────────────────────────────────────────────────────────

  /**
   * Go through the centre once for `today`: end the cases that are over, stop
   * again those whose extra time ran out, and stop everyone else who is late.
   * Returns the notifications it wrote, to be pushed once this is committed.
   *
   * The settings row is taken first and carries the day's stamp, so a second
   * tick, a restart or another API process finds the day done. The first run in
   * a centre only works out its first stop day.
   */
  async night(today: DateOnly): Promise<Notification[]> {
    const settings = await this.lockSettings();
    if (!settings.paymentStopsEnabled) return [];
    if (settings.paymentStopsCheckedOn !== null && settings.paymentStopsCheckedOn >= today) return [];
    const from = settings.paymentStopsFrom ?? firstStopDate(today);
    await this.settings.update(settings.id, { paymentStopsFrom: from, paymentStopsCheckedOn: today });
    if (today < from) return [];

    await this.lock();
    const timelines = await this.timelines.build({});
    const open = await this.settle(await this.openCases({}), timelines, today);

    const timelineOf = new Map(timelines.map((t) => [t.enrollmentId, t]));
    const caseOf = new Map(open.map((stop) => [stop.enrollmentId, stop]));
    const enrolled = await this.enrollments.find({
      where: { status: 'active' },
      relations: { course: true, student: true },
    });
    const again: PaymentStop[] = [];
    const fresh: { enrollment: Enrollment; late: LateMonth[] }[] = [];
    for (const enrollment of enrolled) {
      const { startDate, endDate } = enrollment.course;
      // A group that has not started or is over has no lessons to stop anyone in.
      if (groupPhase(startDate, endDate, today) !== 'active') continue;
      const late = this.lateIn(timelineOf.get(enrollment.id), today);
      if (unforgiven(enrollment, late).length === 0) continue;
      const stop = caseOf.get(enrollment.id);
      if (!stop) fresh.push({ enrollment, late });
      else if (!isStoppedNow(stop) && (stop.extraUntil === null || stop.extraUntil < today)) again.push(stop);
    }
    if (fresh.length + again.length === 0) return [];

    const owner = await this.taskOwner(settings);
    if (!owner) throw new Error('No director to give the payment tasks to');
    const assignees = [...(await this.stopAgain(again, owner, today)), ...(await this.stopFirst(fresh, owner, today))];
    return this.tell(assignees);
  }

  /** New cases, each with its task. Returns whose tasks they are, one entry per student. */
  private async stopFirst(
    fresh: { enrollment: Enrollment; late: LateMonth[] }[],
    owner: User,
    today: DateOnly,
  ): Promise<string[]> {
    for (let i = 0; i < fresh.length; i += CHUNK) {
      const part = fresh.slice(i, i + CHUNK);
      const tasks = await this.tasks.save(part.map(({ enrollment }) => this.taskFor(enrollment, owner)));
      const stops = await this.stops.save(
        part.map(({ enrollment, late }, n) =>
          this.stops.create({
            enrollmentId: enrollment.id,
            studentId: enrollment.studentId,
            courseId: enrollment.courseId,
            courseName: enrollment.course.name,
            taskId: tasks[n].id,
            startedOn: today,
            owed: sumOwed(late),
            owedMonths: late.map((m) => m.monthKey),
          }),
        ),
      );
      await this.periods.save(stops.map((stop) => this.periods.create({ stopId: stop.id, stoppedOn: today })));
    }
    return fresh.map(() => owner.id);
  }

  /** Extra time is over: the same case and the same task, and whoever has it hears again. */
  private async stopAgain(again: PaymentStop[], owner: User, today: DateOnly): Promise<string[]> {
    if (again.length === 0) return [];
    await this.periods.save(again.map((stop) => this.periods.create({ stopId: stop.id, stoppedOn: today })));
    const holders = await this.users.find({
      where: { id: In([...new Set(again.flatMap((stop) => (stop.task ? [stop.task.assigneeId] : [])))]) },
    });
    const usable = new Set(holders.filter((u) => this.canHaveTasks(u)).map((u) => u.id));
    const assignees: string[] = [];
    for (const stop of again) {
      const holder = stop.task?.assigneeId;
      if (holder && usable.has(holder)) {
        assignees.push(holder);
        continue;
      }
      // Whoever had it cannot work on it any more: it goes to the person who gets new ones.
      if (stop.taskId) await this.tasks.update(stop.taskId, { assigneeId: owner.id });
      assignees.push(owner.id);
    }
    return assignees;
  }

  /** One message a night for each person, with how many students were stopped. Written here, pushed after COMMIT. */
  private async tell(assignees: string[]): Promise<Notification[]> {
    const { manager } = this.tenant;
    if (!manager) throw new Error('The night run needs a transaction');
    const counts = new Map<string, number>();
    for (const id of assignees) counts.set(id, (counts.get(id) ?? 0) + 1);
    const people = await this.users.find({ where: { id: In([...counts.keys()]) } });
    const written: Notification[] = [];
    for (const user of people) {
      const language = languageOf(user);
      written.push(
        await this.notifications.write(
          {
            actorType: 'user',
            actorId: user.id,
            type: 'task.payment_stops',
            title: translate(language, 'paymentStop.bellTitle', { count: counts.get(user.id) ?? 0 }),
            body: translate(language, 'paymentStop.bellBody'),
            link: 'tasks',
          },
          manager,
        ),
      );
    }
    return written;
  }

  // ── Letting back ──────────────────────────────────────────────────────

  /**
   * Let back whoever owes nothing late any more, in the caller's transaction.
   * Costs one small query when nobody in `scope` is stopped, which is nearly
   * always. Never stops anyone.
   */
  async refresh(scope: StopScope = {}): Promise<void> {
    if (!(await this.stops.exists({ ...scope, endedOn: IsNull() }))) return;
    await this.lock();
    const open = await this.openCases(scope);
    if (open.length) await this.settle(open, await this.timelines.build(scope), this.clock.today());
  }

  /** The student is about to be removed from a group, or the group deleted: the case ends before the rows go. */
  async leave(scope: { enrollmentId?: string; courseId?: string }): Promise<void> {
    if (!(await this.stops.exists({ ...scope, endedOn: IsNull() }))) return;
    await this.lock();
    const today = this.clock.today();
    for (const stop of await this.openCases(scope)) await this.end(stop, 'left', today);
  }

  /**
   * End the cases that are over and bring the others up to date: what is owed,
   * and a task that is still open. Returns the ones still open. Called with the
   * lock held.
   */
  private async settle(open: PaymentStop[], timelines: EnrollmentTimeline[], today: DateOnly): Promise<PaymentStop[]> {
    const timelineOf = new Map(timelines.map((t) => [t.enrollmentId, t]));
    const still: PaymentStop[] = [];
    for (const stop of open) {
      const { enrollment } = stop;
      if (!enrollment || enrollment.status !== 'active') {
        await this.end(stop, 'left', today);
        continue;
      }
      const late = this.lateIn(timelineOf.get(enrollment.id), today);
      if (unforgiven(enrollment, late).length === 0) {
        await this.end(stop, 'paid', today);
        continue;
      }
      await this.note(stop, late);
      await this.keepTask(stop);
      still.push(stop);
    }
    return still;
  }

  /** Remember what is owed now: it is what the case keeps when it ends. */
  private async note(stop: PaymentStop, late: LateMonth[]): Promise<void> {
    const owed = sumOwed(late);
    const owedMonths = late.map((m) => m.monthKey);
    if (stop.owed === owed && stop.owedMonths.join() === owedMonths.join()) return;
    await this.stops.update(stop.id, { owed, owedMonths });
  }

  /**
   * Nobody is stopped without an open task. This version never lets one be
   * closed or deleted by hand, but the version before it did not know of them
   * and still answers requests for a moment during a release.
   */
  private async keepTask(stop: PaymentStop): Promise<void> {
    if (stop.task && OPEN_TASK_STATUSES.includes(stop.task.status)) return;
    if (stop.task) {
      await this.tasks.update(stop.task.id, { status: 'open', completedAt: null });
      return;
    }
    const enrollment = await this.enrollments.findOneById(stop.enrollmentId as string, {
      relations: { course: true, student: true },
    });
    const owner = await this.taskOwner(await this.settingsService.getOrCreate());
    if (!enrollment || !owner) return;
    stop.task = await this.tasks.save(this.taskFor(enrollment, owner));
    stop.taskId = stop.task.id;
    await this.stops.update(stop.id, { taskId: stop.task.id });
  }

  private async end(stop: PaymentStop, outcome: PaymentStopOutcome, today: DateOnly): Promise<void> {
    await this.resume(stop, today);
    const teachers = stop.courseId ? await this.reader.teachersOf([stop.courseId]) : null;
    await this.stops.update(stop.id, {
      outcome,
      endedOn: notBefore(today, stop.startedOn),
      teacherNames: teachers?.get(stop.courseId ?? '') ?? [],
    });
    if (stop.taskId) {
      await this.tasks.update(stop.taskId, {
        status: outcome === 'paid' || outcome === 'continued' ? 'done' : 'cancelled',
        completedAt: this.clock.now(),
      });
    }
  }

  /** Studying again from today, the whole of today included. */
  private async resume(stop: PaymentStop, today: DateOnly): Promise<void> {
    for (const period of stop.periods ?? []) {
      if (period.resumedOn === null) {
        await this.periods.update(period.id, { resumedOn: notBefore(today, period.stoppedOn) });
      }
    }
  }

  // ── The two buttons ───────────────────────────────────────────────────

  /**
   * "Continue studies": forgives the stop, not the debt, for every month late
   * now. Those months never stop the student in this enrolment again; the next
   * month's unpaid fee can.
   */
  async continueStudies(enrollmentId: string): Promise<Enrollment> {
    const { enrollment, stop, late } = await this.requireOpen(enrollmentId);
    const newest = late.reduce((max, m) => (m.monthKey > max ? m.monthKey : max), late[0].monthKey);
    await this.enrollments.update(enrollment.id, { stopsForgivenMonth: firstDayOfMonth(newest) });
    await this.note(stop, late);
    await this.end(stop, 'continued', this.clock.today());
    return enrollment;
  }

  /**
   * "Give extra time": studying from today until the end of `until`, whatever
   * falls late before then. The case and its task stay open. Asked again, it
   * moves the day, to an earlier one too.
   */
  async giveExtraTime(enrollmentId: string, until: DateOnly): Promise<Enrollment> {
    const today = this.clock.today();
    const last = addDays(today, PAYMENT_STOP_EXTRA_MAX_DAYS);
    if (until < today || until > last) {
      throw new BadRequestException(msg('paymentStop.extraRange', { from: dottedDate(today), to: dottedDate(last) }));
    }
    const { enrollment, stop, late } = await this.requireOpen(enrollmentId);
    await this.resume(stop, today);
    await this.note(stop, late);
    await this.stops.update(stop.id, { extraUntil: until, extraById: this.tenant.actor?.id ?? null });
    return enrollment;
  }

  /**
   * The open case of an enrolment, for a button. Read after the lock, so of two
   * people pressing at once the second finds it ended already. 409 too when
   * nothing is late any more: the next look closes that case by itself.
   */
  private async requireOpen(
    enrollmentId: string,
  ): Promise<{ enrollment: Enrollment; stop: PaymentStop; late: LateMonth[] }> {
    // The enrolment's row before the lock, like every other change to it. Not
    // FOR UPDATE: that would also wait for a night run adding a case to it.
    await this.enrollments
      .createQueryBuilder('e')
      .setLock('for_no_key_update')
      .andWhere('e.id = :enrollmentId', { enrollmentId })
      .getOne();
    await this.lock();
    const enrollment = await this.enrollments.findOneById(enrollmentId, { relations: { course: true, student: true } });
    const own = await this.access.ownGroupIds();
    if (!enrollment || (own && !own.includes(enrollment.courseId))) {
      throw new NotFoundException(msg('notFound.enrollment'));
    }
    const [stop] = await this.openCases({ enrollmentId });
    if (!stop) throw new ConflictException(msg('paymentStop.notStopped'));
    const timelines = await this.timelines.build({ studentId: enrollment.studentId, courseId: enrollment.courseId });
    const late = this.lateIn(timelines.find((t) => t.enrollmentId === enrollmentId), this.clock.today());
    if (unforgiven(enrollment, late).length === 0) throw new ConflictException(msg('paymentStop.notStopped'));
    return { enrollment, stop, late };
  }

  // ── Settings ──────────────────────────────────────────────────────────

  /** `people` only for someone who may pick one: it is a list of the staff. */
  async readSettings(mayChange: boolean): Promise<PaymentStopsSettingsDto> {
    const settings = await this.settingsService.getOrCreate();
    const owner = await this.taskOwner(settings);
    const openCases = await this.stops.count({ where: { endedOn: IsNull() } });
    const staff = mayChange ? await this.users.find({ where: { status: 'active' }, order: { fullName: 'ASC' } }) : [];
    const person = (u: User) => ({ id: u.id, fullName: u.fullName, isDirector: u.isDirector });
    const today = this.clock.today();
    const from = settings.paymentStopsEnabled ? settings.paymentStopsFrom : null;
    return {
      enabled: settings.paymentStopsEnabled,
      firstStopOn: from,
      nextStopOn: settings.paymentStopsEnabled ? nextStopDate(today, from ?? firstStopDate(today)) : null,
      assigneeId: settings.paymentStopsAssigneeId,
      taskOwner: owner ? person(owner) : null,
      people: staff
        .filter((u) => this.canHaveTasks(u))
        .sort((a, b) => Number(b.isDirector) - Number(a.isDirector))
        .map(person),
      openCases,
    };
  }

  /**
   * Turning it off lets every stopped student continue and closes their tasks;
   * turning it on again starts after the next 5th. A new person gets the tasks
   * made from now on; the open ones stay with whoever has them.
   */
  async saveSettings(input: UpdatePaymentStopsSettingsInput): Promise<PaymentStopsChange> {
    const settings = await this.lockSettings();
    const change: PaymentStopsChange = { switched: null, released: 0, taskOwnerName: null };

    if (input.assigneeId !== undefined && input.assigneeId !== settings.paymentStopsAssigneeId) {
      if (input.assigneeId !== null) {
        const picked = await this.users.findOneById(input.assigneeId);
        if (!picked || picked.role === 'teacher') throw new BadRequestException(msg('task.assigneeInvalid'));
        if (picked.status !== 'active') throw new BadRequestException(msg('task.assigneeDisabled'));
      }
      const picked = { paymentStopsAssigneeId: input.assigneeId };
      await this.settings.update(settings.id, picked);
      change.taskOwnerName = (await this.taskOwner(picked))?.fullName ?? null;
    }

    if (input.enabled !== undefined && input.enabled !== settings.paymentStopsEnabled) {
      const today = this.clock.today();
      change.switched = input.enabled ? 'on' : 'off';
      await this.settings.update(settings.id, {
        paymentStopsEnabled: input.enabled,
        paymentStopsFrom: input.enabled ? firstStopDate(today) : null,
        paymentStopsCheckedOn: null,
      });
      if (!input.enabled) {
        await this.lock();
        for (const stop of await this.settle(await this.openCases({}), await this.timelines.build({}), today)) {
          await this.end(stop, 'off', today);
          change.released++;
        }
      }
    }
    return change;
  }

  // ── Small things ──────────────────────────────────────────────────────

  private openCases(scope: StopScope & { enrollmentId?: string }): Promise<PaymentStop[]> {
    return this.stops.find({
      where: { ...scope, endedOn: IsNull() },
      relations: { enrollment: true, task: true, periods: true },
      order: { createdAt: 'ASC' },
    });
  }

  private lateIn(timeline: EnrollmentTimeline | undefined, today: DateOnly): LateMonth[] {
    return timeline ? lateMonths(timeline.entries, today) : [];
  }

  /** The centre's one settings row, held until the transaction ends. */
  private async lockSettings(): Promise<Settings> {
    await this.settingsService.getOrCreate();
    const row = await this.settings.createQueryBuilder('s').setLock('pessimistic_write').getOne();
    if (!row) throw new Error('This organization has no settings row');
    return row;
  }

  private canHaveTasks(user: User): boolean {
    return user.status === 'active' && user.role !== 'teacher';
  }

  /** The person picked in Settings while they can have a task, else the director. */
  private async taskOwner(settings: Pick<Settings, 'paymentStopsAssigneeId'>): Promise<User | null> {
    const picked = settings.paymentStopsAssigneeId
      ? await this.users.findOneById(settings.paymentStopsAssigneeId)
      : null;
    if (picked && this.canHaveTasks(picked)) return picked;
    return this.users.findOne({ where: { isDirector: true } });
  }

  /** No deadline, so the overdue sweep never touches it; nobody wrote it, so it has no author. */
  private taskFor(enrollment: Enrollment, owner: User): Task {
    const { student, course } = enrollment;
    return this.tasks.create({
      kind: 'payment',
      description: translate(languageOf(owner), 'paymentStop.taskText', {
        student: `${student.firstName} ${student.lastName}`.trim(),
        group: course.name,
      }),
      assigneeId: owner.id,
      studentId: enrollment.studentId,
      dueDate: null,
      createdById: null,
      status: 'open',
    });
  }
}
