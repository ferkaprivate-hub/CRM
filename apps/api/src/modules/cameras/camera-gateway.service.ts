import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';

/**
 * The go2rtc gateway: the only thing in the system that speaks RTSP.
 *
 * A browser cannot play RTSP, so something has to translate. That something
 * sits on the private Docker network with no route in from outside, and only
 * this API talks to it — which is also what authorizes the cameras: a
 * viewer's request is checked against their organization here, before a single
 * frame is fetched.
 *
 * Every call passes both `src` (the camera URL) and `name` (an opaque id built
 * from the room). go2rtc resolves that pair itself: it reuses the stream when
 * one already exists under that name and re-points it when the URL has
 * changed. So there is no registration step to get out of step with the
 * database, nothing to clean up when a camera is edited, and a gateway restart
 * heals on the next request. The name still matters — without it every viewer
 * would open their own connection to the same camera instead of sharing one.
 */
@Injectable()
export class CameraGatewayService {
  private readonly base: string | null;

  constructor(@Inject(ENV) env: Env) {
    this.base = env.CAMERA_GATEWAY_URL?.replace(/\/+$/, '') ?? null;
  }

  /** False when this deployment has no gateway container at all. */
  get configured(): boolean {
    return this.base !== null;
  }

  /** The gateway-side name for a room's camera, which leaks nothing about it. */
  streamName(roomId: string): string {
    return `room_${roomId.replace(/-/g, '')}`;
  }

  /**
   * A single frame: the "does this camera work?" check, and the still shown
   * before anybody presses play.
   */
  async snapshot(name: string, source: string, timeoutMs = 15_000): Promise<Buffer | null> {
    if (!this.base) return null;
    try {
      const res = await fetch(this.url('frame.jpeg', name, source), {
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return null;
      const bytes = Buffer.from(await res.arrayBuffer());
      // A source that never produced a frame still answers 200, with nothing
      // in it — which would otherwise read as success.
      return bytes.length > 0 ? bytes : null;
    } catch {
      return null;
    }
  }

  /**
   * The live stream as fragmented MP4.
   *
   * MP4 over plain HTTP rather than WebRTC: WebRTC wants UDP ports published
   * on a host that deliberately publishes none, and this arrives through the
   * same reverse proxy as everything else, with the same cookie already
   * checked. The cost is a second or two of latency, which nobody watching a
   * classroom will notice.
   *
   * The caller owns the returned body and must consume or cancel it.
   */
  async openStream(name: string, source: string, signal: AbortSignal): Promise<Response | null> {
    if (!this.base) return null;
    try {
      const res = await fetch(this.url('stream.mp4', name, source), { signal });
      return res.ok && res.body ? res : null;
    } catch {
      return null;
    }
  }

  private url(endpoint: string, name: string, source: string): string {
    return (
      `${this.base}/api/${endpoint}` +
      `?src=${encodeURIComponent(source)}&name=${encodeURIComponent(name)}`
    );
  }
}
