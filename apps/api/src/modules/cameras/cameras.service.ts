import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CameraTestResultDto, CameraLiveDto, LiveRoomDto, RoomOccupancyDto, Weekday } from '@edu/contracts';
import { currentTime, currentWeekday } from '@edu/core';
import { ClockService } from '../../common/services/clock.service';
import { TenantRepository, TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { CourseSession, Room } from '../../database/entities';
import { msg } from '../../common/i18n';
import { CameraGatewayService } from './camera-gateway.service';
import { RoomsService } from './rooms.service';

const hhmm = (t: string): string => t.slice(0, 5);

/**
 * What is happening in each room, and the picture from it.
 *
 * Nothing here is stored. "Which lesson is live" is a question about the
 * current minute, and the answer would be stale before it finished being
 * written — so it is derived on every request from the weekly sessions, using
 * the organization's own clock rather than the viewer's.
 */
@Injectable()
export class CamerasService {
  private readonly rooms: TenantRepository<Room>;
  private readonly sessions: TenantRepository<CourseSession>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
    private readonly gateway: CameraGatewayService,
    private readonly roomsService: RoomsService,
  ) {
    this.rooms = repos.forEntity(Room);
    this.sessions = repos.forEntity(CourseSession);
  }

  async live(): Promise<CameraLiveDto> {
    const time = currentTime(this.clock.timeZone);
    const weekday = currentWeekday(this.clock.timeZone) as Weekday;

    const [rooms, today] = await Promise.all([
      this.rooms.find({ where: { isActive: true }, relations: { office: true }, order: { name: 'ASC' } }),
      this.sessions.find({
        where: { dayOfWeek: weekday },
        relations: { course: { teacher: true } },
        order: { startTime: 'ASC' },
      }),
    ]);

    const byRoom = new Map<string, CourseSession[]>();
    for (const s of today) {
      if (!s.roomId) continue;
      byRoom.set(s.roomId, [...(byRoom.get(s.roomId) ?? []), s]);
    }

    const list: LiveRoomDto[] = rooms.map((room) => {
      const slots = byRoom.get(room.id) ?? [];
      const now = slots.find((s) => hhmm(s.startTime) <= time && time < hhmm(s.endTime)) ?? null;
      // "Next" means next today. A room free for the rest of the day says so,
      // rather than pointing at tomorrow and reading as if it were imminent.
      const next = slots.find((s) => hhmm(s.startTime) > time) ?? null;
      return {
        roomId: room.id,
        roomName: room.name,
        officeName: room.office?.name ?? null,
        hasCamera: room.cameraConfigured,
        now: now ? this.occupancy(now) : null,
        next: next ? this.occupancy(next) : null,
      };
    });

    return { time, weekday, gatewayConfigured: this.gateway.configured, rooms: list };
  }

  private occupancy(s: CourseSession): RoomOccupancyDto {
    const teacher = s.course?.teacher;
    return {
      courseId: s.courseId,
      courseName: s.course?.name ?? '',
      teacherName: teacher ? `${teacher.firstName} ${teacher.lastName}`.trim() : null,
      startTime: hhmm(s.startTime),
      endTime: hhmm(s.endTime),
    };
  }

  /**
   * Everything that must be true before a frame is fetched: this deployment
   * can decode video at all, the room belongs to the caller's organization,
   * and it has a camera.
   *
   * The room lookup goes through the tenant repository, so a room id belonging
   * to another school resolves to nothing — which is the check that keeps one
   * customer out of another's classrooms.
   */
  async resolve(roomId: string): Promise<{ name: string; source: string }> {
    if (!this.gateway.configured) throw new BadRequestException(msg('camera.gatewayMissing'));

    const room = await this.rooms.findOneById(roomId);
    if (!room) throw new NotFoundException(msg('notFound.room'));

    const source = await this.roomsService.cameraSource(roomId);
    if (!source) throw new BadRequestException(msg('camera.notConfigured'));

    return { name: this.gateway.streamName(roomId), source };
  }

  /**
   * Ask a URL for one frame, before anyone commits it to a room.
   *
   * A candidate URL is tried under a throwaway name so that checking a new
   * address never re-points the camera people are currently watching.
   */
  async test(roomId?: string, candidate?: string | null): Promise<CameraTestResultDto> {
    if (!this.gateway.configured) return { ok: false, result: 'gatewayMissing' };

    const typed = candidate?.trim();
    // The room lookup is tenant-scoped, so a room id from another
    // organization simply has no camera to re-test.
    const saved = !typed && roomId ? await this.roomsService.cameraSource(roomId) : null;
    const source = typed || saved;
    if (!source) return { ok: false, result: 'notConfigured' };

    const name = typed
      ? `test_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
      : this.gateway.streamName(roomId as string);

    const frame = await this.gateway.snapshot(name, source);
    return frame ? { ok: true, result: 'ok' } : { ok: false, result: 'unreachable' };
  }
}
