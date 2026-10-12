import {
  BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post,
  Query, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { isLanguage, type StudentContractDto } from '@edu/contracts';
import { AuditLog } from '../../common/audit/audit.decorator';
import { Permission } from '../../common/decorators/access.decorator';
import { msg } from '../../common/i18n';
import { ContractsService } from './contracts.service';
import { sampleTemplate } from './docx';

class UploadTemplateDto {
  @IsOptional() @IsString() @MaxLength(200)
  name?: string;
}

class RenameTemplateDto {
  @IsString() @MinLength(1) @MaxLength(200)
  name: string;
}

class CreateContractDto {
  @IsUUID()
  templateId: string;
}

class DownloadQueryDto {
  @IsOptional() @IsIn(['pdf', 'docx'])
  format?: 'pdf' | 'docx';
}

/** Word only, and small: the upload is held in memory while it is checked. */
const upload = FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } });

/** `attachment` with the name in UTF-8 too, so "Shartnoma - Aziza.pdf" keeps its letters. */
function sendFile(res: Response, file: { buffer: Buffer; fileName: string; contentType: string }): void {
  const ascii = file.fileName.replace(/[^\x20-\x7E]+/g, '_').replace(/"/g, '');
  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
  res.setHeader('Content-Length', String(file.buffer.length));
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(file.buffer);
}

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * Contract templates (the Contracts menu) and contracts on a student.
 *
 * Templates: reading them is also open to whoever makes contracts, because
 * the student's "add contract" dialog lists them. A finished contract can be
 * downloaded by anyone who can see the student.
 */
@Controller()
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  // ── Templates ───────────────────────────────────────────────────────────

  @Get('contract-templates')
  @Permission('contracts.view', 'students.contracts')
  list() {
    return this.contracts.listTemplates();
  }

  /** The sample Word file showing how placeholders are written. Before `:id`. */
  @Get('contract-templates/sample')
  @Permission('contracts.view')
  sample(@Headers('accept-language') acceptLanguage: string | undefined, @Res() res: Response) {
    const lang = (acceptLanguage ?? '').slice(0, 2).toLowerCase();
    const language = isLanguage(lang) ? lang : 'uz';
    const name = { uz: 'Shartnoma namunasi.docx', ru: 'Образец договора.docx', en: 'Contract template.docx' }[language];
    sendFile(res, { buffer: sampleTemplate(language), fileName: name, contentType: DOCX });
  }

  @Post('contract-templates')
  @Permission('contracts.create')
  @UseInterceptors(upload)
  create(@UploadedFile() file: Express.Multer.File | undefined, @Body() dto: UploadTemplateDto) {
    if (!file) throw new BadRequestException(msg('contract.noFile'));
    return this.contracts.uploadTemplate(file, dto.name);
  }

  @Patch('contract-templates/:id')
  @Permission('contracts.update')
  rename(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RenameTemplateDto) {
    return this.contracts.renameTemplate(id, dto.name);
  }

  @Post('contract-templates/:id/file')
  @Permission('contracts.update')
  @UseInterceptors(upload)
  replace(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException(msg('contract.noFile'));
    return this.contracts.replaceTemplateFile(id, file);
  }

  @Delete('contract-templates/:id')
  @Permission('contracts.delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.contracts.removeTemplate(id);
  }

  @Get('contract-templates/:id/file')
  @Permission('contracts.view')
  async file(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const f = await this.contracts.templateFile(id);
    sendFile(res, { ...f, contentType: DOCX });
  }

  // ── A student's contracts ──────────────────────────────────────────────

  @Get('students/:id/contracts')
  @Permission('students.view')
  forStudent(@Param('id', ParseUUIDPipe) id: string) {
    return this.contracts.listForStudent(id);
  }

  @Post('students/:id/contracts')
  @Permission('students.contracts')
  @AuditLog({
    entityType: 'student',
    action: 'create_contract',
    describe: (r: StudentContractDto & { studentName: string }) => ({
      entityId: r.studentId,
      entityName: r.studentName,
      description: `Made the contract "${r.templateName}"`,
      metadata: { template: r.templateName },
    }),
  })
  make(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateContractDto) {
    return this.contracts.createForStudent(id, dto.templateId);
  }

  @Get('student-contracts/:id/download')
  @Permission('students.view')
  async download(@Param('id', ParseUUIDPipe) id: string, @Query() query: DownloadQueryDto, @Res() res: Response) {
    sendFile(res, await this.contracts.contractFile(id, query.format ?? 'pdf'));
  }

  @Delete('student-contracts/:id')
  @Permission('students.contracts')
  @AuditLog({
    entityType: 'student',
    action: 'delete_contract',
    describe: (r: { studentId: string; templateName: string; studentName: string }) => ({
      entityId: r.studentId,
      entityName: r.studentName,
      description: `Deleted the contract "${r.templateName}"`,
      metadata: { template: r.templateName },
    }),
  })
  async removeContract(@Param('id', ParseUUIDPipe) id: string) {
    return this.contracts.removeContract(id);
  }
}
