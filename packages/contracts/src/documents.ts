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

export interface ContractTemplateDto {
  id: string;
  name: string;
  fileName: string;
  size: number;
  /** Placeholders found in the file that this system does not fill. */
  unknownPlaceholders: string[];
  uploadedByName: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StudentContractDto {
  id: string;
  studentId: string;
  templateId: string | null;
  templateName: string;
  /** What was written into the placeholders when the contract was made. */
  values: Record<string, string>;
  hasPdf: boolean;
  createdByName: string | null;
  createdAt: Timestamp;
}
