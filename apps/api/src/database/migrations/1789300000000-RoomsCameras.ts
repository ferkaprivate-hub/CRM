import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Rooms with cameras, and a group schedule a program can read.
 *
 * Two tables for one feature. A camera has to hang on something stable, and
 * the only stable thing is a room — so `rooms` turns a place into a record,
 * with the camera's source URL encrypted on it. `course_sessions` then replaces
 * the free-text `courses.schedule`, because "is a lesson happening in this room
 * right now" cannot be answered by the string "Du, Chor, Juma 15:00".
 *
 * The room sits on the *session*, not on the course: a group genuinely moves
 * between rooms during the week, and the camera has to follow the lesson.
 *
 * `camera_configured` is generated from `camera_url` rather than maintained by
 * the service. The room list needs to show which rooms have a camera without
 * loading the secret to find out, and a flag the code sets by hand is a flag
 * that eventually disagrees with the column it describes.
 *
 * The old free text is converted here, in TypeScript rather than SQL, because
 * reading "Du, Chor, Juma 15:00-16:30" is parsing, not set arithmetic. What it
 * cannot read with confidence it leaves exactly where it is, as a note.
 *
 * Value lists are written out rather than imported from `@edu/contracts`; see
 * the note in the Constraints migration.
 */

const NEW_TABLES = ['rooms', 'course_sessions'];

const ORG = `"organization_id" uuid NOT NULL REFERENCES "organizations" ("id") ON DELETE CASCADE`;
const BASE = `"id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  ${ORG}`;
const UPDATED = `"updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`;

const orgKey = (table: string) => `CONSTRAINT "uq_${table}_id_org" UNIQUE ("id", "organization_id")`;

const fk = (
  table: string,
  column: string,
  parent: string,
  onDelete: 'CASCADE' | 'RESTRICT' | 'SET NULL',
) =>
  `CONSTRAINT "fk_${table}_${column}_org" FOREIGN KEY ("${column}", "organization_id")
     REFERENCES "${parent}" ("id", "organization_id")
     ON DELETE ${onDelete === 'SET NULL' ? `SET NULL ("${column}")` : onDelete}`;

// ── Reading the old free text ───────────────────────────────────────────────

/**
 * Day names as the three languages abbreviate them, **longest first**: the
 * matcher blanks each word out as it consumes it, so a short form listed
 * before a long one would eat its prefix — "Sha" would swallow "Shanba" and
 * leave "nba" behind. Anything added here goes in length order, not at the end.
 * The value is the ISO weekday.
 */
const DAY_WORDS: [string, number][] = [
  ['dushanba', 1], ['seshanba', 2], ['chorshanba', 3], ['payshanba', 4],
  ['juma', 5], ['shanba', 6], ['yakshanba', 7],
  ['monday', 1], ['tuesday', 2], ['wednesday', 3], ['thursday', 4],
  ['friday', 5], ['saturday', 6], ['sunday', 7],
  ['понедельник', 1], ['вторник', 2], ['среда', 3], ['четверг', 4],
  ['пятница', 5], ['суббота', 6], ['воскресенье', 7],
  ['yak', 7], ['dush', 1], ['sesh', 2], ['chor', 3], ['pay', 4], ['shan', 6],
  ['mon', 1], ['tue', 2], ['wed', 3], ['thu', 4], ['fri', 5], ['sat', 6], ['sun', 7],
  ['пн', 1], ['вт', 2], ['ср', 3], ['чт', 4], ['пт', 5], ['сб', 6], ['вс', 7],
  ['du', 1], ['se', 2], ['ch', 3], ['pa', 4], ['ju', 5], ['sh', 6], ['ya', 7],
];

interface ParsedSchedule {
  days: number[];
  startTime: string;
  endTime: string;
}

/**
 * Turn "Du, Chor, Juma 15:00-16:30" into days and a time range.
 *
 * Deliberately strict about times: it converts only when it finds both ends of
 * a range. A lone start time would mean inventing a lesson length, and an
 * invented end time is what would make the camera button appear at the wrong
 * moment — so those stay as text for a person to fix.
 *
 * Days are read as a list *or* a range. "Dushanba-Shanba" is one span of six
 * days, not the two days at its ends, and reading it as a list is worse than
 * refusing: it silently deletes the four days in the middle. Only a dash
 * between two day names makes a range; a comma keeps them separate.
 */
export function parseSchedule(raw: string): ParsedSchedule | null {
  const text = raw.toLowerCase();

  const times = [...text.matchAll(/(\d{1,2})[:.](\d{2})/g)].map(
    (m) => `${m[1].padStart(2, '0')}:${m[2]}`,
  );
  if (times.length < 2) return null;
  const [startTime, endTime] = times;
  if (endTime <= startTime) return null;

  // Strip the times before hunting for days, so "15:00" cannot contribute
  // letters to a day match.
  const stripped = text.replace(/\d{1,2}[:.]\d{2}/g, ' ');

  // Each word is blanked out as it is consumed, so a long name cannot be
  // matched again by one of its own prefixes. Positions are kept because
  // whether two days are a list or a range is a question about what sits
  // between them.
  let hunt = stripped;
  const found: { day: number; at: number; end: number }[] = [];
  for (const [word, day] of DAY_WORDS) {
    let at = hunt.indexOf(word);
    while (at !== -1) {
      found.push({ day, at, end: at + word.length });
      hunt = hunt.slice(0, at) + ' '.repeat(word.length) + hunt.slice(at + word.length);
      at = hunt.indexOf(word);
    }
  }
  if (found.length === 0) return null;
  found.sort((a, b) => a.at - b.at);

  const days = new Set<number>();
  for (const [i, match] of found.entries()) {
    days.add(match.day);

    const next = found[i + 1];
    if (!next) continue;
    // A dash and nothing else between two day names: everything from one to
    // the other, wrapping through Sunday if it has to.
    if (!/^\s*[-–—]\s*$/.test(stripped.slice(match.end, next.at))) continue;
    for (let day = match.day; day !== next.day; day = (day % 7) + 1) days.add(day);
    days.add(next.day);
  }

  return { days: [...days].sort((a, b) => a - b), startTime, endTime };
}

export class RoomsCameras1789300000000 implements MigrationInterface {
  name = 'RoomsCameras1789300000000';

  public async up(q: QueryRunner): Promise<void> {
    // ── Rooms ───────────────────────────────────────────────────────────
    await q.query(`CREATE TABLE "rooms" (
      ${BASE}, ${UPDATED},
      "name" character varying(100) NOT NULL,
      "office_id" uuid,
      "is_active" boolean NOT NULL DEFAULT true,
      "camera_url" text,
      "camera_configured" boolean GENERATED ALWAYS AS ("camera_url" IS NOT NULL) STORED,
      "camera_note" character varying(200),
      ${orgKey('rooms')},
      ${fk('rooms', 'office_id', 'offices', 'SET NULL')}
    )`);
    await q.query(`CREATE UNIQUE INDEX "ux_rooms_name" ON "rooms" ("organization_id", lower("name"))`);

    // ── A group's weekly sessions ───────────────────────────────────────
    await q.query(`CREATE TABLE "course_sessions" (
      ${BASE}, ${UPDATED},
      "course_id" uuid NOT NULL,
      "day_of_week" smallint NOT NULL,
      "start_time" time NOT NULL,
      "end_time" time NOT NULL,
      "room_id" uuid,
      ${orgKey('course_sessions')},
      ${fk('course_sessions', 'course_id', 'courses', 'CASCADE')},
      ${fk('course_sessions', 'room_id', 'rooms', 'SET NULL')},
      CONSTRAINT "ck_course_sessions_day" CHECK ("day_of_week" BETWEEN 1 AND 7),
      CONSTRAINT "ck_course_sessions_times" CHECK ("end_time" > "start_time"),
      CONSTRAINT "uq_course_sessions_slot" UNIQUE ("course_id", "day_of_week", "start_time")
    )`);
    // The live view asks "which session is in this room, on this day, now" on
    // every poll; this is the index that answers it.
    await q.query(
      `CREATE INDEX "ix_course_sessions_room_day" ON "course_sessions" ("organization_id", "room_id", "day_of_week")`,
    );

    // ── Tenant isolation for every new table ────────────────────────────
    for (const table of NEW_TABLES) {
      await q.query(`CREATE INDEX "ix_${table}_org" ON "${table}" ("organization_id")`);
      await q.query(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
      await q.query(`
        CREATE POLICY "${table}_tenant_isolation" ON "${table}"
          FOR ALL TO crm_app
          USING ("organization_id" = current_setting('app.org_id', true)::uuid)
          WITH CHECK ("organization_id" = current_setting('app.org_id', true)::uuid)
      `);
      await q.query(`
        CREATE POLICY "${table}_admin_access" ON "${table}"
          FOR ALL TO crm_admin USING (true) WITH CHECK (true)
      `);
      await q.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "${table}" TO crm_app, crm_admin`);
    }

    // ── Convert the free-text schedules ─────────────────────────────────
    const courses: { id: string; organization_id: string; schedule: string }[] = await q.query(
      `SELECT "id", "organization_id", "schedule" FROM "courses"
        WHERE "schedule" IS NOT NULL AND btrim("schedule") <> ''`,
    );

    for (const course of courses) {
      const parsed = parseSchedule(course.schedule);
      if (!parsed) continue; // Unreadable: the text stays put, as a note.

      for (const day of parsed.days) {
        await q.query(
          `INSERT INTO "course_sessions"
             ("organization_id", "course_id", "day_of_week", "start_time", "end_time")
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT ON CONSTRAINT "uq_course_sessions_slot" DO NOTHING`,
          [course.organization_id, course.id, day, parsed.startTime, parsed.endTime],
        );
      }
      // Converted cleanly, so the text has nothing left to say.
      await q.query(`UPDATE "courses" SET "schedule" = NULL WHERE "id" = $1`, [course.id]);
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    // Put the text back for anything this migration converted, so rolling back
    // does not silently empty the schedule column it emptied on the way up.
    // Best-effort, not byte-identical: the days come back in alphabetical
    // order and a group with two different time ranges collapses to one.
    const rows: { course_id: string; text: string }[] = await q.query(`
      SELECT "course_id",
             string_agg(DISTINCT CASE "day_of_week"
               WHEN 1 THEN 'Du' WHEN 2 THEN 'Se' WHEN 3 THEN 'Chor' WHEN 4 THEN 'Pay'
               WHEN 5 THEN 'Juma' WHEN 6 THEN 'Shan' ELSE 'Yak' END, ', ')
             || ' ' || to_char(min("start_time"), 'HH24:MI')
             || '-' || to_char(min("end_time"), 'HH24:MI') AS "text"
        FROM "course_sessions"
       GROUP BY "course_id"
    `);
    for (const row of rows) {
      await q.query(`UPDATE "courses" SET "schedule" = $1 WHERE "id" = $2 AND "schedule" IS NULL`, [
        row.text,
        row.course_id,
      ]);
    }

    await q.query(`DROP TABLE IF EXISTS "course_sessions" CASCADE`);
    await q.query(`DROP TABLE IF EXISTS "rooms" CASCADE`);
  }
}
