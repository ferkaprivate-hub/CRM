import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { CameraTestResult, RoomDto } from '@edu/contracts';
import { camerasApi, roomsApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useOffices } from '@/queries/hooks';
import { Button, Input, Modal, Select } from '@/components/ui';
import { useI18n } from '@/i18n';

interface Props {
  open: boolean;
  /** The room being edited, or null when adding one. */
  room: RoomDto | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

interface Form {
  name: string;
  officeId: string;
  isActive: boolean;
  cameraUrl: string;
  cameraNote: string;
}

const EMPTY: Form = { name: '', officeId: '', isActive: true, cameraUrl: '', cameraNote: '' };

/**
 * Add or edit a room and its camera.
 *
 * Shared by the Cameras page and the Rooms tab in Settings rather than
 * written twice, because the camera field has a rule that is easy to get
 * subtly wrong in a copy: the API never returns the URL, so the box is always
 * blank, and leaving it blank on an edit means "keep the camera you have"
 * rather than "remove it".
 */
export function RoomFormModal({ open, room, onClose, onSaved }: Props) {
  const { t } = useI18n();
  const { data: officeData } = useOffices({ pageSize: 100 });
  // Memoized because this feeds a `useEffect` that resets the form: `?? []`
  // hands back a new array on every render until the query settles, which
  // would re-run the effect and wipe what is being typed.
  const offices = useMemo(() => officeData?.items ?? [], [officeData]);

  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<CameraTestResult | null>(null);

  // Field by field rather than spreading the row: a response carries `id`,
  // `hasCamera` and `createdAt`, which the API's whitelist rejects.
  useEffect(() => {
    if (!open) return;
    setForm(
      room
        ? {
            name: room.name,
            officeId: room.officeId,
            isActive: room.isActive,
            cameraUrl: '',
            cameraNote: room.cameraNote ?? '',
          }
        // One branch means there is nothing to choose; preselect it.
        : { ...EMPTY, officeId: offices.length === 1 ? offices[0].id : '' },
    );
    setError(null);
    setTestResult(null);
  }, [open, room, offices]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = {
      name: form.name,
      officeId: form.officeId,
      isActive: form.isActive,
      cameraNote: form.cameraNote || null,
      // Omitted entirely when left blank on an edit, so saving a note cannot
      // wipe a camera URL the form was never shown.
      ...(form.cameraUrl.trim() || !room ? { cameraUrl: form.cameraUrl.trim() || null } : {}),
    };
    try {
      if (room) await roomsApi.update(room.id, body);
      else await roomsApi.create(body);
      onClose();
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.cameras.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    if (!room && !form.cameraUrl.trim()) {
      setTestResult('notConfigured');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const result = await camerasApi.test({ roomId: room?.id, cameraUrl: form.cameraUrl.trim() || undefined });
      setTestResult(result.result);
    } catch {
      setTestResult('unreachable');
    } finally {
      setTesting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={room ? t.cameras.editRoom : t.cameras.addRoom}>
      <form onSubmit={submit} className="space-y-4">
        <Input
          label={`${t.cameras.roomName} *`}
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <div>
          <Select
            label={`${t.cameras.office} *`}
            required
            value={form.officeId}
            onChange={(e) => setForm({ ...form, officeId: e.target.value })}
          >
            <option value="">{t.cameras.chooseOffice}</option>
            {offices.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
          {/* A room has to be somewhere, so with no branches there is nothing
              to add it to — say where to go rather than failing on save. */}
          {offices.length === 0 && <p className="mt-1 text-xs text-amber-700">{t.rooms.needOffice}</p>}
        </div>

        <div>
          <Input
            label={t.cameras.cameraUrl}
            placeholder="rtsp://…"
            value={form.cameraUrl}
            onChange={(e) => {
              setForm({ ...form, cameraUrl: e.target.value });
              setTestResult(null);
            }}
          />
          <p className="mt-1 text-xs text-slate-500">
            {room?.hasCamera ? t.cameras.cameraUrlKept : t.cameras.cameraUrlHint}
          </p>
          <div className="mt-2 flex items-center gap-3">
            <Button type="button" variant="secondary" size="sm" onClick={test} disabled={testing}>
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
          <Input
            label={t.cameras.cameraNote}
            value={form.cameraNote}
            onChange={(e) => setForm({ ...form, cameraNote: e.target.value })}
          />
          <p className="mt-1 text-xs text-slate-500">{t.cameras.cameraNoteHint}</p>
        </div>

        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
          />
          {t.cameras.isActive}
        </label>

        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" disabled={saving || !form.officeId}>
            {saving ? t.common.saving : room ? t.common.saveChanges : t.cameras.addRoom}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
