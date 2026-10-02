import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, Video, VideoOff } from 'lucide-react';
import type { CameraTestResult, LiveRoomDto, RoomDto } from '@edu/contracts';
import { camerasApi, roomsApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useCameraLive, useOffices, useRefresh, useRooms } from '@/queries/hooks';
import { qk } from '@/queries/keys';
import { CameraView } from '@/components/CameraView';
import { Badge, Button, EmptyState, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';

const ROOM_KEYS = [qk.rooms.all, qk.cameras.all, qk.courses.all];

interface RoomForm {
  name: string;
  officeId: string | null;
  isActive: boolean;
  cameraUrl: string;
  cameraNote: string;
}

const emptyForm: RoomForm = { name: '', officeId: null, isActive: true, cameraUrl: '', cameraNote: '' };

/**
 * Rooms and their cameras: the list on the left, one live picture on the right.
 *
 * One at a time on purpose. A wall of six streams is six cameras dialled at
 * once over whatever connection the office has, to show five pictures nobody
 * is looking at.
 */
export function Cameras() {
  const { t } = useI18n();
  const { data: roomData, isLoading } = useRooms({ pageSize: 100 });
  const rooms = useMemo(() => roomData?.items ?? [], [roomData]);
  const { data: live } = useCameraLive();
  const { data: officeData } = useOffices({ pageSize: 100 });
  const offices = officeData?.items ?? [];
  const refresh = useRefresh(ROOM_KEYS);

  const [selected, setSelected] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RoomDto | null>(null);
  const [form, setForm] = useState<RoomForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<CameraTestResult | null>(null);

  // Land on the first room that can actually show something.
  useEffect(() => {
    if (selected && rooms.some((r) => r.id === selected)) return;
    setSelected(rooms.find((r) => r.hasCamera)?.id ?? null);
  }, [rooms, selected]);

  const byRoom = new Map<string, LiveRoomDto>((live?.rooms ?? []).map((r) => [r.roomId, r]));
  const current = rooms.find((r) => r.id === selected) ?? null;

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setError(null);
    setTestResult(null);
    setModalOpen(true);
  };

  const openEdit = (room: RoomDto) => {
    setEditing(room);
    // Field by field rather than spreading the row: a response carries `id`,
    // `hasCamera` and `createdAt`, which the API's whitelist rejects.
    setForm({
      name: room.name,
      officeId: room.officeId,
      isActive: room.isActive,
      // Never prefilled — the API does not return it, and an empty box here
      // means "keep the camera you have".
      cameraUrl: '',
      cameraNote: room.cameraNote ?? '',
    });
    setError(null);
    setTestResult(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = {
      name: form.name,
      officeId: form.officeId || null,
      isActive: form.isActive,
      cameraNote: form.cameraNote || null,
      // Omitted entirely when left blank on an edit, so saving a note cannot
      // wipe a camera URL the form was never shown.
      ...(form.cameraUrl.trim() || !editing ? { cameraUrl: form.cameraUrl.trim() || null } : {}),
    };
    try {
      if (editing) await roomsApi.update(editing.id, body);
      else await roomsApi.create(body);
      setModalOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.cameras.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!editing && !form.cameraUrl.trim()) {
      setTestResult('notConfigured');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const result = await camerasApi.test({
        roomId: editing?.id,
        cameraUrl: form.cameraUrl.trim() || undefined,
      });
      setTestResult(result.result);
    } catch {
      setTestResult('unreachable');
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async (room: RoomDto) => {
    if (!confirm(t.cameras.confirmDelete)) return;
    try {
      await roomsApi.remove(room.id);
      await refresh();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : t.cameras.saveFailed);
    }
  };

  return (
    <div>
      <PageHeader
        title={t.cameras.title}
        subtitle={live ? `${t.cameras.subtitle}  ·  ${t.cameras.asOf(live.time)}` : t.cameras.subtitle}
        action={
          <Button onClick={openAdd}>
            <Plus size={18} /> {t.cameras.addRoom}
          </Button>
        }
      />

      {live && !live.gatewayConfigured && (
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {t.cameras.gatewayMissing}
        </p>
      )}

      {isLoading ? (
        <Spinner />
      ) : rooms.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<Video size={32} />} title={t.cameras.emptyTitle} description={t.cameras.emptyBody} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[22rem_1fr]">
          {/* The rooms */}
          <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {rooms.map((room) => {
              const state = byRoom.get(room.id);
              const isOpen = room.id === selected;
              return (
                <div
                  key={room.id}
                  className={`flex items-start gap-3 px-4 py-3 transition ${
                    isOpen ? 'bg-sky-50' : 'hover:bg-slate-50'
                  } ${room.hasCamera ? 'cursor-pointer' : ''}`}
                  onClick={() => room.hasCamera && setSelected(room.id)}
                >
                  <span className={`mt-0.5 ${room.hasCamera ? 'text-sky-600' : 'text-slate-300'}`}>
                    {room.hasCamera ? <Video size={18} /> : <VideoOff size={18} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium text-slate-900">{room.name}</p>
                      {!room.isActive && <Badge status="inactive" />}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {state?.now
                        ? t.cameras.inUse(state.now.courseName, state.now.endTime)
                        : state?.next
                          ? t.cameras.nextAt(state.next.courseName, state.next.startTime)
                          : room.hasCamera
                            ? t.cameras.free
                            : t.cameras.noCamera}
                    </p>
                    {room.officeName && <p className="mt-0.5 truncate text-xs text-slate-400">{room.officeName}</p>}
                  </div>
                  <div className="flex shrink-0 gap-0.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => openEdit(room)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                      title={t.common.edit}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      onClick={() => handleDelete(room)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600"
                      title={t.common.delete}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* The picture */}
          <div>
            {current?.hasCamera ? (
              <>
                <CameraView roomId={current.id} roomName={current.name} autoPlay />
                {(() => {
                  const state = byRoom.get(current.id);
                  if (!state?.now) return null;
                  return (
                    <p className="mt-3 text-sm text-slate-600">
                      <span className="font-medium text-slate-900">{state.now.courseName}</span>
                      {state.now.teacherName ? ` · ${state.now.teacherName}` : ''}
                      {` · ${state.now.startTime}–${state.now.endTime}`}
                    </p>
                  );
                })()}
              </>
            ) : (
              <div className="flex h-full min-h-[18rem] items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 text-center text-sm text-slate-500">
                {t.cameras.pick}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.cameras.editRoom : t.cameras.addRoom}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label={`${t.cameras.roomName} *`}
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Select
            label={t.cameras.office}
            value={form.officeId ?? ''}
            onChange={(e) => setForm({ ...form, officeId: e.target.value || null })}
          >
            <option value="">{t.cameras.noOffice}</option>
            {offices.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>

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
              {editing?.hasCamera ? t.cameras.cameraUrlKept : t.cameras.cameraUrlHint}
            </p>
            <div className="mt-2 flex items-center gap-3">
              <Button type="button" variant="secondary" size="sm" onClick={handleTest} disabled={testing}>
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
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t.common.saving : editing ? t.common.saveChanges : t.cameras.addRoom}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
