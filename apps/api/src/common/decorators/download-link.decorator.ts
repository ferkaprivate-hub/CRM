import { SetMetadata } from '@nestjs/common';

export const DOWNLOAD_LINK_KEY = 'downloadLink';

/**
 * A file route that also answers a download link (`?dl=`, see
 * `DownloadLinkService`) in place of the session cookie. Only GET routes that
 * send a file carry it; everywhere else a link is ignored, so a link made for
 * any other address is worth nothing.
 */
export const DownloadLink = () => SetMetadata(DOWNLOAD_LINK_KEY, true);
