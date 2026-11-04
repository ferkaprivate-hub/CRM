import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { FindManyOptions } from 'typeorm';
import { ILike } from 'typeorm';
import { escapeLike } from '../../common/dto/pagination.dto';
import { ClockService } from '../../common/services/clock.service';
import { CrudService } from '../../common/services/crud.service';
import { TenantRepository, TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { CourseSession, Office, Room } from '../../database/entities';
import { msg } from '../../common/i18n';
import type { CreateRoomDto, UpdateRoomDto } from './dto/room.dto';

/** Schemes a camera may be reached by. RTSP is the usual one; the rest are for
 *  cameras that only offer an MJPEG or HLS URL. */
const SOURCE_SCHEME = /^(rtsp|rtsps|http|https):\/\/\S+$/i;

@Injectable()
export class RoomsService extends CrudService<Room> {
  private readonly sessions: TenantRepository<CourseSession>;
  private readonly offices: TenantRepository<Office>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly clock: ClockService,
  ) {
    super(repos, Room, 'notFound.room', ['name', 'cameraNote'], ['name', 'createdAt'], {
      column: 'name',
      dir: 'ASC',
    });
    this.sessions = repos.forEntity(CourseSession);
    this.offices = repos.forEntity(Office);
  }

  protected override listRelations(): FindManyOptions<Room>['relations'] {
    return { office: true };
  }

  override async create(dto: CreateRoomDto): Promise<Room> {
    await this.assertNameFree(dto.name);
    await this.assertOffice(dto.officeId);
    this.assertSource(dto.cameraUrl);
    return super.create({ ...dto, cameraUrl: dto.cameraUrl || null });
  }

  override async update(id: string, dto: UpdateRoomDto): Promise<Room> {
    if (dto.name) await this.assertNameFree(dto.name, id);
    if (dto.officeId) await this.assertOffice(dto.officeId);
    this.assertSource(dto.cameraUrl);

    const patch = { ...dto };
    // An empty string from a cleared form means "remove the camera", not "set
    // the URL to nothing" — the generated `camera_configured` column reads
    // NULL, and '' would leave the room claiming to have a camera.
    if (dto.cameraUrl !== undefined) patch.cameraUrl = dto.cameraUrl || null;

    return super.update(id, patch);
  }

  override async remove(id: string): Promise<Room> {
    const used = await this.sessions
      .createQueryBuilder('s')
      .leftJoin('s.schedule', 'sc')
      .andWhere('s.room_id = :id', { id })
      .andWhere('(sc.id IS NULL OR sc.end_date IS NULL OR sc.end_date >= :today)', { today: this.clock.today() })
      .getCount();
    // The foreign key would quietly set those lessons' room to null. Refusing
    // is the kinder half of the same truth: a room still in a timetable is
    // being deleted by accident far more often than on purpose. A schedule that
    // has ended only remembers the room, and that is no reason to keep it.
    if (used > 0) throw new ConflictException(msg('room.inUse'));
    return super.remove(id);
  }

  /**
   * The camera's source URL, read deliberately.
   *
   * The column is `select: false`, so every ordinary query — the room list,
   * the live view, the group's schedule — comes back without the secret. This
   * is the one place that asks for it, and it never leaves the server.
   */
  async cameraSource(id: string): Promise<string | null> {
    const room = await this.repo.findOne({
      where: { id },
      select: { id: true, cameraUrl: true },
    });
    return room?.cameraUrl ?? null;
  }

  /**
   * The branch has to exist and be this organization's.
   *
   * The composite foreign key would refuse another tenant's office anyway;
   * this turns that into a sentence rather than a constraint violation, and
   * catches an office id that is simply wrong.
   */
  private async assertOffice(officeId: string): Promise<void> {
    if (!(await this.offices.exists({ id: officeId }))) {
      throw new BadRequestException(msg('room.officeRequired'));
    }
  }

  private assertSource(url: string | null | undefined): void {
    if (url && !SOURCE_SCHEME.test(url.trim())) throw new BadRequestException(msg('camera.badSource'));
  }

  /**
   * Names are unique per organization, case-insensitively.
   *
   * A unique index backs this; the check is here so the answer is "a room
   * with that name already exists" rather than a constraint violation.
   */
  private async assertNameFree(name: string, exceptId?: string): Promise<void> {
    // Escaped: a room genuinely called "A_1" must not match "A11".
    const found = await this.repo.find({
      where: { name: ILike(escapeLike(name.trim())) },
      select: { id: true },
    });
    if (found.some((r) => r.id !== exceptId)) throw new ConflictException(msg('room.nameExists'));
  }
}
