import { Permission, AnyUser } from '../../common/decorators/access.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AuditLog } from '../../common/audit/audit.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { mapPage, toRoomDto } from '../../common/serializers';
import type { Room } from '../../database/entities';
import { CameraGatewayService } from './camera-gateway.service';
import { CamerasService } from './cameras.service';
import { CreateRoomDto, TestCameraDto, UpdateRoomDto } from './dto/room.dto';
import { RoomsService } from './rooms.service';

const describe = (verb: string) => (r: Room) => ({
  entityId: r.id,
  entityName: r.name,
  description: `${verb} room "${r.name}"`,
});

/**
 * Rooms, their cameras, and the live view.
 *
 * Nothing here is marked `@TeacherAccess()`, which is what keeps teacher
 * accounts out: `AccessGuard` closes every route to them unless it was opened
 * deliberately. Watching the classrooms is for the administration.
 */
@Controller()
export class CamerasController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly cameras: CamerasService,
    private readonly gateway: CameraGatewayService,
  ) {}

  // ── Rooms ─────────────────────────────────────────────────────────────

  @Get('rooms')
  @AnyUser()
  async list(@Query() query: PaginationQueryDto) {
    return mapPage(await this.rooms.list(query), toRoomDto);
  }

  @Post('rooms')
  @Permission('settings.update')
  @AuditLog({ entityType: 'room', action: 'create', describe: describe('Added') })
  async create(@Body() dto: CreateRoomDto) {
    return toRoomDto(await this.rooms.create(dto));
  }

  @Patch('rooms/:id')
  @Permission('settings.update', 'cameras.manage')
  @AuditLog({ entityType: 'room', action: 'update', describe: describe('Updated') })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoomDto) {
    return toRoomDto(await this.rooms.update(id, dto));
  }

  @Delete('rooms/:id')
  @Permission('settings.update')
  @AuditLog({ entityType: 'room', action: 'delete', describe: describe('Removed') })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return toRoomDto(await this.rooms.remove(id));
  }

  // ── Watching ──────────────────────────────────────────────────────────

  /**
   * Deliberately not audited, and deliberately not under a room: asking a
   * camera for one frame changes nothing, and the address most worth checking
   * belongs to a room that does not exist yet.
   */
  @Post('cameras/test')
  @Permission('cameras.manage')
  async test(@Body() dto: TestCameraDto) {
    return this.cameras.test(dto.roomId, dto.cameraUrl);
  }

  @Get('cameras/live')
  @Permission('cameras.view')
  async live() {
    return this.cameras.live();
  }

  /**
   * The live picture, as fragmented MP4 straight into a `<video>` element.
   *
   * `@Res()` rather than a returned value because this response never ends on
   * its own: it runs until the viewer navigates away. Two things follow from
   * that, and both are load-bearing. The abort releases the connection to the
   * camera — without it this process would keep pulling RTSP for a tab that
   * closed. And the copy goes through `pipeline`, not `.pipe()`: aborting
   * makes the source emit `error`, which `.pipe()` leaves unhandled, and an
   * unhandled `error` event on a stream takes the whole process down. Every
   * viewer closing a tab would have killed the API.
   */
  @Get('cameras/:roomId/stream')
  @Permission('cameras.view')
  async stream(@Param('roomId', ParseUUIDPipe) roomId: string, @Res() res: Response): Promise<void> {
    const { name, source } = await this.cameras.resolve(roomId);

    const abort = new AbortController();
    res.on('close', () => abort.abort());

    const upstream = await this.gateway.openStream(name, source, abort.signal);
    if (!upstream?.body) {
      res.status(502).json({ error: { code: 'UPSTREAM_UNAVAILABLE', message: 'No video from the camera.' } });
      return;
    }

    res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');

    try {
      await pipeline(Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]), res);
    } catch {
      // The viewer navigating away is how a live stream ends, not a failure.
    }
  }

  /** One frame, for the still shown before anybody presses play. */
  @Get('cameras/:roomId/snapshot')
  @Permission('cameras.view')
  async snapshot(@Param('roomId', ParseUUIDPipe) roomId: string, @Res() res: Response): Promise<void> {
    const { name, source } = await this.cameras.resolve(roomId);
    const frame = await this.gateway.snapshot(name, source);
    if (!frame) {
      res.status(502).json({ error: { code: 'UPSTREAM_UNAVAILABLE', message: 'No picture from the camera.' } });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(frame);
  }
}
