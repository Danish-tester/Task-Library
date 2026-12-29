import { Check, Trash2, Volume2 } from 'lucide-react';
import type { ShelfAccent, TaskItem } from '../types/assistant';
import {
  formatCountdown,
  formatTime12h,
  getAccentMeta,
  getTaskTargetTimestamp,
} from '../utils/schedule';

interface TaskRowProps {
  task: TaskItem;
  accent: ShelfAccent;
  activeDateIso: string;
  nowMs: number;
  isSpeakingThis: boolean;
  onToggleComplete: (id: string) => void;
  onSpeakTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
}

const COUNTDOWN_STYLES: Record<string, string> = {
  done: 'bg-[#FAF6EF]/85 text-[#6B5744] border border-[#9A7246]/15',
  due: 'bg-[#4F46E5]/12 text-[#4338CA] border border-[#4F46E5]/20 font-medium',
  imminent: 'bg-[#D97706]/15 text-[#B45309] border border-[#D97706]/25 font-medium',
  soon: 'bg-[#D97706]/10 text-[#B45309] border border-[#D97706]/20',
  upcoming: 'bg-[#FAF6EF]/85 text-[#6B5744] border border-[#9A7246]/15',
  overdue: 'bg-rose-50/90 text-rose-700 border border-rose-200/80',
};

export function TaskRow({
  task,
  accent,
  activeDateIso,
  nowMs,
  isSpeakingThis,
  onToggleComplete,
  onSpeakTask,
  onDeleteTask,
}: TaskRowProps) {
  const targetMs = getTaskTargetTimestamp(task.time, activeDateIso);
  const countdown = formatCountdown(targetMs, nowMs, task.completed);
  const accentMeta = getAccentMeta(accent);

  return (
    <li
      data-testid={`task-row-${task.id}`}
      className={`group flex flex-wrap sm:flex-nowrap items-center gap-3 sm:gap-4 px-4 sm:px-5 py-3.5 transition-all duration-200 hover:bg-white/55 ${
        task.completed ? 'opacity-60' : 'opacity-100'
      }`}
    >
      {/* Checkbox */}
      <label className="relative inline-flex items-center justify-center w-7 h-7 shrink-0 cursor-pointer">
        <input
          type="checkbox"
          checked={task.completed}
          onChange={() => onToggleComplete(task.id)}
          aria-label={`Mark "${task.title}" as ${task.completed ? 'incomplete' : 'complete'}`}
          className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 m-0"
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none w-5 h-5 rounded-md border flex items-center justify-center transition-all duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-[#4F46E5] peer-focus-visible:ring-offset-1 ${
            task.completed
              ? `${accentMeta.checkClass} text-white`
              : 'bg-white/85 border-[#9A7246]/40 group-hover:border-[#6B5744] text-transparent'
          }`}
        >
          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
        </span>
      </label>

      {/* Time */}
      <span className="font-mono tabular-nums text-xs sm:text-[13px] font-medium text-[#6B5744] w-[72px] shrink-0 whitespace-nowrap">
        {formatTime12h(task.time)}
      </span>

      {/* Short Title */}
      <span
        className={`flex-1 min-w-[140px] text-[15px] leading-snug transition-all duration-200 ${
          task.completed
            ? 'line-through text-[#6B5744]'
            : 'text-[#1F1610] font-medium'
        }`}
      >
        {task.title}
      </span>

      {/* Right Action Cluster: Countdown Pill | Speak Icon | Delete Icon */}
      <div className="flex items-center gap-1.5 sm:gap-2 ml-auto shrink-0">
        <span
          data-testid={`countdown-${task.id}`}
          className={`font-mono tabular-nums text-[11px] sm:text-xs px-2.5 py-1 rounded-full whitespace-nowrap transition-colors ${
            COUNTDOWN_STYLES[countdown.state]
          }`}
        >
          {countdown.label}
        </span>

        <button
          type="button"
          onClick={() => onSpeakTask(task)}
          aria-label={`Speak "${task.title}"`}
          title="Read task aloud"
          className={`inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
            isSpeakingThis
              ? 'bg-[#4F46E5]/12 text-[#4F46E5]'
              : 'text-[#6B5744] hover:text-[#4F46E5] hover:bg-white/80'
          }`}
        >
          <Volume2 className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onDeleteTask(task.id)}
          aria-label={`Delete "${task.title}"`}
          title="Delete task"
          className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg text-[#6B5744] hover:text-rose-600 hover:bg-rose-50/90 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
