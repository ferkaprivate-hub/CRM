import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { IsNull } from 'typeorm';
import type { CreateGradingCategoryInput, GradingCategoryDto, UpdateGradingCategoryInput } from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import { GradingCategory } from '../../database/entities';

/**
 * A centre's grading categories (Settings → Grading categories).
 *
 * Editing one changes new lessons only and deleting one archives it, because a
 * lesson keeps its own copy of what it was graded by (`LessonGradesService`).
 */
@Injectable()
export class GradingCategoriesService {
  private readonly categories: TenantRepository<GradingCategory>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    this.categories = repos.forEntity(GradingCategory);
  }

  /** In the order they were made, which is the order the + menu offers them in. */
  async list(): Promise<GradingCategoryDto[]> {
    const rows = await this.categories.find({ where: { archivedAt: IsNull() }, order: { createdAt: 'ASC', id: 'ASC' } });
    return rows.map(toDto);
  }

  async create(dto: CreateGradingCategoryInput): Promise<GradingCategoryDto> {
    await this.assertNameFree(dto.name, null);
    return toDto(
      await this.categories.save(this.categories.create({ name: dto.name, maxPoints: dto.maxPoints, archivedAt: null })),
    );
  }

  async update(id: string, dto: UpdateGradingCategoryInput): Promise<GradingCategoryDto> {
    const category = await this.require(id);
    if (dto.name !== undefined) await this.assertNameFree(dto.name, id);
    const next = { name: dto.name ?? category.name, maxPoints: dto.maxPoints ?? category.maxPoints };
    await this.categories.update(id, next);
    return toDto({ ...category, ...next });
  }

  async remove(id: string): Promise<GradingCategoryDto> {
    const category = await this.require(id);
    await this.categories.update(id, { archivedAt: new Date() });
    return toDto(category);
  }

  /** One of this organization's, and not deleted. */
  private async require(id: string): Promise<GradingCategory> {
    const category = await this.categories.findOne({ where: { id, archivedAt: IsNull() } });
    if (!category) throw new NotFoundException(msg('notFound.gradingCategory'));
    return category;
  }

  /**
   * Compared here, under a lock, rather than with `lower()` in SQL: a database
   * with the C locale lowers only Latin letters, so «Грамматика» and
   * «ГРАММАТИКА» would both get in. The unique index stays as the last guard.
   */
  private async assertNameFree(name: string, exceptId: string | null): Promise<void> {
    const key = `grading_categories:${this.tenant.requireOrganizationId()}`;
    await this.categories.unsafeRepository.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [key]);
    const live = await this.categories.find({ where: { archivedAt: IsNull() }, select: { id: true, name: true } });
    if (live.some((other) => other.id !== exceptId && other.name.toLowerCase() === name.toLowerCase())) {
      throw new ConflictException(msg('gradingCategory.nameTaken'));
    }
  }
}

const toDto = (c: GradingCategory): GradingCategoryDto => ({
  id: c.id,
  name: c.name,
  maxPoints: c.maxPoints,
  createdAt: c.createdAt.toISOString(),
});
