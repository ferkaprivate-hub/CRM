import type { Timestamp } from './common';

/**
 * Contract templates and the contracts made from them.
 *
 * A template is a Word file the organization writes itself, with placeholders
 * in curly braces where the student's details go. Making a contract fills them
 * in and keeps the result, so a contract already handed over never changes
 * when the template is edited later.
 */

/** Every placeholder a template may use, written inside braces: `{studentfullname}`. */
export const CONTRACT_PLACEHOLDERS = ['studentfullname', 'parentfullname'] as const;
export type ContractPlaceholder = (typeof CONTRACT_PLACEHOLDERS)[number];

/**
 * A ready-made contract: a title, the Word file, and what it is for — a
 * specific class and subject in a school, a subject in a course centre.
 */
export interface ContractTemplateDto {
  id: string;
  /** The title, e.g. "2-A Mathematics contract". */
  name: string;
  classId: string | null;
  /** The academic year the class belongs to, so an editor can open on it. */
  academicYearId: string | null;
  /** "2-A · 2026–2027"; null for a course centre or a class since deleted. */
  className: string | null;
  subjectId: string | null;
  /** The school subject's name, or a course centre's subject. */
  subjectName: string | null;
  fileName: string;
  size: number;
  /** Placeholders found in the file that this system does not fill. */
  unknownPlaceholders: string[];
  uploadedByName: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** A ready-made contract as offered on one student, best matches first. */
export interface ContractOptionDto extends ContractTemplateDto {
  /** For this student's class (school) or one of their subjects (course centre). */
  matches: boolean;
}

export interface StudentContractDto {
  id: string;
  studentId: string;
  templateId: string | null;
  templateName: string;
  className: string | null;
  subjectName: string | null;
  /** What was written into the placeholders when the contract was made. */
  values: Record<string, string>;
  hasPdf: boolean;
  createdByName: string | null;
  createdAt: Timestamp;
}
