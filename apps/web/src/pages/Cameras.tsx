import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, Video, VideoOff } from 'lucide-react';
import type { LiveRoomDto, RoomDto } from '@edu/contracts';
import { roomsApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useCameraLive, useRefresh, useRooms } from '@/queries/hooks';
import { qk } from '@/queries/keys';
import { CameraView } from '@/components/CameraView';
import { RoomFormModal } from '@/components/RoomFormModal';
import { Badge, Button, EmptyState, PageHeader, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';

const ROOM_KEYS = [qk.rooms.all, qk.cameras.all, qk.courses.all];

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
  const refresh = useRefresh(ROOM_KEYS);

  const [selected, setSelected] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RoomDto | null>(null);

  // Land on the first room that can actually show something.
  useEffect(() => {
    if (selected && rooms.some((r) => r.id === selected)) return;
    setSelected(rooms.find((r) => r.hasCamera)?.id ?? null);
  }, [rooms, selected]);

  const byRoom = new Map<string, LiveRoomDto>((live?.rooms ?? []).map((r) => [r.roomId, r]));
  const current = rooms.find((r) => r.id === selected) ?? null;

  const openAdd = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (room: RoomDto) => {
    setEditing(room);
    setModalOpen(true);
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

      <RoomFormModal
        open={modalOpen}
        room={editing}
        onClose={() => setModalOpen(false)}
        onSaved={refresh}
      />
    </div>
  );
}
