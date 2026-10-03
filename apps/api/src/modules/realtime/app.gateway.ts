import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Server, Socket } from 'socket.io';
import type { ActorType, AdminRole } from '@edu/contracts';
import { ACCESS_COOKIE } from '../auth/cookie.service';
import { AuthService } from '../auth/auth.service';
import { ChatThread } from '../../database/entities';

interface SocketPrincipal {
  id: string;
  actorType: ActorType;
  organizationId: string | null;
  adminRole: AdminRole | null;
}

/**
 * The realtime channel, replacing Supabase Realtime.
 *
 * Authentication reuses the same httpOnly access cookie the HTTP API uses, so
 * there is no second token to mint, leak or expire independently. A connection
 * that cannot be identified is closed rather than left anonymous.
 *
 * **The path must stay under `/api`.** The access cookie is set with
 * `path=/api`, so a socket served from `/socket.io` is a socket the browser
 * sends no cookie to: the handshake arrives anonymous, this closes it, and
 * every realtime feature dies silently while HTTP carries on working. That
 * was the state of things until it was found. Widening the cookie to `/`
 * would fix it too, at the cost of sending the access token with every static
 * asset — so the socket moved instead.
 *
 * Rooms:
 *   user:<actorType>:<id>  — notifications addressed to one principal
 *   thread:<id>            — one support conversation
 */
@WebSocketGateway({ path: '/api/socket.io', cors: false })
export class AppGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(AppGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly auth: AuthService,
    @InjectDataSource('admin') private readonly ds: DataSource,
  ) {}

  /** Sockets carry cookies in a header; there is no cookie-parser here. */
  private readCookie(raw: string | undefined, name: string): string | null {
    if (!raw) return null;
    for (const part of raw.split(';')) {
      const [k, ...rest] = part.trim().split('=');
      if (k === name) return decodeURIComponent(rest.join('='));
    }
    return null;
  }

  private principalOf(client: Socket): SocketPrincipal | null {
    return (client.data.principal as SocketPrincipal | undefined) ?? null;
  }

  async handleConnection(client: Socket): Promise<void> {
    const token = this.readCookie(client.handshake.headers.cookie, ACCESS_COOKIE);
    if (!token) {
      client.disconnect(true);
      return;
    }

    try {
      const payload = this.auth.verifyAccessToken(token);
      const principal = await this.auth.loadPrincipal(payload.actor, payload.sub);
      // Same tokenVersion check the HTTP guard makes, so a revoked session
      // cannot hold a socket open indefinitely.
      if (!principal || principal.auth.tokenVersion !== payload.ver) {
        client.disconnect(true);
        return;
      }

      const p: SocketPrincipal = {
        id: principal.auth.id,
        actorType: principal.auth.actorType,
        organizationId: principal.auth.organizationId,
        adminRole: principal.auth.adminRole,
      };
      client.data.principal = p;
      await client.join(this.userRoom(p.actorType, p.id));
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: Socket): void {
    // Socket.io removes the socket from its rooms on its own.
  }

  /**
   * Join a thread's room — but only after confirming the caller owns it.
   * Without the ownership check any authenticated user could subscribe to any
   * conversation by guessing an id.
   */
  @SubscribeMessage('subscribe:thread')
  async subscribeThread(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { threadId?: string },
  ): Promise<{ ok: boolean; reason?: string }> {
    const principal = this.principalOf(client);
    if (!principal || !body?.threadId) return { ok: false, reason: 'unauthenticated' };

    const thread = await this.ds
      .getRepository(ChatThread)
      .findOne({ where: { id: body.threadId } });
    if (!thread) return { ok: false, reason: 'not found' };

    // The platform owner sees every conversation; everyone else only their
    // own. A CRM member is a platform admin too, but support chats are not
    // theirs to read.
    const owns =
      (principal.actorType === 'admin' && principal.adminRole === 'owner') ||
      (thread.actorType === principal.actorType && thread.actorId === principal.id);
    if (!owns) return { ok: false, reason: 'forbidden' };

    await client.join(this.threadRoom(thread.id));
    return { ok: true };
  }

  @SubscribeMessage('unsubscribe:thread')
  async unsubscribeThread(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { threadId?: string },
  ): Promise<{ ok: boolean }> {
    if (body?.threadId) await client.leave(this.threadRoom(body.threadId));
    return { ok: true };
  }

  userRoom(actorType: ActorType, actorId: string): string {
    return `user:${actorType}:${actorId}`;
  }

  threadRoom(threadId: string): string {
    return `thread:${threadId}`;
  }

  emitToUser(actorType: ActorType, actorId: string, event: string, payload: unknown): void {
    this.server?.to(this.userRoom(actorType, actorId)).emit(event, payload);
  }

  emitToThread(threadId: string, event: string, payload: unknown): void {
    this.server?.to(this.threadRoom(threadId)).emit(event, payload);
  }
}
