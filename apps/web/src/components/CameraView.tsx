import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCw, Square, VideoOff } from 'lucide-react';
import { camerasApi } from '@/api/resources';
import { Button } from '@/components/ui';
import { useI18n } from '@/i18n';

interface CameraViewProps {
  roomId: string;
  roomName: string;
  /** Start playing as soon as it mounts. */
  autoPlay?: boolean;
}

/**
 * One room's live picture.
 *
 * A plain `<video>` pointed at our own API, which streams fragmented MP4 from
 * the gateway. No player library: the browser already decodes fMP4, and the
 * URL is same-origin, so the session cookie authorizes it exactly like every
 * other request — there is no token to smuggle into a query string, and
 * nothing playable by anyone who is not signed in.
 *
 * The element is mounted once and its `src` is driven from an effect rather
 * than from JSX. Letting React own the attribute and tearing it down in a
 * cleanup meant the two fought: the cleanup from the previous render cleared
 * the `src` React had just set, and the element reported a broken camera that
 * was streaming perfectly. Here one effect owns the whole lifetime of a
 * stream — set it, and on the way out stop it.
 *
 * Stopping matters as much as starting: the connection lives as long as the
 * element holds the URL, and each viewer is a camera the gateway keeps
 * dialled, so leaving must actually tear it down.
 */
export function CameraView({ roomId, roomName, autoPlay = false }: CameraViewProps) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(autoPlay);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  // Bumped to force a fresh request: re-assigning the same URL is not enough
  // to make the browser reconnect after an error.
  const [attempt, setAttempt] = useState(0);

  // A new room is a new stream; never carry the previous one's state over.
  useEffect(() => {
    setPlaying(autoPlay);
    setReady(false);
    setFailed(false);
  }, [roomId, autoPlay]);

  useEffect(() => {
    const element = video.current;
    if (!element || !playing) return;

    element.src = camerasApi.streamUrl(roomId);
    element.load();

    return () => {
      // `removeAttribute` rather than `src = ''`: an empty string resolves to
      // the page's own URL, which the element then reports as a broken video.
      element.removeAttribute('src');
      element.load();
    };
  }, [roomId, playing, attempt]);

  const start = useCallback(() => {
    setFailed(false);
    setReady(false);
    setAttempt((n) => n + 1);
    setPlaying(true);
  }, []);

  const stop = useCallback(() => {
    setPlaying(false);
    setReady(false);
  }, []);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-neutral-900 shadow-sm">
      <div className="relative aspect-video w-full">
        <video
          ref={video}
          className="h-full w-full bg-black object-contain"
          autoPlay
          muted
          playsInline
          onLoadedData={() => setReady(true)}
          onError={() => {
            // The teardown above also fires `error`; only a stream we still
            // believe we are watching counts as a failure.
            if (!video.current?.getAttribute('src')) return;
            setFailed(true);
            setReady(false);
          }}
        />

        {/* Overlays sit above the video, so a stalled stream still explains itself. */}
        {(!playing || failed || !ready) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-900 text-neutral-300">
            {failed ? (
              <>
                <VideoOff size={28} className="text-neutral-500" />
                <p className="px-6 text-center text-sm">{t.cameras.failed}</p>
                <Button variant="secondary" size="sm" onClick={start}>
                  <RotateCw size={15} /> {t.cameras.retry}
                </Button>
              </>
            ) : playing ? (
              <p className="animate-pulse text-sm">{t.cameras.connecting}</p>
            ) : (
              <Button variant="secondary" size="sm" onClick={start}>
                <Play size={15} /> {t.cameras.watch}
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 bg-neutral-800 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {playing && ready && !failed && (
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-rose-500" aria-hidden />
          )}
          <span className="truncate text-sm font-medium text-white">{roomName}</span>
        </div>
        {playing && !failed && (
          <button
            onClick={stop}
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-neutral-300 transition hover:bg-neutral-700 hover:text-white"
          >
            <Square size={13} /> {t.cameras.stop}
          </button>
        )}
      </div>
    </div>
  );
}
