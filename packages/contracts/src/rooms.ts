import type { Timestamp } from './common';
import type { Weekday } from './enums';

/**
 * Rooms, their cameras, and the weekly sessions a group holds in them.
 *
 * A room is a place, not a label: once a camera hangs on it, "which room" has
 * to mean the same thing to the timetable and to the video wall, and free text
 * cannot carry that. Groups therefore pick a room per session rather than
 * naming one for the whole group — the same group genuinely moves between
 * rooms on different days.
 *
 * The camera's source URL is never in any of these types. It holds the
 * camera's own credentials, so it is encrypted at rest and stays on the
 * server; the browser gets `hasCamera` and a stream it is already entitled to
 * watch.
 */

// ── Rooms ───────────────────────────────────────────────────────────────────

export interface RoomDto {
  id: string;
  name: string;
  /** Always set: a room belongs to exactly one branch. */
  officeId: string;
  officeName: string;
  isActive: boolean;
  /** Whether a camera source is configured. The URL itself never leaves the API. */
  hasCamera: boolean;
  /** Free-text note about the camera — make, position, who to call. */
  cameraNote: string | null;
  createdAt: Timestamp;
}

export interface CreateRoomDto {
  name: string;
  officeId: string;
  isActive?: boolean;
  /** `rtsp://…` (or any source the gateway understands). Write-only. */
  cameraUrl?: string | null;
  cameraNote?: string | null;
}

export type UpdateRoomDto = Partial<CreateRoomDto>;

export const CAMERA_TEST_RESULTS = ['ok', 'unreachable', 'notConfigured', 'gatewayMissing'] as const;
export type CameraTestResult = (typeof CAMERA_TEST_RESULTS)[number];

/**
 * The answer to "does this URL actually produce a picture?", asked before
 * saving.
 *
 * A code rather than a sentence: this is a 200, and the exception filter only
 * translates errors, so the browser renders the wording from its own
 * dictionary like every other built-in code.
 */
export interface CameraTestResultDto {
  ok: boolean;
  result: CameraTestResult;
}

// ── What is happening in each room right now ────────────────────────────────

export interface RoomOccupancyDto {
  courseId: string;
  courseName: string;
  teacherName: string | null;
  /** `HH:MM`. */
  startTime: string;
  endTime: string;
}

export interface LiveRoomDto {
  roomId: string;
  roomName: string;
  officeName: string;
  hasCamera: boolean;
  /** The group in the room at this moment, or null when it is free. */
  now: RoomOccupancyDto | null;
  /** The next group to use the room today, so an empty room still says something. */
  next: RoomOccupancyDto | null;
}

/**
 * The live view of every room.
 *
 * `time` and `weekday` are the organization's own clock rather than the
 * browser's, so a viewer in another country still sees the school's day.
 */
export interface CameraLiveDto {
  /** `HH:MM` in the organization's timezone. */
  time: string;
  weekday: Weekday;
  /** False when the server has no camera gateway configured at all. */
  gatewayConfigured: boolean;
  rooms: LiveRoomDto[];
}

// ── A group's weekly sessions ───────────────────────────────────────────────

export interface CourseSessionDto {
  id: string;
  dayOfWeek: Weekday;
  /** The branch of the room this lesson is in, when it has one. */
  officeId: string | null;
  /** `HH:MM`. */
  startTime: string;
  endTime: string;
  roomId: string | null;
  roomName: string | null;
  roomHasCamera: boolean;
}

/** One weekly lesson on a form, saved as a whole list with its schedule, or at a private school with its group. */
export interface CourseSessionInput {
  dayOfWeek: Weekday;
  startTime: string;
  endTime: string;
  roomId?: string | null;
}
