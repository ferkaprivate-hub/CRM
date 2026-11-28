import {
  BadRequestException, Controller, Delete, Post, Query, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedPrincipal } from '../../auth/jwt.types';
import { StorageService } from './storage.service';
import { msg } from '../../../common/i18n';
import { AnyActor, AnyUser } from '../../../common/decorators/access.decorator';

@AnyUser()
@AnyActor()
@Controller('files')
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() me: AuthenticatedPrincipal,
    @Query('kind') kind: 'image' | 'document' = 'image',
    @Query('folder') folder = 'uploads',
  ) {
    if (!file) throw new BadRequestException(msg('storage.noFile'));
    if (!me.organizationId) {
      throw new BadRequestException(msg('storage.orgOnly'));
    }
    // Only a fixed set of folder names, so the key cannot be steered.
    const safeFolder = /^[a-z0-9-]{1,32}$/.test(folder) ? folder : 'uploads';

    return this.storage.upload({
      body: file.buffer,
      contentType: file.mimetype,
      kind: kind === 'document' ? 'document' : 'image',
      organizationId: me.organizationId,
      folder: safeFolder,
    });
  }

  @Delete()
  async remove(@Query('key') key: string, @CurrentUser() me: AuthenticatedPrincipal) {
    if (!key) throw new BadRequestException(msg('storage.keyRequired'));
    if (!me.organizationId) throw new BadRequestException(msg('storage.orgOnly'));
    await this.storage.delete(key, me.organizationId);
    return { deleted: true };
  }
}
