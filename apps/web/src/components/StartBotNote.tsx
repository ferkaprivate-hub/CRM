import { type ReactNode } from 'react';
import { Send } from 'lucide-react';
import { useI18n } from '@/i18n';

/**
 * An account that is linked but has not started a bot it needs: the bot cannot
 * write to it until it opens the bot and presses Start, which is all it takes.
 */
export function StartBotNote({ username, onOpen, children }: { username: string; onOpen: () => void; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
      <span className="min-w-0">{children}</span>
      <a
        href={`https://t.me/${username}?start=connect`}
        target="_blank"
        rel="noreferrer"
        onClick={onOpen}
        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-700"
      >
        <Send size={15} /> {t.profile.bot.openBot}
      </a>
    </div>
  );
}
