import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { IsNull } from 'typeorm';
import {
  CONTRACT_PLACEHOLDERS,
  type ContractOptionDto,
  type ContractPlaceholder,
  type ContractTemplateDto,
  type StudentContractDto,
} from '@edu/contracts';
import { msg } from '../../common/i18n';
import { TenantContext } from '../../common/tenant/tenant-context';
import { TenantRepositoryFactory, type TenantRepository } from '../../common/tenant/tenant.repository';
import {
  ContractTemplate,
  SchoolClass,
  Student,
  StudentClassHistory,
  StudentContract,
  Subject,
} from '../../database/entities';
import { ConverterService } from './converter.service';
import { fillTemplate, inspectTemplate } from './docx';

/**
 * Contract templates and the contracts made from them.
 *
 * Tenant-scoped throughout: templates and contracts are an organization's own
 * documents. The file columns are `select: false`, so they are asked for by
 * name only where a file is actually needed.
 */
@Injectable()
export class ContractsService {
  private readonly templates: TenantRepository<ContractTemplate>;
  private readonly contracts: TenantRepository<StudentContract>;
  private readonly students: TenantRepository<Student>;
  private readonly classes: TenantRepository<SchoolClass>;
  private readonly subjects: TenantRepository<Subject>;
  private readonly classHistory: TenantRepository<StudentClassHistory>;

  constructor(
    repos: TenantRepositoryFactory,
    private readonly tenant: TenantContext,
    private readonly converter: ConverterService,
  ) {
    this.templates = repos.forEntity(ContractTemplate);
    this.contracts = repos.forEntity(StudentContract);
    this.students = repos.forEntity(Student);
    this.classes = repos.forEntity(SchoolClass);
    this.subjects = repos.forEntity(Subject);
    this.classHistory = repos.forEntity(StudentClassHistory);
  }

  private get isSchool(): boolean {
    return this.tenant.orgType === 'private_school';
  }

  /** "2-A · 2026–2027": the class and the year it belongs to, since 2-A recurs every year. */
  private classLabel(c: SchoolClass | null | undefined): string | null {
    if (!c) return null;
    const name = `${c.gradeLevel}-${c.section}`;
    return c.academicYear?.name ? `${name} · ${c.academicYear.name}` : name;
  }

  /** Relations a template needs to describe itself. */
  private readonly templateRelations = {
    uploadedBy: true,
    schoolClass: { academicYear: true },
    subject: true,
  } as const;

  /**
   * What a ready-made contract is for, checked against the kind of
   * organization: a school names a class and one of its subjects, a course
   * centre a subject from its own list. The class and subject must exist in
   * this organization — the tenant repository is the lookup.
   */
  private async target(input: { classId?: string | null; subjectId?: string | null; subjectName?: string | null }) {
    if (this.isSchool) {
      if (!input.classId || !input.subjectId) throw new BadRequestException(msg('contract.classSubjectRequired'));
      if (!(await this.classes.findOneById(input.classId))) throw new NotFoundException(msg('notFound.schoolClass'));
      if (!(await this.subjects.findOneById(input.subjectId))) throw new NotFoundException(msg('notFound.subject'));
      return { classId: input.classId, subjectId: input.subjectId, subjectName: null };
    }
    const subjectName = input.subjectName?.trim();
    if (!subjectName) throw new BadRequestException(msg('contract.subjectRequired'));
    return { classId: null, subjectId: null, subjectName };
  }

  private toTemplateDto(t: ContractTemplate): ContractTemplateDto {
    return {
      id: t.id,
      name: t.name,
      classId: t.classId,
      academicYearId: t.schoolClass?.academicYearId ?? null,
      className: this.classLabel(t.schoolClass),
      subjectId: t.subjectId,
      subjectName: t.subject?.name ?? t.subjectName,
      fileName: t.fileName,
      size: t.size,
      unknownPlaceholders: (t.placeholders ?? []).filter((p) => !(CONTRACT_PLACEHOLDERS as readonly string[]).includes(p)),
      uploadedByName: t.uploadedBy?.fullName ?? null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    };
  }

  private toContractDto(c: StudentContract): StudentContractDto {
    return {
      id: c.id,
      studentId: c.studentId,
      templateId: c.templateId,
      templateName: c.templateName,
      className: c.className,
      subjectName: c.subjectName,
      values: c.fieldValues ?? {},
      hasPdf: c.pdfReady,
      createdByName: c.createdBy?.fullName ?? null,
      createdAt: c.createdAt.toISOString(),
    };
  }

  // ── Templates ───────────────────────────────────────────────────────────

  async listTemplates(): Promise<ContractTemplateDto[]> {
    const rows = await this.templates.find({ relations: this.templateRelations, order: { name: 'ASC' } });
    return rows.map((t) => this.toTemplateDto(t));
  }

  /**
   * The ready-made contracts as offered on one student: those for the
   * student's class (a school) or one of their subjects (a course centre)
   * first, then every other one, each half by title. Nothing is hidden — a
   * student between classes, or a contract filed under the wrong subject, is
   * still one click away.
   */
  async optionsForStudent(studentId: string): Promise<ContractOptionDto[]> {
    const student = await this.students.findOneById(studentId);
    if (!student) throw new NotFoundException(msg('notFound.student'));
    const all = await this.listTemplates();

    let matches: (t: ContractTemplateDto) => boolean;
    if (this.isSchool) {
      const open = await this.classHistory.find({ where: { studentId, endDate: IsNull() } });
      const classIds = new Set(open.map((h) => h.classId));
      matches = (t) => Boolean(t.classId && classIds.has(t.classId));
    } else {
      const mine = new Set((student.subjects ?? []).map((x) => x.trim().toLowerCase()));
      matches = (t) => Boolean(t.subjectName && mine.has(t.subjectName.trim().toLowerCase()));
    }

    return all
      .map((t) => ({ ...t, matches: matches(t) }))
      .sort((a, b) => Number(b.matches) - Number(a.matches) || a.name.localeCompare(b.name));
  }

  private async template(id: string): Promise<ContractTemplate> {
    const t = await this.templates.findOne({ where: { id }, relations: this.templateRelations });
    if (!t) throw new NotFoundException(msg('notFound.contractTemplate'));
    return t;
  }

  async uploadTemplate(
    file: { buffer: Buffer; originalname: string },
    input: { name?: string; classId?: string; subjectId?: string; subjectName?: string },
  ): Promise<ContractTemplateDto> {
    const target = await this.target(input);
    const fileName = decodeName(file.originalname);
    const placeholders = inspectTemplate(file.buffer, fileName);
    const saved = await this.templates.save(
      this.templates.create({
        ...target,
        name: input.name?.trim() || fileName.replace(/\.docx$/i, ''),
        fileName,
        size: file.buffer.length,
        content: file.buffer,
        placeholders,
        uploadedById: this.tenant.actor?.id ?? null,
      }),
    );
    return this.toTemplateDto(await this.template(saved.id));
  }

  /** Title, class and subject. The file is replaced separately. */
  async updateTemplate(
    id: string,
    input: { name?: string; classId?: string; subjectId?: string; subjectName?: string },
  ): Promise<ContractTemplateDto> {
    const current = await this.template(id);
    const touchesTarget = input.classId !== undefined || input.subjectId !== undefined || input.subjectName !== undefined;
    const patch: Partial<ContractTemplate> = {};
    if (input.name !== undefined) patch.name = input.name.trim();
    if (touchesTarget) {
      Object.assign(
        patch,
        await this.target({
          classId: input.classId ?? current.classId,
          subjectId: input.subjectId ?? current.subjectId,
          subjectName: input.subjectName ?? current.subjectName,
        }),
      );
    }
    if (Object.keys(patch).length > 0) await this.templates.update(id, patch);
    return this.toTemplateDto(await this.template(id));
  }

  /** A new file for an existing template. Contracts already made keep their own copy. */
  async replaceTemplateFile(id: string, file: { buffer: Buffer; originalname: string }): Promise<ContractTemplateDto> {
    await this.template(id);
    const fileName = decodeName(file.originalname);
    const placeholders = inspectTemplate(file.buffer, fileName);
    await this.templates.update(id, {
      fileName,
      size: file.buffer.length,
      content: file.buffer,
      placeholders,
      uploadedById: this.tenant.actor?.id ?? null,
    } as Partial<ContractTemplate>);
    return this.toTemplateDto(await this.template(id));
  }

  async removeTemplate(id: string): Promise<void> {
    await this.template(id);
    // Contracts made from it keep their file and its name; their link goes null.
    await this.templates.delete(id);
  }

  async templateFile(id: string): Promise<{ buffer: Buffer; fileName: string }> {
    const t = await this.templates
      .createQueryBuilder('t')
      .addSelect('t.content')
      .andWhere('t.id = :id', { id })
      .getOne();
    if (!t) throw new NotFoundException(msg('notFound.contractTemplate'));
    return { buffer: t.content, fileName: t.fileName };
  }

  // ── Student contracts ──────────────────────────────────────────────────

  async listForStudent(studentId: string): Promise<StudentContractDto[]> {
    const rows = await this.contracts.find({
      where: { studentId },
      relations: { createdBy: true },
      order: { createdAt: 'DESC' },
    });
    return rows.map((c) => this.toContractDto(c));
  }

  /** What each placeholder becomes for this student. */
  private valuesFor(student: Student): Record<ContractPlaceholder, string> {
    return {
      studentfullname: `${student.firstName} ${student.lastName}`.trim(),
      parentfullname: (student.guardianName ?? '').trim(),
    };
  }

  /**
   * Make a contract: fill the template, try the PDF, keep both. The PDF is
   * attempted here so the first download is instant; if the converter is down
   * the contract is still made, and the PDF follows on first request.
   */
  async createForStudent(studentId: string, templateId: string): Promise<StudentContractDto & { studentName: string }> {
    const student = await this.students.findOneById(studentId);
    if (!student) throw new NotFoundException(msg('notFound.student'));
    const template = await this.template(templateId);
    const { buffer } = await this.templateFile(templateId);

    const values = this.valuesFor(student);
    const docx = fillTemplate(buffer, values);
    const pdf = await this.converter.toPdf(docx);

    const described = this.toTemplateDto(template);
    const saved = await this.contracts.save(
      this.contracts.create({
        studentId,
        templateId,
        templateName: template.name,
        className: described.className,
        subjectName: described.subjectName,
        fieldValues: values,
        docx,
        pdf,
        createdById: this.tenant.actor?.id ?? null,
      }),
    );
    const row = await this.contracts.findOne({ where: { id: saved.id }, relations: { createdBy: true } });
    return { ...this.toContractDto(row!), studentName: values.studentfullname };
  }

  async contractFile(id: string, format: 'pdf' | 'docx'): Promise<{ buffer: Buffer; fileName: string; contentType: string }> {
    const c = await this.contracts
      .createQueryBuilder('c')
      .addSelect(format === 'pdf' ? 'c.pdf' : 'c.docx')
      .andWhere('c.id = :id', { id })
      .getOne();
    if (!c) throw new NotFoundException(msg('notFound.contract'));
    const base = `${c.templateName} - ${c.fieldValues?.studentfullname ?? ''}`.replace(/[\\/:*?"<>|]+/g, ' ').trim();

    if (format === 'docx') {
      return {
        buffer: c.docx,
        fileName: `${base}.docx`,
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
    }

    let pdf = c.pdf;
    if (!pdf) {
      // Made while the converter was away: convert now, and keep it.
      const withDocx = await this.contracts
        .createQueryBuilder('c')
        .addSelect('c.docx')
        .andWhere('c.id = :id', { id })
        .getOne();
      pdf = withDocx ? await this.converter.toPdf(withDocx.docx) : null;
      if (!pdf) throw new ServiceUnavailableException(msg('contract.pdfUnavailable'));
      await this.contracts.update(id, { pdf } as Partial<StudentContract>);
    }
    return { buffer: pdf, fileName: `${base}.pdf`, contentType: 'application/pdf' };
  }

  async removeContract(id: string): Promise<{ studentId: string; templateName: string; studentName: string }> {
    const c = await this.contracts.findOneById(id);
    if (!c) throw new NotFoundException(msg('notFound.contract'));
    await this.contracts.delete(id);
    return { studentId: c.studentId, templateName: c.templateName, studentName: c.fieldValues?.studentfullname ?? '' };
  }
}

/** Browsers send multipart file names as latin1; Uzbek and Russian names need decoding. */
function decodeName(raw: string): string {
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    return decoded.includes('�') ? raw : decoded;
  } catch {
    return raw;
  }
}
