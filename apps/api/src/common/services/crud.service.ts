import { NotFoundException } from '@nestjs/common';
import type { DeepPartial, EntityTarget, FindManyOptions, FindOptionsWhere, ObjectLiteral } from 'typeorm';
import { ILike } from 'typeorm';
import type { Paginated } from '@edu/contracts';
import type { OrgOwnedEntity } from '../../database/entities';
import type { TenantRepository, TenantRepositoryFactory } from '../tenant/tenant.repository';
import { escapeLike, paginate, type PaginationQueryDto } from '../dto/pagination.dto';
import { type MessageKey, msg } from '../i18n';

/**
 * Shared list/get/create/update/delete over a `TenantRepository`.
 *
 * Exists so eight resources do not each hand-roll the same paginated query and
 * the same "did I remember the tenant filter?" question. Every method here goes
 * through the tenant repository, so subclasses cannot accidentally reach an
 * unscoped one.
 */
export abstract class CrudService<T extends OrgOwnedEntity & ObjectLiteral> {
  protected readonly repo: TenantRepository<T>;

  protected constructor(
    repos: TenantRepositoryFactory,
    target: EntityTarget<T>,
    /** The "X not found" message, translated for the caller. */
    protected readonly notFoundKey: MessageKey,
    /** Columns a `?search=` term matches against. */
    protected readonly searchableColumns: (keyof T & string)[] = [],
    /** Columns a client may sort by. Anything else is rejected. */
    protected readonly sortableColumns: (keyof T & string)[] = [],
    protected readonly defaultSort: { column: keyof T & string; dir: 'ASC' | 'DESC' } = {
      column: 'createdAt' as keyof T & string,
      dir: 'DESC',
    },
  ) {
    this.repo = repos.forEntity(target);
  }

  /** Extra filters a subclass wants folded into the list query. */
  protected buildWhere(_query: PaginationQueryDto): FindOptionsWhere<T> {
    return {} as FindOptionsWhere<T>;
  }

  /** Relations to eager-load for list responses. */
  protected listRelations(): FindManyOptions<T>['relations'] {
    return undefined;
  }

  protected detailRelations(): FindManyOptions<T>['relations'] {
    return this.listRelations();
  }

  /** `scope` narrows the list further, for a subclass that has to look something up first. */
  async list(query: PaginationQueryDto, scope?: FindOptionsWhere<T>): Promise<Paginated<T>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const base = { ...this.buildWhere(query), ...scope };

    // A search term expands into an OR across the searchable columns; each
    // branch carries the base filter, and the tenant repository then stamps the
    // organization onto every branch — an unscoped branch would open the whole
    // query up.
    let where: FindOptionsWhere<T> | FindOptionsWhere<T>[] = base;
    const term = query.search?.trim();
    if (term && this.searchableColumns.length > 0) {
      const pattern = `%${escapeLike(term)}%`;
      where = this.searchableColumns.map(
        (column) => ({ ...base, [column]: ILike(pattern) }) as FindOptionsWhere<T>,
      );
    }

    const sortColumn =
      query.sortBy && this.sortableColumns.includes(query.sortBy as keyof T & string)
        ? (query.sortBy as keyof T & string)
        : this.defaultSort.column;
    const sortDir = query.sortDir === 'asc' ? 'ASC' : query.sortDir === 'desc' ? 'DESC' : this.defaultSort.dir;

    const [items, total] = await this.repo.findAndCount({
      where,
      relations: this.listRelations(),
      order: { [sortColumn]: sortDir } as FindManyOptions<T>['order'],
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    return paginate(items, total, page, pageSize);
  }

  async findOne(id: string): Promise<T> {
    const found = await this.repo.findOneById(id, { relations: this.detailRelations() });
    if (!found) throw new NotFoundException(msg(this.notFoundKey));
    return found;
  }

  async create(data: DeepPartial<T>): Promise<T> {
    const saved = await this.repo.save(this.repo.create(data));
    // Re-read so the response carries relations and database defaults rather
    // than only the fields the caller happened to send.
    return this.findOne(saved.id);
  }

  async update(id: string, data: DeepPartial<T>): Promise<T> {
    await this.findOne(id); // 404s before touching anything
    await this.repo.update(id, data as Partial<T>);
    return this.findOne(id);
  }

  async remove(id: string): Promise<T> {
    const existing = await this.findOne(id);
    await this.repo.delete(id);
    return existing;
  }
}
