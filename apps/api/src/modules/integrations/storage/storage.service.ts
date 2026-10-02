import { randomUUID } from 'node:crypto';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { ENV } from '../../../config/config.module';
import { hasR2, type Env } from '../../../config/env';
import { msg } from '../../../common/i18n';

export interface StoredFile {
  key: string;
  url: string;
  size: number;
  contentType: string;
}

/** Only formats we are willing to serve back to a browser. */
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_DOCUMENT_TYPES = new Set([
  'application/pdf',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

/**
 * Cloudflare R2, via the S3 API.
 *
 * Uploads are streamed from the API rather than presigned to the browser,
 * because the API is the only place that knows which organization a file
 * belongs to — keys are prefixed with the tenant id so one org's uploads can
 * never be enumerated from another's.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private client: S3Client | null = null;

  constructor(@Inject(ENV) private readonly env: Env) {}

  get configured(): boolean {
    return hasR2(this.env);
  }

  private get s3(): S3Client {
    if (!this.configured) {
      throw new BadRequestException(msg('storage.notConfigured'));
    }
    this.client ??= new S3Client({
      region: 'auto',
      endpoint: this.env.R2_ENDPOINT!,
      credentials: {
        accessKeyId: this.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: this.env.R2_SECRET_ACCESS_KEY!,
      },
    });
    return this.client;
  }

  /**
   * Validate a candidate upload.
   *
   * The declared content type is checked against an allow-list rather than a
   * deny-list, and the extension is derived from the type we accepted rather
   * than from the client's filename — a filename is attacker-controlled and is
   * not evidence of anything.
   */
  private validate(
    contentType: string,
    size: number,
    kind: 'image' | 'document',
  ): string {
    const allowed = kind === 'image' ? ALLOWED_IMAGE_TYPES : ALLOWED_DOCUMENT_TYPES;
    const limit = kind === 'image' ? MAX_IMAGE_BYTES : MAX_DOCUMENT_BYTES;

    if (!allowed.has(contentType)) {
      throw new BadRequestException(
        msg('storage.badType', { type: contentType, allowed: [...allowed].join(', ') }),
      );
    }
    if (size > limit) {
      throw new BadRequestException(
        msg('storage.tooLarge', {
          size: (size / 1024 / 1024).toFixed(1),
          limit: String(limit / 1024 / 1024),
        }),
      );
    }

    const extensions: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'application/pdf': 'pdf',
      'text/csv': 'csv',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    };
    return extensions[contentType] ?? 'bin';
  }

  async upload(params: {
    body: Buffer;
    contentType: string;
    kind: 'image' | 'document';
    /** Tenant prefix. Keys are namespaced so orgs cannot enumerate each other. */
    organizationId: string;
    folder: string;
  }): Promise<StoredFile> {
    const extension = this.validate(params.contentType, params.body.length, params.kind);
    // A random name, never the client's filename: no path traversal, no
    // collisions, and nothing leaked through the key itself.
    const key = `${params.organizationId}/${params.folder}/${randomUUID()}.${extension}`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.env.R2_BUCKET!,
        Key: key,
        Body: params.body,
        ContentType: params.contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );

    return {
      key,
      url: this.publicUrl(key),
      size: params.body.length,
      contentType: params.contentType,
    };
  }

  async delete(key: string, organizationId: string): Promise<void> {
    // Refuse to touch anything outside the caller's own prefix, so a crafted
    // key cannot delete another organization's file.
    if (!key.startsWith(`${organizationId}/`)) {
      throw new BadRequestException(msg('storage.foreignFile'));
    }
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.env.R2_BUCKET!, Key: key }));
  }

  publicUrl(key: string): string {
    const base = (this.env.R2_PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
    return base ? `${base}/${key}` : key;
  }
}
