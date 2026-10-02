import { useState } from 'react';
import { DoorOpen, Pencil, Plus, Trash2, Video, VideoOff } from 'lucide-react';
import type { CourseDto, RoomDto } from '@edu/contracts';
import { roomsApi } from '@/api/resources';
import { ApiError } from '@/api/http';
import { useCourses, useOffices, useRefresh, useRooms } from '@/queries/hooks';
import { qk } from '@/queries/keys';
import { RoomFormModal } from '@/components/RoomFormModal';
import { shortDay } from '@/lib/sessions';
import { Badge, Button, EmptyState, Spinner } from '@/components/ui';
import { useI18n } from '@/i18n';

const ROOM_KEYS = [qk.rooms.all, qk.cameras.all, qk.courses.all];

/** A lesson held in a room, flattened out of whichever group owns it. */
interface Booking {
  courseId: string;
  courseName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

/**
 * The rooms this organization teaches in, grouped by branch.
 *
 * Here rather than only on the Cameras page because a room is organization
 * vocabulary, like offices, subjects and lesson types — the Cameras page is
 * for watching, this is for keeping the list straight. Both open the same
 * editor.
 *
 * Each room shows the two things attached to it: whether it has a camera, and
 * which groups are timetabled in it. The bookings are joined here from the
 * groups already on screen rather than fetched per room — a room's usage is
 * just the other side of a group's schedule, and asking the server for it
 * again would only give the two views a way to disagree.
 */
export function RoomsSettings() {
  const { t } = useI18n();
  const { data: roomData, isLoading } = useRooms({ pageSize: 100 });
  const rooms = roomData?.items ?? [];
  const { data: officeData } = useOffices({ pageSize: 100 });
  const offices = officeData?.items ?? [];
  const { data: courseData } = useCourses({ pageSize: 100 });
  const courses: CourseDto[] = courseData?.items ?? [];
  const refresh = useRefresh(ROOM_KEYS);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RoomDto | null>(null);

  const bookings = new Map<string, Booking[]>();
  for (const course of courses) {
    for (const s of course.sessions ?? []) {
      if (!s.roomId) continue;
      bookings.set(s.roomId, [
        ...(bookings.get(s.roomId) ?? []),
        {
          courseId: course.id,
          courseName: course.name,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
        },
      ]);
    }
  }

  // Branches in their own order, with the unassigned rooms last so the list
  // never opens on a heading that means "nowhere in particular".
  const groups: { id: string | null; name: string; rooms: RoomDto[] }[] = [
    ...offices.map((o) => ({ id: o.id, name: o.name, rooms: rooms.filter((r) => r.officeId === o.id) })),
    { id: null, name: t.cameras.noOffice, rooms: rooms.filter((r) => !r.officeId) },
  ].filter((g) => g.rooms.length > 0);

  const openAdd = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (room: RoomDto) => {
    setEditing(room);
    setModalOpen(true);
  };

  const remove = async (room: RoomDto) => {
    if (!window.confirm(t.cameras.confirmDelete)) return;
    try {
      await roomsApi.remove(room.id);
      await refresh();
    } catch (err) {
      window.alert(err instanceof ApiError ? err.message : t.cameras.saveFailed);
    }
  };

  if (isLoading) return <Spinner />;

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button onClick={openAdd}>
          <Plus size={18} /> {t.rooms.add}
        </Button>
      </div>

      {rooms.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <EmptyState icon={<DoorOpen size={32} />} title={t.rooms.emptyTitle} description={t.rooms.emptyBody} />
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <div key={group.id ?? 'none'}>
              <h3 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                {group.name}
                <span className="ml-2 font-normal normal-case tracking-normal text-slate-400">
                  {t.rooms.count(group.rooms.length)}
                </span>
              </h3>
              <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                {group.rooms.map((room) => {
                  const used = (bookings.get(room.id) ?? []).sort(
                    (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime),
                  );
                  return (
                    <div key={room.id} className="flex items-start gap-3 px-4 py-3">
                      <span className={`mt-0.5 ${room.hasCamera ? 'text-sky-600' : 'text-slate-300'}`}>
                        {room.hasCamera ? <Video size={18} /> : <VideoOff size={18} />}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-slate-900">{room.name}</p>
                          {!room.isActive && <Badge status="inactive" />}
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                              room.hasCamera ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {room.hasCamera ? t.rooms.cameraOn : t.cameras.noCamera}
                          </span>
                        </div>

                        {room.cameraNote && <p className="mt-0.5 text-xs text-slate-400">{room.cameraNote}</p>}

                        {used.length === 0 ? (
                          <p className="mt-1 text-xs text-slate-400">{t.rooms.noClasses}</p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {used.map((b, i) => (
                              <span
                                key={`${b.courseId}-${i}`}
                                className="rounded-md bg-slate-50 px-2 py-0.5 text-xs text-slate-600"
                                title={b.courseName}
                              >
                                <span className="font-medium text-slate-700">{b.courseName}</span>
                                {` · ${shortDay(t, b.dayOfWeek)} ${b.startTime}–${b.endTime}`}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 gap-0.5">
                        <button
                          onClick={() => openEdit(room)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600"
                          title={t.common.edit}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => remove(room)}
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
            </div>
          ))}
        </div>
      )}

      <p className="mt-4 text-xs text-slate-500">{t.rooms.hint}</p>

      <RoomFormModal open={modalOpen} room={editing} onClose={() => setModalOpen(false)} onSaved={refresh} />
    </div>
  );
}
