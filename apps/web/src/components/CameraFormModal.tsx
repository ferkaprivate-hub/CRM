import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { CameraTestResult, RoomDto } from '@edu/contracts';
import { camerasApi, roomsApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useOffices, useRooms } from '@/queries/hooks';
import { Button, Input, Modal, Select } from '@/components/ui';
import { useI18n } from '@/i18n';

interface Props {
  open: boolean;
  /** Preselected when changing an existing camera; null when adding one. */
  room: RoomDto | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

/**
 * Point a camera at a room.
 *
 * Branch first, then the room inside it, because "101-xona" means nothing on
 * its own once a second branch exists — and a camera you cannot place is a
 * camera nobody trusts. The room must already exist: rooms are created in
 * Settings, where they belong, and this screen only says which of them has a
 * camera and where it is.
 */
export function CameraFormModal({ open, room, onClose, onSaved }: Props) {
  const { t } = useI18n();
  const { data: officeData } = useOffices({ pageSize: 100 });
  // Memoized because this feeds a `useEffect` that resets the form: `?? []`
  // hands back a new array on every render until the query settles, which
  // would re-run the effect and wipe what is being typed.
  const offices = useMemo(() => officeData?.items ?? [], [officeData]);
  const { data: roomData } = useRooms({ pageSize: 100 });
  const rooms = useMemo(() => roomData?.items ?? [], [roomData]);

  const [officeId, setOfficeId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [cameraUrl, setCameraUrl] = useState('');
  const [cameraNote, setCameraNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<CameraTestResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setOfficeId(room?.officeId ?? (offices.length === 1 ? offices[0].id : ''));
    setRoomId(room?.id ?? '');
    // Never prefilled: the API does not return the URL, and blank means
    // "keep the camera this room already has".
    setCameraUrl('');
    setCameraNote(room?.cameraNote ?? '');
    setError(null);
    setTestResult(null);
  }, [open, room, offices]);

  const inOffice = rooms.filter((r) => r.officeId === officeId);
  const selected = rooms.find((r) => r.id === roomId) ?? null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomId) return;
    setSaving(true);
    setError(null);
    try {
      await roomsApi.update(roomId, {
        cameraNote: cameraNote || null,
        // Left blank while the room already has one means "leave it alone".
        ...(cameraUrl.trim() || !selected?.hasCamera ? { cameraUrl: cameraUrl.trim() || null } : {}),
      });
      onClose();
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.cameras.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    if (!cameraUrl.trim() && !selected?.hasCamera) {
      setTestResult('notConfigured');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const result = await camerasApi.test({ roomId: roomId || undefined, cameraUrl: cameraUrl.trim() || undefined });
      setTestResult(result.result);
    } catch {
      setTestResult('unreachable');
    } finally {
      setTesting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={room ? t.cameras.editCamera : t.cameras.addRoom}>
      <form onSubmit={submit} className="space-y-4">
        <Select
          label={`${t.cameras.office} *`}
          required
          value={officeId}
          disabled={Boolean(room)}
          onChange={(e) => {
            setOfficeId(e.target.value);
            // The room belonged to the old branch; it cannot survive the change.
            setRoomId('');
          }}
        >
          <option value="">{t.cameras.chooseOffice}</option>
          {offices.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>

        <div>
          <Select
            label={`${t.cameras.room} *`}
            required
            value={roomId}
            disabled={Boolean(room) || !officeId}
            onChange={(e) => {
              setRoomId(e.target.value);
              setTestResult(null);
            }}
          >
            <option value="">{t.cameras.chooseRoom}</option>
            {inOffice.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.hasCamera ? ` — ${t.cameras.alreadyHasCamera}` : ''}
              </option>
            ))}
          </Select>
          {officeId && inOffice.length === 0 && (
            <p className="mt-1 text-xs text-amber-700">{t.cameras.noRoomsInOffice}</p>
          )}
        </div>

        <div>
          <Input
            label={t.cameras.cameraUrl}
            placeholder="rtsp://…"
            value={cameraUrl}
            onChange={(e) => {
              setCameraUrl(e.target.value);
              setTestResult(null);
            }}
          />
          <p className="mt-1 text-xs text-slate-500">
            {selected?.hasCamera ? t.cameras.cameraUrlKept : t.cameras.cameraUrlHint}
          </p>
          <div className="mt-2 flex items-center gap-3">
            <Button type="button" variant="secondary" size="sm" onClick={test} disabled={testing || !roomId}>
              {testing ? t.cameras.testing : t.cameras.test}
            </Button>
            {testResult && (
              <span className={`text-xs ${testResult === 'ok' ? 'text-emerald-600' : 'text-rose-600'}`}>
                {t.cameras.testResult[testResult]}
              </span>
            )}
          </div>
        </div>

        <div>
          <Input label={t.cameras.cameraNote} value={cameraNote} onChange={(e) => setCameraNote(e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">{t.cameras.cameraNoteHint}</p>
        </div>

        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" disabled={saving || !roomId}>
            {saving ? t.common.saving : t.common.saveChanges}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
