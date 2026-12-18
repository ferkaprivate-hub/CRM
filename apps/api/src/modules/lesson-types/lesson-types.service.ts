import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { IsNull, type FindManyOptions } from 'typeorm';
import type { CentreLessonTypeDto, CentreLessonTypeInput } from '@edu/contracts';
import { LESSON_TYPE_NAMES, lessonTypeNameToKeep, sameLessonTypeName, type NamedLessonType } from '@edu/core';
import { msg } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { CourseLessonType } from '../../database/entities';

/**
 * A centre's types of lesson (Settings → Lesson types), and which one a lesson
 * has. A type is only a label: nothing here touches money, salaries, grades or
 * the parents' table.
 *
 * Dars (`code` lesson) is what a lesson is when nobody chose another type, so
 * it is stored on a lesson as no type at all and can never be deleted.
 */
@Injectable()
export class LessonTypesService {
  private readonly types: TenantRepository<CourseLessonType>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    this.types = repos.forEntity(CourseLessonType);
  }

  /** Dars first, then in the order they were added, which is the order the choice offers them in. */
  async list(): Promise<CentreLessonTypeDto[]> {
    const rows = await this.load({ where: { archivedAt: IsNull() }, order: { createdAt: 'ASC', id: 'ASC' } });
    return [...rows.filter(isDefault), ...rows.filter((row) => !isDefault(row))].map(toDto);
  }

  /**
   * A name that was deleted brings its type back, the lessons that had it
   * included, instead of a second one they would stand beside.
   */
  async create({ name }: CentreLessonTypeInput): Promise<CentreLessonTypeDto> {
    const rows = await this.lockedRows();
    const typed: NamedLessonType = { code: null, name };
    const deleted = rows
      .filter((row) => row.archivedAt && sameLessonTypeName(row, typed))
      .sort((a, b) => b.archivedAt!.getTime() - a.archivedAt!.getTime())[0];
    const next = deleted ? { code: deleted.code, name: deleted.name && name } : typed;
    this.assertNameFree(next, rows);

    if (!deleted) return toDto(await this.types.save(this.types.create({ ...next, archivedAt: null })));
    await this.types.update(deleted.id, { name: next.name, archivedAt: null });
    return toDto({ ...deleted, ...next, archivedAt: null });
  }

  /** The new name shows on past lessons too: a lesson names its type by reference. */
  async rename(id: string, { name }: CentreLessonTypeInput): Promise<CentreLessonTypeDto> {
    const rows = await this.lockedRows();
    const type = this.require(id, rows);
    const next = { code: type.code, name: lessonTypeNameToKeep(type.code, name) };
    this.assertNameFree(next, rows.filter((row) => row.id !== id));
    await this.types.update(id, { name: next.name });
    return toDto({ ...type, ...next });
  }

  async remove(id: string): Promise<CentreLessonTypeDto> {
    const type = this.require(id, await this.lockedRows());
    if (isDefault(type)) throw new ConflictException(msg('centreLessonType.defaultStays'));
    const archivedAt = new Date();
    await this.types.update(id, { archivedAt });
    return toDto({ ...type, archivedAt });
  }

  // ── On a lesson ───────────────────────────────────────────────────────

  /** What a lesson shows, given the type on its row: with none, it is Dars. */
  async ofLesson(type: CourseLessonType | null | undefined): Promise<CentreLessonTypeDto> {
    return type ? toDto(type) : (await this.list())[0];
  }

  /**
   * What to store on a lesson for the type chosen in its register. It has to be
   * this centre's and not deleted, unless the lesson has it already.
   */
  async toStore(id: string, current: string | null): Promise<string | null> {
    if (id === current) return id;
    const type = await this.types.findOneById(id);
    if (!type) throw new BadRequestException(msg('notFound.centreLessonType'));
    if (type.archivedAt) throw new BadRequestException(msg('centreLessonType.deleted'));
    return isDefault(type) ? null : type.id;
  }

  // ──────────────────────────────────────────────────────────────────────

  /**
   * Every centre starts with Dars and Imtihon, made the first time its list is
   * needed. Dars is always in a list that has been made, so an Imtihon deleted
   * since is not made again. One statement: two people opening it together make
   * them once.
   */
  private async load(options: FindManyOptions<CourseLessonType> = {}): Promise<CourseLessonType[]> {
    const rows = await this.types.find(options);
    if (rows.some(isDefault)) return rows;
    await this.types.unsafeRepository.query(
      `WITH first AS (
         INSERT INTO "course_lesson_types" ("organization_id", "code") VALUES ($1, 'lesson')
         ON CONFLICT DO NOTHING RETURNING "organization_id"
       )
       INSERT INTO "course_lesson_types" ("organization_id", "code") SELECT "organization_id", 'exam' FROM first`,
      [this.tenant.requireOrganizationId()],
    );
    return this.types.find(options);
  }

  /**
   * Every type, deleted ones included, under a lock: names are compared here
   * and not in SQL, whose `lower()` leaves Cyrillic alone in some databases and
   * knows nothing of the built-in names. The unique index is the last guard.
   */
  private async lockedRows(): Promise<CourseLessonType[]> {
    const key = `course_lesson_types:${this.tenant.requireOrganizationId()}`;
    await this.types.unsafeRepository.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [key]);
    return this.load();
  }

  /** One of this centre's, and not deleted. */
  private require(id: string, rows: CourseLessonType[]): CourseLessonType {
    const type = rows.find((row) => row.id === id && !row.archivedAt);
    if (!type) throw new NotFoundException(msg('notFound.centreLessonType'));
    return type;
  }

  private assertNameFree(next: NamedLessonType, rows: CourseLessonType[]): void {
    if (rows.some((row) => !row.archivedAt && sameLessonTypeName(row, next))) {
      throw new ConflictException(msg('centreLessonType.nameTaken'));
    }
  }
}

const isDefault = (type: CourseLessonType): boolean => type.code === 'lesson';

const toDto = (type: CourseLessonType): CentreLessonTypeDto => ({
  id: type.id,
  code: type.name === null ? type.code : null,
  name: type.name ?? (type.code ? LESSON_TYPE_NAMES[type.code].en : ''),
  isDefault: isDefault(type),
  deleted: type.archivedAt !== null,
});
