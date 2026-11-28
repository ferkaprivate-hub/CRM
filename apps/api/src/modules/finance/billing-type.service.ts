import { Injectable } from '@nestjs/common';
import type { BillingType } from '@edu/contracts';
import { billsDaily } from '@edu/finance';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { type Course, Settings } from '../../database/entities';

/**
 * Oylik or Kunlik, for the organization in context.
 *
 * One switch for the whole course centre (`settings.billing_type`, the owner's
 * decision); a private school always bills a whole month. Whether a *group*
 * bills by lessons also needs its lesson days: a group made before they were
 * asked for has none and bills the whole month even under Kunlik.
 */
@Injectable()
export class BillingTypeService {
  private readonly settings;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
  ) {
    this.settings = repos.forEntity(Settings);
  }

  /** The organization's billing type. A centre without a settings row yet is Oylik. */
  async current(): Promise<BillingType> {
    if (this.tenant.orgType !== 'course_center') return 'monthly';
    const row = await this.settings.findOne({ where: {} });
    return row?.billingType ?? 'monthly';
  }

  /** Whether a group bills by lessons under a given type. */
  static dailyUnder(type: BillingType, course: Pick<Course, 'billingWeekdays'>): boolean {
    return billsDaily({ billingType: type, billingWeekdays: course.billingWeekdays });
  }

  /** Whether a group bills by lessons now. */
  async isDaily(course: Pick<Course, 'billingWeekdays'>): Promise<boolean> {
    return BillingTypeService.dailyUnder(await this.current(), course);
  }
}
