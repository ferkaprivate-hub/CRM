import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  DataSource,
  type DeepPartial,
  type EntityTarget,
  type FindManyOptions,
  type FindOneOptions,
  type FindOptionsWhere,
  type ObjectLiteral,
  Repository,
  type SelectQueryBuilder,
} from 'typeorm';
import type { OrgOwnedEntity } from '../../database/entities';
import { TenantContext } from './tenant-context';

/**
 * A repository that cannot be used without a tenant.
 *
 * Services never inject `@InjectRepository(X)` — an ESLint rule forbids it
 * outside `src/database` — because the moment they hold a raw repository, one
 * forgotten `.where({ organizationId })` is a cross-tenant read. Here the
 * organization id is injected into every filter and stamped onto every write,
 * so getting it right is the default rather than a thing to remember.
 *
 * The generic is constrained to `OrgOwnedEntity` on purpose: the compiler, not
 * a reviewer, decides which entities need this treatment.
 */
export class TenantRepository<T extends OrgOwnedEntity & ObjectLiteral> {
  constructor(
    private readonly dataSource: DataSource,
    private readonly target: EntityTarget<T>,
    private readonly tenant: TenantContext,
  ) {}

  /**
   * The repository bound to this request's transaction when one is open, so
   * reads see the request's own uncommitted writes and run on the connection
   * where `app.org_id` was set.
   */
  private get repo(): Repository<T> {
    const manager = this.tenant.manager;
    return manager ? manager.getRepository(this.target) : this.dataSource.getRepository(this.target);
  }

  private get orgId(): string {
    return this.tenant.requireOrganizationId();
  }

  /** Merge the tenant predicate into a caller-supplied `where`. */
  private scopeWhere(
    where?: FindOptionsWhere<T> | FindOptionsWhere<T>[],
  ): FindOptionsWhere<T> | FindOptionsWhere<T>[] {
    const organizationId = this.orgId as FindOptionsWhere<T>[keyof FindOptionsWhere<T>];
    if (Array.isArray(where)) {
      // An array of conditions is an OR; each branch must be scoped, otherwise
      // one unscoped branch opens the whole query up.
      return where.map((w) => ({ ...w, organizationId }) as FindOptionsWhere<T>);
    }
    return { ...(where ?? {}), organizationId } as FindOptionsWhere<T>;
  }

  find(options: FindManyOptions<T> = {}): Promise<T[]> {
    return this.repo.find({ ...options, where: this.scopeWhere(options.where) });
  }

  findAndCount(options: FindManyOptions<T> = {}): Promise<[T[], number]> {
    return this.repo.findAndCount({ ...options, where: this.scopeWhere(options.where) });
  }

  findOne(options: FindOneOptions<T>): Promise<T | null> {
    return this.repo.findOne({ ...options, where: this.scopeWhere(options.where) });
  }

  findOneById(id: string, options: Omit<FindOneOptions<T>, 'where'> = {}): Promise<T | null> {
    return this.repo.findOne({
      ...options,
      where: { id, organizationId: this.orgId } as unknown as FindOptionsWhere<T>,
    });
  }

  count(options: FindManyOptions<T> = {}): Promise<number> {
    return this.repo.count({ ...options, where: this.scopeWhere(options.where) });
  }

  exists(where: FindOptionsWhere<T>): Promise<boolean> {
    return this.repo.exists({ where: this.scopeWhere(where) });
  }

  /** Build an entity with the tenant already stamped on. */
  create(data: DeepPartial<T>): T {
    return this.repo.create({ ...data, organizationId: this.orgId } as DeepPartial<T>);
  }

  save(entity: DeepPartial<T>): Promise<T>;
  save(entities: DeepPartial<T>[]): Promise<T[]>;
  save(input: DeepPartial<T> | DeepPartial<T>[]): Promise<T | T[]> {
    const orgId = this.orgId;
    if (Array.isArray(input)) {
      return this.repo.save(input.map((e) => ({ ...e, organizationId: orgId }) as DeepPartial<T>));
    }
    return this.repo.save({ ...input, organizationId: orgId } as DeepPartial<T>);
  }

  async update(id: string, data: Partial<T>): Promise<void> {
    // `organizationId` is stripped from the patch: an update must never be able
    // to move a row into another tenant.
    const { organizationId: _ignored, id: _id, ...rest } = data as Record<string, unknown>;
    await this.repo.update({ id, organizationId: this.orgId } as FindOptionsWhere<T>, rest as never);
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete({ id, organizationId: this.orgId } as FindOptionsWhere<T>);
  }

  /**
   * A query builder with the tenant predicate already applied.
   *
   * Subscribers cannot intercept reads, so anything expressed as a builder has
   * to be scoped here. In non-production the generated SQL is asserted to
   * mention `organization_id`, which catches a hand-written builder that drops
   * the alias or overwrites the where clause with `.where()` instead of
   * `.andWhere()`.
   */
  createQueryBuilder(alias: string): SelectQueryBuilder<T> {
    const qb = this.repo
      .createQueryBuilder(alias)
      .where(`${alias}.organization_id = :__orgId`, { __orgId: this.orgId });

    if (process.env.NODE_ENV !== 'production') {
      const originalGetQuery = qb.getQuery.bind(qb);
      qb.getQuery = () => {
        // Inspect the WHERE conditions structurally rather than grepping the
        // rendered SQL. The SELECT list names `organization_id` as a selected
        // column, so a substring check over the whole statement passes even
        // when the tenant predicate has been thrown away.
        const conditions = qb.expressionMap.wheres.map((w) => String(w.condition));
        const scoped = conditions.some((c) => c.includes('organization_id'));
        if (!scoped) {
          throw new Error(
            `Tenant scoping was lost while building a query on "${alias}". ` +
              'No WHERE condition references organization_id — a later .where() ' +
              'replaced the tenant predicate instead of extending it; use ' +
              `.andWhere(). Conditions were: [${conditions.join(' | ')}]`,
          );
        }
        return originalGetQuery();
      };
    }

    return qb;
  }

  /** Escape hatch for the rare query that genuinely needs the raw repository. */
  get unsafeRepository(): Repository<T> {
    return this.repo;
  }
}

@Injectable()
export class TenantRepositoryFactory {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tenant: TenantContext,
  ) {}

  forEntity<T extends OrgOwnedEntity & ObjectLiteral>(
    target: EntityTarget<T>,
  ): TenantRepository<T> {
    return new TenantRepository<T>(this.dataSource, target, this.tenant);
  }
}
