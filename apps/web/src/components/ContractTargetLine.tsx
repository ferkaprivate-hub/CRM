import type { ContractTemplateDto } from '@edu/contracts';
import { useI18n } from '@/i18n';

/** "2-A · 2026–2027 · Mathematics", or a warning when nothing is set. */
export function TargetLine({ tpl }: { tpl: Pick<ContractTemplateDto, 'className' | 'subjectName'> }) {
  const { t } = useI18n();
  const parts = [tpl.className, tpl.subjectName].filter(Boolean);
  if (parts.length === 0) return <p className="mt-0.5 text-xs text-amber-700">{t.contracts.noTarget}</p>;
  return <p className="mt-0.5 text-xs font-medium text-sky-700">{parts.join(' · ')}</p>;
}
