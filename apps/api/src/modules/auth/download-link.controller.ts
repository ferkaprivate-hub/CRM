import { Body, Controller, Post } from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';
import type { DownloadLinkDto } from '@edu/contracts';
import { AnyUser } from '../../common/decorators/access.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { DownloadLinkService } from './download-link.service';
import type { AuthenticatedPrincipal } from './jwt.types';

class CreateDownloadLinkBody {
  /** The API path of the file, without `/api`. */
  @IsString() @MaxLength(1000) path: string;
}

/**
 * A short-lived link to one file, for the Telegram Mini App (see
 * `DownloadLinkService`). Open to every account: the link opens only a file
 * route (`@DownloadLink()`), and that route still asks the account's own
 * permissions, so it reaches nothing the account could not download itself.
 */
@Controller('download-links')
export class DownloadLinkController {
  constructor(private readonly links: DownloadLinkService) {}

  @AnyUser()
  @Post()
  create(@CurrentUser() principal: AuthenticatedPrincipal, @Body() body: CreateDownloadLinkBody): DownloadLinkDto {
    return this.links.create(principal, body.path);
  }
}
