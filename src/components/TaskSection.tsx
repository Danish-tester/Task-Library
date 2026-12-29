import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import type { TaskItem, TaskShelf } from '../types/assistant';
import { getAccentMeta, isTaskCompletedOnDate } from '../utils/schedule';
import { TaskRow } from './TaskRow';

interface TaskSectionProps {
  shelf: TaskShelf;
  tasks: TaskItem[];
  activeDateIso: string;
  nowMs: number;
  speakingTaskId: string | null;
  reduceMotion: boolean;
  onToggleCollapse: (shelfId: string) => void;
  onDeleteShelf: (shelfId: string) => void;
  onToggleComplete: (id: string) => void;
  onSpeakTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
}

type CabinetPhase = 'closed' | 'opening' | 'open' | 'closing';

// Strictly under 600ms total choreography
const HANDLE_PULL_MS = 95;
const OPEN_SETTLE_MS = 530;
const CLOSE_DOOR_DELAY_MS = 55;
const CLOSE_SETTLE_MS = 480;

export function TaskSection({
  shelf,
  tasks,
  activeDateIso,
  nowMs,
  speakingTaskId,
  reduceMotion,
  onToggleCollapse,
  onDeleteShelf,
  onToggleComplete,
  onSpeakTask,
  onDeleteTask,
}: TaskSectionProps) {
  const isOpenProp = !shelf.collapsed;
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const [phase, setPhase] = useState<CabinetPhase>(() =>
    isOpenProp ? 'open' : 'closed',
  );
  const [handlePulled, setHandlePulled] = useState(false);
  const [doorsSwung, setDoorsSwung] = useState<boolean>(isOpenProp);
  const [lightOn, setLightOn] = useState<boolean>(isOpenProp);
  const [tasksForward, setTasksForward] = useState<boolean>(isOpenProp);

  const timersRef = useRef<number[]>([]);
  const prevOpenRef = useRef<boolean>(isOpenProp);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, []);

  useEffect(() => {
    if (prevOpenRef.current === isOpenProp) return;
    prevOpenRef.current = isOpenProp;
    clearTimers();

    if (reduceMotion) {
      setHandlePulled(false);
      setDoorsSwung(isOpenProp);
      setLightOn(isOpenProp);
      setTasksForward(isOpenProp);
      setPhase(isOpenProp ? 'open' : 'closed');
      return;
    }

    if (isOpenProp) {
      // OPEN sequence (total 530ms < 600ms):
      // 0ms: mount cavity & pull brass handles
      // 95ms: swing two wooden doors outward + fade warm light in
      // 135ms: glide tasks forward
      // 530ms: settle open & hide door overlay
      setPhase('opening');
      setDoorsSwung(false);
      setLightOn(false);
      setTasksForward(false);
      setHandlePulled(true);

      const t1 = window.setTimeout(() => {
        setDoorsSwung(true);
        setLightOn(true);
      }, HANDLE_PULL_MS);

      const t2 = window.setTimeout(() => {
        setTasksForward(true);
      }, HANDLE_PULL_MS + 45);

      const t3 = window.setTimeout(() => {
        setHandlePulled(false);
        setPhase('open');
      }, OPEN_SETTLE_MS);

      timersRef.current = [t1, t2, t3];
    } else {
      // CLOSE reverse sequence (total 480ms < 600ms):
      // 0ms: tasks recede & warm light dims
      // 55ms: wooden doors swing shut
      // 385ms: handles settle back as cabinet thud hits
      // 480ms: unmount task rows completely
      setPhase('closing');
      setTasksForward(false);
      setLightOn(false);
      setHandlePulled(true);

      const t1 = window.setTimeout(() => {
        setDoorsSwung(false);
      }, CLOSE_DOOR_DELAY_MS);

      const t2 = window.setTimeout(() => {
        setHandlePulled(false);
      }, CLOSE_SETTLE_MS - 90);

      const t3 = window.setTimeout(() => {
        setPhase('closed');
      }, CLOSE_SETTLE_MS);

      timersRef.current = [t1, t2, t3];
    }
  }, [isOpenProp, reduceMotion]);

  const remainingCount = tasks.filter(
    (task) => !isTaskCompletedOnDate(task, activeDateIso, activeDateIso),
  ).length;
  const accentMeta = getAccentMeta(shelf.accent);
  const sectionBodyId = `section-list-${shelf.id}`;

  // Performance rule: render cabinet task contents ONLY when open or actively animating
  const shouldRenderContents = phase !== 'closed';
  const showDoorOverlay = phase === 'opening' || phase === 'closing';

  const handleDeleteClick = () => {
    if (tasks.length === 0) {
      onDeleteShelf(shelf.id);
      return;
    }
    setConfirmingDelete(true);
  };

  return (
    <section
      data-testid={`shelf-section-${shelf.id}`}
      data-cabinet-phase={phase}
      className="cabinet-frame rounded-2xl overflow-hidden"
    >
      {/* Top Wooden Fascia Rail with Mounted Brass Name Plate */}
      <div className="cabinet-fascia flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2">
        <button
          type="button"
          data-testid={`cabinet-toggle-${shelf.id}`}
          onClick={() => onToggleCollapse(shelf.id)}
          aria-expanded={isOpenProp}
          aria-controls={sectionBodyId}
          className="flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-2 text-left rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5DFA0]"
        >
          {/* Recessed Brushed Brass Name Plate */}
          <div className="cabinet-nameplate relative flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-1.5 rounded-lg min-w-0 max-w-full">
            <span
              aria-hidden="true"
              className="cabinet-brass-screw hidden sm:block w-1.5 h-1.5 rounded-full shrink-0"
            />
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-[#4A3210]/35 ${accentMeta.dotClass}`}
              aria-hidden="true"
            />
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0 min-w-0">
              <h2 className="font-display text-[13.5px] sm:text-[15px] font-semibold text-[#2B1B0C] tracking-tight whitespace-nowrap truncate">
                {shelf.name}
              </h2>
              {shelf.timeWindow && (
                <span className="text-[11px] font-medium text-[#5A3F1A] whitespace-nowrap hidden sm:inline">
                  {shelf.timeWindow}
                </span>
              )}
            </div>
            <span
              aria-hidden="true"
              className="cabinet-brass-screw hidden sm:block w-1.5 h-1.5 rounded-full shrink-0 ml-auto"
            />
          </div>

          {/* Task Count & Chevron */}
          <div className="flex items-center gap-1 shrink-0 px-1.5 sm:px-2 py-1 rounded-lg bg-[#2B1B0E]/45 border border-[#F3DC9E]/25 text-[#FAF3E6]">
            <span
              data-testid={`cabinet-count-${shelf.id}`}
              className="font-mono tabular-nums text-[11px] sm:text-xs font-semibold"
            >
              {remainingCount}/{tasks.length}
            </span>
            {isOpenProp ? (
              <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#F3DC9E]" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#F3DC9E]" aria-hidden="true" />
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={handleDeleteClick}
          aria-label={`Delete shelf "${shelf.name}"`}
          title={`Delete "${shelf.name}" shelf`}
          className="inline-flex items-center justify-center w-10 h-11 sm:w-9 sm:h-9 rounded-lg text-[#FAF0DC] hover:text-rose-200 hover:bg-[#2B1B0E]/40 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Inline Shelf Deletion Confirmation */}
      {confirmingDelete && (
        <div
          role="alertdialog"
          aria-label={`Confirm deleting ${shelf.name}`}
          className="bg-[#FFF8EE] border-t border-[#7A532E]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2"
        >
          <p className="text-xs font-medium text-[#23170E]">
            Delete &ldquo;{shelf.name}&rdquo; and its {tasks.length}{' '}
            {tasks.length === 1 ? 'task' : 'tasks'}?
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDeleteShelf(shelf.id)}
              className="min-h-[38px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-display text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="min-h-[38px] px-3 rounded-lg border border-[#9A7246]/30 bg-white hover:bg-[#FAF6EF] text-[#5C4430] font-display text-xs font-medium transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* CLOSED CABINET: Realistic compact double wooden doors (zero tasks rendered in DOM) */}
      {!shouldRenderContents ? (
        <button
          type="button"
          data-testid={`cabinet-doors-closed-${shelf.id}`}
          onClick={() => onToggleCollapse(shelf.id)}
          aria-label={`Open ${shelf.name} cabinet (${remainingCount} of ${tasks.length} remaining)`}
          className="cabinet-doors-stage relative w-full h-[84px] sm:h-[92px] flex items-stretch p-0 border-0 bg-[#4E3117] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F5DFA0] group"
        >
          {/* Left Closed Wooden Door */}
          <div className="cabinet-door-wood cabinet-door-left relative flex-1 p-2.5 flex items-center justify-end">
            <span
              aria-hidden="true"
              className="cabinet-hinge absolute left-0 top-3.5 w-2.5 h-5 rounded-r-sm"
            />
            <span
              aria-hidden="true"
              className="cabinet-hinge absolute left-0 bottom-3.5 w-2.5 h-5 rounded-r-sm"
            />
            <div
              aria-hidden="true"
              className="cabinet-door-inset absolute inset-y-2.5 left-4 right-5 rounded-sm"
            />
            <span
              aria-hidden="true"
              className="cabinet-handle relative z-10 w-2 h-9 rounded-full mr-0.5 group-hover:-translate-x-0.5 group-active:scale-110"
            />
          </div>

          {/* Right Closed Wooden Door */}
          <div className="cabinet-door-wood cabinet-door-right relative flex-1 p-2.5 flex items-center justify-start">
            <span
              aria-hidden="true"
              className="cabinet-hinge absolute right-0 top-3.5 w-2.5 h-5 rounded-l-sm"
            />
            <span
              aria-hidden="true"
              className="cabinet-hinge absolute right-0 bottom-3.5 w-2.5 h-5 rounded-l-sm"
            />
            <div
              aria-hidden="true"
              className="cabinet-door-inset absolute inset-y-2.5 right-4 left-5 rounded-sm"
            />
            <span
              aria-hidden="true"
              className="cabinet-handle relative z-10 w-2 h-9 rounded-full ml-0.5 group-hover:translate-x-0.5 group-active:scale-110"
            />
          </div>

          {/* Subtle time-window engraved neatly inside left shaker inset on narrow screens */}
          {shelf.timeWindow && (
            <span
              aria-hidden="true"
              className="sm:hidden pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 max-w-[calc(50%-42px)] text-left text-[10px] leading-tight font-medium text-[#3A230E]/85 tracking-wide"
            >
              {shelf.timeWindow}
            </span>
          )}
        </button>
      ) : (
        /* OPEN / OPENING / CLOSING: Recessed lighted interior + choreographed 3D door overlay */
        <div
          id={sectionBodyId}
          className="cabinet-cavity relative overflow-hidden"
        >
          {/* Warm overhead light strip & radial interior glow (opacity only) */}
          <div
            aria-hidden="true"
            className="cabinet-light-bar pointer-events-none absolute top-0 left-6 right-6 h-1 z-10"
            style={{ opacity: lightOn ? 0.9 : 0 }}
          />
          <div
            aria-hidden="true"
            className="cabinet-warm-light pointer-events-none absolute inset-0 z-0"
            style={{ opacity: lightOn ? 1 : 0 }}
          />

          {/* Task Rows (transform & opacity only) */}
          <div
            data-testid={`cabinet-contents-${shelf.id}`}
            className="cabinet-tasks-reveal relative z-10"
            style={{
              opacity: tasksForward ? 1 : 0,
              transform: tasksForward
                ? 'translate3d(0, 0, 0) scale(1)'
                : 'translate3d(0, 12px, 0) scale(0.97)',
            }}
          >
            {tasks.length === 0 ? (
              <p className="px-5 py-7 text-sm text-[#6B5744]">
                No tasks on {shelf.name} yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#9A7246]/15">
                {tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    accent={shelf.accent}
                    activeDateIso={activeDateIso}
                    nowMs={nowMs}
                    isSpeakingThis={speakingTaskId === task.id}
                    onToggleComplete={onToggleComplete}
                    onSpeakTask={onSpeakTask}
                    onDeleteTask={onDeleteTask}
                  />
                ))}
              </ul>
            )}
          </div>

          {/* 3D Animated Double Doors Overlay (mounted only while swinging open/shut) */}
          {showDoorOverlay && (
            <div
              aria-hidden="true"
              className="cabinet-doors-stage pointer-events-none absolute inset-0 z-20 flex items-stretch"
            >
              <div
                className={`cabinet-door-wood cabinet-door-left relative flex-1 flex items-center justify-end p-2.5 ${
                  doorsSwung ? 'cabinet-door-left-open' : ''
                }`}
              >
                <span className="cabinet-hinge absolute left-0 top-5 w-2.5 h-6 rounded-r-sm" />
                <span className="cabinet-hinge absolute left-0 bottom-5 w-2.5 h-6 rounded-r-sm" />
                <div className="cabinet-door-inset absolute inset-y-4 left-4 right-5 rounded-sm" />
                <span
                  className={`cabinet-handle relative z-10 w-2 h-11 rounded-full mr-0.5 ${
                    handlePulled ? 'cabinet-handle-left-pull' : ''
                  }`}
                />
              </div>

              <div
                className={`cabinet-door-wood cabinet-door-right relative flex-1 flex items-center justify-start p-2.5 ${
                  doorsSwung ? 'cabinet-door-right-open' : ''
                }`}
              >
                <span className="cabinet-hinge absolute right-0 top-5 w-2.5 h-6 rounded-l-sm" />
                <span className="cabinet-hinge absolute right-0 bottom-5 w-2.5 h-6 rounded-l-sm" />
                <div className="cabinet-door-inset absolute inset-y-4 right-4 left-5 rounded-sm" />
                <span
                  className={`cabinet-handle relative z-10 w-2 h-11 rounded-full ml-0.5 ${
                    handlePulled ? 'cabinet-handle-right-pull' : ''
                  }`}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Wooden Cabinet Base Plinth Molding */}
      <div
        aria-hidden="true"
        className={`cabinet-plinth w-full ${shouldRenderContents ? 'h-3' : 'h-2.5'}`}
      />
    </section>
  );
}
