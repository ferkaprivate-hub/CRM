import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { formatPhone } from '@edu/core';
import { Button, Modal } from '@/components/ui';
import { useI18n } from '@/i18n';
import { showCopy } from '@/lib/feedback';

export interface Credentials {
  name: string;
  phone: string;
  password: string;
}

/**
 * The sign-in details for somebody you just created, or whose password you
 * just changed: website, login and password, each with its own copy button,
 * plus one button that copies a ready-to-send message.
 *
 * The password exists only in this modal. It is never stored in readable form
 * and cannot be looked up again — losing it means making a new one, which is
 * what the Change password buttons are for.
 *
 * The link is the sign-in page of the site you are on, so test hands out test
 * links and production production ones, with nothing to configure.
 */
export function CredentialsModal({ credentials, note, onClose }: {
  credentials: Credentials | null;
  /** A line under the details — e.g. whether the SMS carrying them went out. */
  note?: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<string | null>(null);

  // A new set of details starts with nothing marked as copied.
  useEffect(() => setCopied(null), [credentials]);

  if (!credentials) return null;

  const link = `${window.location.origin}/login`;
  const login = formatPhone(credentials.phone);
  const rows = [
    { key: 'link', label: t.credentials.link, value: link },
    { key: 'login', label: t.credentials.login, value: login },
    { key: 'password', label: t.credentials.password, value: credentials.password, mono: true },
  ];

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
    } catch {
      // Clipboard access can be refused (an insecure origin, a strict browser);
      // the prompt still lets the text be selected and copied by hand.
      showCopy({ title: t.credentials.copy, text: text });
    }
  };

  return (
    <Modal open onClose={onClose} title={t.credentials.title} size="sm">
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{t.credentials.intro(credentials.name)}</p>

        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {rows.map((row) => (
            <div key={row.key} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-400">{row.label}</p>
                <p className={`truncate text-sm text-slate-900 ${row.mono ? 'select-all font-mono text-base tracking-wide' : 'font-medium'}`}>
                  {row.value}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copy(row.key, row.value)}
                className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-sky-700 transition hover:bg-sky-50"
                aria-label={`${t.credentials.copy}: ${row.label}`}
              >
                {copied === row.key ? <Check size={14} /> : <Copy size={14} />}
                {copied === row.key ? t.credentials.copied : t.credentials.copy}
              </button>
            </div>
          ))}
        </div>

        {note && <p className="text-sm text-slate-600">{note}</p>}
        <p className="text-xs text-slate-400">{t.credentials.onceOnly}</p>

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => copy('all', t.credentials.message(link, login, credentials.password))}>
            {copied === 'all' ? <Check size={15} /> : <Copy size={15} />} {copied === 'all' ? t.credentials.copied : t.credentials.copyAll}
          </Button>
          <Button onClick={onClose}>{t.credentials.done}</Button>
        </div>
      </div>
    </Modal>
  );
}
