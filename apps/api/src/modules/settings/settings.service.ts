import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Settings } from '../../database/entities';
import type { UpdateSettingsDto } from './dto/settings.dto';

/** Sensible starting vocabulary for a new organization. */
export const DEFAULT_PAYMENT_METHODS = ['cash', 'card', 'transfer', 'bank'];

@Injectable()
export class SettingsService {
  private readonly repo;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    this.repo = repos.forEntity(Settings);
  }

  /**
   * Exactly one settings row per organization, created on first read.
   *
   * The old code generated `Math.floor(Math.random() * 1000000) + 2` as the
   * primary key with no per-org uniqueness, so two rows for one organization
   * were a collision away. A UNIQUE constraint on organization_id now makes
   * that impossible, and this method is the only writer.
   */
  async getOrCreate(): Promise<Settings> {
    const existing = await this.repo.findOne({ where: {} });
    if (existing) return existing;

    return this.repo.save(
      this.repo.create({
        paymentMethods: DEFAULT_PAYMENT_METHODS,
        groupLevels: [],
        subjects: [],
      }),
    );
  }

  async update(dto: UpdateSettingsDto): Promise<Settings> {
    const current = await this.getOrCreate();
    await this.repo.update(current.id, dto as Partial<Settings>);
    return this.getOrCreate();
  }

  /**
   * The vocabulary `Payment.paymentMethod` is validated against.
   *
   * Deliberately not a database CHECK: this list is per-organization data, and
   * hard-coding it in the schema is exactly why the old constraint rejected
   * 'bank' while the default settings offered it.
   */
  async allowedPaymentMethods(): Promise<string[]> {
    const settings = await this.getOrCreate();
    return settings.paymentMethods.length > 0 ? settings.paymentMethods : DEFAULT_PAYMENT_METHODS;
  }
}
