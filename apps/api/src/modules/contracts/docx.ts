import { BadRequestException } from '@nestjs/common';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import type { Language } from '@edu/contracts';
import { msg } from '../../common/i18n';

/**
 * Word templates: checking an upload, listing its placeholders, filling them.
 *
 * Placeholders are written in single braces, `{studentfullname}`. docxtemplater
 * reads them even when Word has split one across several runs of formatting —
 * which it does all the time, invisibly, after a spell-check or a font change —
 * so a placeholder that looks whole in Word is whole to us too.
 */

const MAX_TEMPLATE_BYTES = 5 * 1024 * 1024;
const PLACEHOLDER = /\{([^{}\s]+)\}/g;

function open(buffer: Buffer, values?: Record<string, string>): Docxtemplater {
  let zip: PizZip;
  try {
    zip = new PizZip(buffer);
  } catch {
    throw new BadRequestException(msg('contract.notDocx'));
  }
  if (!zip.file('word/document.xml')) throw new BadRequestException(msg('contract.notDocx'));
  try {
    return new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      // The error is reported to the person in a sentence; the raw dump would
      // only fill the server log with their document's text.
      errorLogging: false,
      // A placeholder this system does not know stays visible as written, so
      // the person reading the contract sees what was not filled in rather
      // than a silent gap.
      nullGetter: (part: { value?: string }) => (values && part.value ? `{${part.value}}` : ''),
    });
  } catch (error) {
    throw new BadRequestException(msg('contract.badTemplate', { detail: explain(error) }));
  }
}

/** docxtemplater's own explanation of a malformed template, e.g. an unclosed brace. */
function explain(error: unknown): string {
  const e = error as { properties?: { errors?: { properties?: { explanation?: string } }[]; explanation?: string } };
  const list = e.properties?.errors?.map((x) => x.properties?.explanation).filter(Boolean) ?? [];
  if (list.length > 0) return list.slice(0, 3).join('; ');
  return e.properties?.explanation ?? (error instanceof Error ? error.message : 'unknown problem');
}

/**
 * Check an uploaded template and return the placeholders it uses.
 * Refuses anything that is not a readable .docx, with Word's own words for why.
 */
export function inspectTemplate(buffer: Buffer, fileName: string): string[] {
  if (buffer.length > MAX_TEMPLATE_BYTES) throw new BadRequestException(msg('contract.tooBig'));
  // A .docx is a zip, which starts "PK". An old .doc, a PDF or a renamed image does not.
  if (!/\.docx$/i.test(fileName) || buffer.subarray(0, 2).toString('latin1') !== 'PK') {
    throw new BadRequestException(msg('contract.notDocx'));
  }
  const text = open(buffer).getFullText();
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))];
}

/** Fill a template. Known placeholders take their value (empty if unknown on the student). */
export function fillTemplate(buffer: Buffer, values: Record<string, string>): Buffer {
  const doc = open(buffer, values);
  try {
    doc.render(values);
  } catch (error) {
    throw new BadRequestException(msg('contract.badTemplate', { detail: explain(error) }));
  }
  return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// ── The sample template ──────────────────────────────────────────────────

const SAMPLE: Record<Language, { title: string; lines: string[] }> = {
  uz: {
    title: 'O‘QUV XIZMATLARI KO‘RSATISH SHARTNOMASI',
    lines: [
      'O‘quvchi: {studentfullname}',
      'Ota-onasi (vasiy): {parentfullname}',
      '',
      'Bu namuna. Uni Word’da o‘zingizga moslab tahrirlang: matnni, shriftni, logotipni o‘zgartiring.',
      'Jingalak qavs ichidagi so‘zlar o‘quvchining ma’lumotlari bilan avtomatik to‘ldiriladi:',
      '{studentfullname} — o‘quvchining to‘liq ismi',
      '{parentfullname} — ota-onasi (vasiy)ning ismi',
      '',
      'Imzolar: ______________________        ______________________',
    ],
  },
  ru: {
    title: 'ДОГОВОР ОБ ОКАЗАНИИ ОБРАЗОВАТЕЛЬНЫХ УСЛУГ',
    lines: [
      'Ученик: {studentfullname}',
      'Родитель (опекун): {parentfullname}',
      '',
      'Это образец. Отредактируйте его в Word под себя: текст, шрифт, логотип.',
      'Слова в фигурных скобках автоматически заменяются данными ученика:',
      '{studentfullname} — полное имя ученика',
      '{parentfullname} — имя родителя (опекуна)',
      '',
      'Подписи: ______________________        ______________________',
    ],
  },
  en: {
    title: 'EDUCATIONAL SERVICES AGREEMENT',
    lines: [
      'Student: {studentfullname}',
      'Parent (guardian): {parentfullname}',
      '',
      'This is a sample. Edit it in Word to suit you: the wording, fonts, your logo.',
      'Words in curly braces are filled in automatically with the student’s details:',
      '{studentfullname} — the student’s full name',
      '{parentfullname} — the parent’s (guardian’s) name',
      '',
      'Signatures: ______________________        ______________________',
    ],
  },
};

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * A small, valid Word document showing how placeholders are written — the
 * "download template" button. Built here rather than shipped as a binary in
 * the repository, so its wording follows the reader's language and stays in
 * step with the placeholders the code actually fills.
 */
export function sampleTemplate(lang: Language): Buffer {
  const sample = SAMPLE[lang];
  const p = (text: string, opts: { bold?: boolean; center?: boolean; size?: number } = {}) =>
    `<w:p>${opts.center ? '<w:pPr><w:jc w:val="center"/></w:pPr>' : ''}<w:r>${
      opts.bold || opts.size ? `<w:rPr>${opts.bold ? '<w:b/>' : ''}${opts.size ? `<w:sz w:val="${opts.size}"/>` : ''}</w:rPr>` : ''
    }<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;

  const body = [p(sample.title, { bold: true, center: true, size: 28 }), p(''), ...sample.lines.map((l) => p(l))].join('');
  const zip = new PizZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '</Types>',
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>',
  );
  zip.file(
    'word/document.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>' +
      '</w:body></w:document>',
  );
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}
