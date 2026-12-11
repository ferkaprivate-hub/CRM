import { join } from 'node:path';
import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import type { AttendanceStatus, DateOnly, Language } from '@edu/contracts';
import { translate } from '../../common/i18n';
import { longDate } from './attendance-text';

/**
 * The parents' attendance table, drawn as a PNG on the server (the owner's
 * decision of 2026-12-12: "a table rendered as a photo").
 *
 * Drawn with @napi-rs/canvas (Skia, prebuilt for Windows, glibc and musl, so
 * it runs on a developer's PC and in the API's Alpine image alike, with no
 * browser). The font is bundled (`src/assets/fonts`, Noto Sans under the OFL,
 * copied into `dist/assets` by the build) because the image has no system
 * fonts to rely on, and it has to draw Latin, Cyrillic and the Uzbek ‘.
 *
 * Laid out for a phone: 1080 px wide (wider only when a day has many lessons),
 * large type, one row a student, a coloured word for each mark. A long class is
 * cut into several pictures (`ROWS_PER_IMAGE`) so none becomes too tall for
 * Telegram to show legibly.
 *
 * The table is a list of columns, so the readiness mark the owner will specify
 * later is one more entry in `columnsFor`; nothing else has to move.
 */

export interface AttendanceTable {
  language: Language;
  centre: string;
  group: string;
  date: DateOnly;
  lessons: { startTime: string; endTime: string }[];
  students: { name: string; marks: (AttendanceStatus | null)[] }[];
}

export const ROWS_PER_IMAGE = 30;

const FONT = 'EduWay Sans';
const FONT_BOLD = 'EduWay Sans Bold';
const FONT_DIR = join(__dirname, '..', '..', 'assets', 'fonts');
let fontsReady = false;

function loadFonts(): void {
  if (fontsReady) return;
  GlobalFonts.registerFromPath(join(FONT_DIR, 'NotoSans-Regular.ttf'), FONT);
  GlobalFonts.registerFromPath(join(FONT_DIR, 'NotoSans-Bold.ttf'), FONT_BOLD);
  fontsReady = true;
}

const WIDTH = 1080;
const MARGIN = 48;
const NUMBER_WIDTH = 64;
const MIN_NAME_WIDTH = 360;
const ROW = 68;
const HEAD_ROW = 60;
const PILL = 44;

const INK = '#0f172a';
const MUTED = '#64748b';
const FAINT = '#94a3b8';
const LINE = '#e2e8f0';
const STRIPE = '#f8fafc';
const BRAND = '#0284c7';

const TONES: Record<AttendanceStatus, { fill: string; text: string }> = {
  present: { fill: '#dcfce7', text: '#15803d' },
  late: { fill: '#fef3c7', text: '#b45309' },
  absent: { fill: '#fee2e2', text: '#b91c1c' },
  excused: { fill: '#e0f2fe', text: '#0369a1' },
};

const font = (size: number, bold = false) => `${size}px "${bold ? FONT_BOLD : FONT}"`;

/** A column of the table: its header, its width, and how one student's cell is drawn. */
interface Column {
  header: string;
  width: number;
  cell: (ctx: SKRSContext2D, x: number, y: number, student: AttendanceTable['students'][number]) => void;
  footer?: string;
}

/** Cut a text to fit, with an ellipsis. */
function fit(ctx: SKRSContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function roundRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** One column per lesson of the day: its time on top, each student's mark as a coloured word. */
function lessonColumns(ctx: SKRSContext2D, table: AttendanceTable): Column[] {
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate(table.language, key, params);
  const label: Record<AttendanceStatus, string> = {
    present: t('attendanceImage.present'),
    late: t('attendanceImage.late'),
    absent: t('attendanceImage.absent'),
    excused: t('attendanceImage.excused'),
  };
  ctx.font = font(24, true);
  const widest = Math.max(...Object.values(label).map((l) => ctx.measureText(l).width));
  return table.lessons.map((lesson, index) => {
    const marked = table.students.filter((s) => s.marks[index] !== null);
    const came = marked.filter((s) => s.marks[index] === 'present' || s.marks[index] === 'late').length;
    const footer = t('attendanceImage.summary', { came, total: marked.length });
    ctx.font = font(22);
    const footerWidth = ctx.measureText(footer).width;
    ctx.font = font(24, true);
    const header = `${lesson.startTime}–${lesson.endTime}`;
    const width = Math.ceil(Math.max(220, widest + 64, ctx.measureText(header).width + 40, footerWidth + 32));
    return {
      header,
      width,
      footer,
      cell: (c, x, y, student) => {
        const mark = student.marks[index];
        if (!mark) {
          c.font = font(26);
          c.fillStyle = FAINT;
          c.textAlign = 'center';
          c.fillText('—', x + width / 2, y + ROW / 2);
          return;
        }
        const tone = TONES[mark];
        c.font = font(24, true);
        const pillWidth = Math.min(width - 24, c.measureText(label[mark]).width + 40);
        roundRect(c, x + (width - pillWidth) / 2, y + (ROW - PILL) / 2, pillWidth, PILL, PILL / 2);
        c.fillStyle = tone.fill;
        c.fill();
        c.fillStyle = tone.text;
        c.textAlign = 'center';
        c.fillText(label[mark], x + width / 2, y + ROW / 2 + 1);
      },
    };
  });
}

/** Every column after the student's name. The readiness mark (later) is added here. */
function columnsFor(ctx: SKRSContext2D, table: AttendanceTable): Column[] {
  return [...lessonColumns(ctx, table)];
}

/**
 * Draw the table, cut into pictures of at most `ROWS_PER_IMAGE` students. A
 * group with nobody marked still gets one picture with its header.
 */
export async function renderAttendanceTable(table: AttendanceTable): Promise<Buffer[]> {
  loadFonts();
  const parts: AttendanceTable['students'][] = [];
  for (let i = 0; i < table.students.length; i += ROWS_PER_IMAGE) parts.push(table.students.slice(i, i + ROWS_PER_IMAGE));
  if (parts.length === 0) parts.push([]);
  const images: Buffer[] = [];
  for (let p = 0; p < parts.length; p++) {
    images.push(await renderPart(table, parts[p], p * ROWS_PER_IMAGE, parts.length > 1 ? `${p + 1}/${parts.length}` : null));
  }
  return images;
}

async function renderPart(
  table: AttendanceTable,
  students: AttendanceTable['students'],
  firstNumber: number,
  partLabel: string | null,
): Promise<Buffer> {
  // Measured on a scratch canvas first: the width depends on the columns.
  const columns = columnsFor(createCanvas(10, 10).getContext('2d'), table);
  const columnsWidth = columns.reduce((sum, c) => sum + c.width, 0);
  const width = Math.max(WIDTH, MARGIN * 2 + NUMBER_WIDTH + MIN_NAME_WIDTH + columnsWidth);
  const nameWidth = width - MARGIN * 2 - NUMBER_WIDTH - columnsWidth;

  const bandHeight = 176;
  const titleBlock = 128;
  const tableTop = bandHeight + titleBlock;
  const footerRow = columns.some((c) => c.footer) ? 56 : 0;
  const height = tableTop + HEAD_ROW + Math.max(students.length, 1) * ROW + footerRow + 96;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // The band: what this is, and whose.
  ctx.fillStyle = BRAND;
  ctx.fillRect(0, 0, width, bandHeight);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e0f2fe';
  ctx.font = font(28, true);
  ctx.fillText(translate(table.language, 'attendanceImage.title').toUpperCase(), MARGIN, 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(42, true);
  ctx.fillText(fit(ctx, table.centre, width - MARGIN * 2), MARGIN, 118);

  // The group and the date.
  ctx.fillStyle = INK;
  ctx.font = font(38, true);
  ctx.fillText(fit(ctx, table.group, width - MARGIN * 2 - (partLabel ? 120 : 0)), MARGIN, bandHeight + 50);
  if (partLabel) {
    ctx.textAlign = 'right';
    ctx.fillStyle = FAINT;
    ctx.font = font(28, true);
    ctx.fillText(partLabel, width - MARGIN, bandHeight + 50);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = MUTED;
  ctx.font = font(30);
  ctx.fillText(longDate(table.date, table.language), MARGIN, bandHeight + 98);

  // The header row.
  const left = MARGIN;
  const right = width - MARGIN;
  roundRect(ctx, left, tableTop, right - left, HEAD_ROW, 12);
  ctx.fillStyle = '#f1f5f9';
  ctx.fill();
  ctx.fillStyle = MUTED;
  ctx.font = font(24, true);
  ctx.textAlign = 'center';
  ctx.fillText('#', left + NUMBER_WIDTH / 2, tableTop + HEAD_ROW / 2);
  ctx.textAlign = 'left';
  ctx.fillText(translate(table.language, 'attendanceImage.student'), left + NUMBER_WIDTH, tableTop + HEAD_ROW / 2);
  let x = left + NUMBER_WIDTH + nameWidth;
  ctx.textAlign = 'center';
  for (const column of columns) {
    ctx.fillText(fit(ctx, column.header, column.width - 16), x + column.width / 2, tableTop + HEAD_ROW / 2);
    x += column.width;
  }

  // One row a student.
  let y = tableTop + HEAD_ROW;
  students.forEach((student, i) => {
    if (i % 2 === 1) {
      ctx.fillStyle = STRIPE;
      ctx.fillRect(left, y, right - left, ROW);
    }
    ctx.fillStyle = FAINT;
    ctx.font = font(24);
    ctx.textAlign = 'center';
    ctx.fillText(String(firstNumber + i + 1), left + NUMBER_WIDTH / 2, y + ROW / 2);
    ctx.fillStyle = INK;
    ctx.font = font(28);
    ctx.textAlign = 'left';
    ctx.fillText(fit(ctx, student.name, nameWidth - 16), left + NUMBER_WIDTH, y + ROW / 2);
    let cx = left + NUMBER_WIDTH + nameWidth;
    for (const column of columns) {
      column.cell(ctx, cx, y, student);
      cx += column.width;
    }
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y + ROW - 0.5);
    ctx.lineTo(right, y + ROW - 0.5);
    ctx.stroke();
    y += ROW;
  });
  if (students.length === 0) y += ROW;

  // Who came, per lesson.
  if (footerRow) {
    let fx = left + NUMBER_WIDTH + nameWidth;
    ctx.fillStyle = MUTED;
    ctx.font = font(22);
    ctx.textAlign = 'center';
    for (const column of columns) {
      if (column.footer) ctx.fillText(column.footer, fx + column.width / 2, y + footerRow / 2 + 4);
      fx += column.width;
    }
    y += footerRow;
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = FAINT;
  ctx.font = font(22, true);
  ctx.fillText('EduWay', right, height - 40);

  return canvas.encode('png');
}
