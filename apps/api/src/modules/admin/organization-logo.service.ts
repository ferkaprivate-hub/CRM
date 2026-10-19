import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Organization } from '../../database/entities';
import { msg } from '../../common/i18n';

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/**
 * The file's own first bytes decide what it is, never its name or the
 * browser's claim. SVG is refused on purpose: it can carry script, and the
 * logo is served from our own origin.
 */
function imageType(buffer: Buffer): string | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/**
 * An organization's logo. Set and removed by the platform from the admin
 * dashboard; read by that organization's own people, whose panel shows it in
 * place of EduWay's. Everything goes through the admin connection: the
 * platform side has no tenant, and the organization side only ever asks for
 * the id in its own token.
 */
@Injectable()
export class OrganizationLogoService {
  constructor(@InjectDataSource('admin') private readonly ds: DataSource) {}

  async set(organizationId: string, file: Express.Multer.File | undefined): Promise<Organization> {
    if (!file?.buffer?.length) throw new BadRequestException(msg('organization.logoMissing'));
    if (file.buffer.length > MAX_LOGO_BYTES) throw new BadRequestException(msg('organization.logoTooBig'));
    const contentType = imageType(file.buffer);
    if (!contentType) throw new BadRequestException(msg('organization.logoNotImage'));

    await this.assertExists(organizationId);
    await this.ds.getRepository(Organization).update(organizationId, {
      logo: file.buffer,
      logoContentType: contentType,
      logoUpdatedAt: new Date(),
    });
    return this.ds.getRepository(Organization).findOneOrFail({ where: { id: organizationId } });
  }

  async remove(organizationId: string): Promise<Organization> {
    await this.assertExists(organizationId);
    await this.ds.getRepository(Organization).update(organizationId, {
      logo: null,
      logoContentType: null,
      logoUpdatedAt: null,
    });
    return this.ds.getRepository(Organization).findOneOrFail({ where: { id: organizationId } });
  }

  /** The image, or not found when the organization has none (the browser then shows EduWay's). */
  async read(organizationId: string): Promise<{ buffer: Buffer; contentType: string }> {
    const row = await this.ds
      .getRepository(Organization)
      .createQueryBuilder('o')
      .select(['o.id', 'o.logo', 'o.logoContentType'])
      .where('o.id = :id', { id: organizationId })
      .getOne();
    if (!row?.logo || !row.logoContentType) throw new NotFoundException(msg('notFound.organization'));
    return { buffer: row.logo, contentType: row.logoContentType };
  }

  private async assertExists(organizationId: string): Promise<void> {
    const found = await this.ds.getRepository(Organization).exists({ where: { id: organizationId } });
    if (!found) throw new NotFoundException(msg('notFound.organization'));
  }
}
