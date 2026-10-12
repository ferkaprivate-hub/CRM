import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';

/**
 * Word → PDF, through Gotenberg (LibreOffice in a container).
 *
 * The `converter` container sits on the internal network with no published
 * port, like the camera gateway: only the API talks to it. Converting keeps
 * the template's own layout — fonts, tables, a logo — which re-drawing the
 * contract in HTML would not.
 *
 * Never throws. A missing or busy converter means the contract is still made
 * and downloads as Word; the PDF is made later, on the first PDF download.
 */
@Injectable()
export class ConverterService {
  private readonly log = new Logger(ConverterService.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  get configured(): boolean {
    return Boolean(this.env.DOCUMENT_CONVERTER_URL);
  }

  async toPdf(docx: Buffer): Promise<Buffer | null> {
    if (!this.configured) return null;
    try {
      const form = new FormData();
      form.append('files', new Blob([docx]), 'contract.docx');
      const res = await fetch(`${this.env.DOCUMENT_CONVERTER_URL}/forms/libreoffice/convert`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) {
        this.log.warn(`PDF conversion refused: ${res.status} ${(await res.text()).slice(0, 200)}`);
        return null;
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (error) {
      this.log.warn(`PDF conversion failed: ${(error as Error).message}`);
      return null;
    }
  }
}
