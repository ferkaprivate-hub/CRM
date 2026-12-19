import type { DownloadLinkDto } from '@edu/contracts';
import { http, saveFile } from '@/api/http';
import { telegramApp } from '@/lib/telegram';

/**
 * Save a file from the API (`path` without `/api`) on this device.
 *
 * In a browser the page fetches it with the session and hands it to the save
 * dialog, as always. A Telegram Mini App's webview has no save dialog, so the
 * page asks the API for a short-lived link to that one file (`POST
 * /download-links`; see the API's `DownloadLinkService`) and lets Telegram
 * save it (`downloadFile`, Telegram 8.0 and later), or else the phone's
 * browser open it. Neither of those has the webview's cookies, which is why
 * the link carries its own permission.
 */
export async function downloadFile(path: string, fileName: string): Promise<void> {
  const telegram = telegramApp();
  if (!telegram) {
    saveFile(await http.download(path), fileName);
    return;
  }
  const link = await http.post<DownloadLinkDto>('/download-links', { path });
  const url = new URL(link.url, window.location.origin).href;
  if (telegram.downloadFile && telegram.isVersionAtLeast('8.0')) {
    telegram.downloadFile({ url, file_name: fileName });
  } else {
    telegram.openLink(url);
  }
}
