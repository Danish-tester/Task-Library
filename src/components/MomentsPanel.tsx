import { type ChangeEvent, type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Download, ImagePlus, Lock, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  MAX_MOMENT_BODY,
  MAX_MOMENT_TITLE,
  STARLIGHT_MOODS,
  deleteMoment,
  filterMoments,
  listMoments,
  saveMoment,
  serializeMomentsExport,
  type MomentPage,
  type StarlightMood,
} from '../utils/momentsDb';

interface MomentsPanelProps {
  activeDateIso: string;
  onNotify?: (title: string, detail?: string, tone?: 'emerald' | 'amber' | 'indigo') => void;
}

function getMoodMeta(mood: StarlightMood) {
  return STARLIGHT_MOODS.find((m) => m.id === mood) ?? STARLIGHT_MOODS[1];
}

async function compressImageFile(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, or WebP photo.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image.'));
      el.src = objectUrl;
    });
    const maxEdge = 960;
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/webp', 0.78);
    if (dataUrl.startsWith('data:image/webp;base64,')) return dataUrl;
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function MomentsPanel({ activeDateIso, onNotify }: MomentsPanelProps) {
  const [moments, setMoments] = useState<MomentPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [moodFilter, setMoodFilter] = useState<StarlightMood | 'all'>('all');
  const [selectedMood, setSelectedMood] = useState<StarlightMood>('calm');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftMood, setDraftMood] = useState<StarlightMood>('calm');
  const [draftTags, setDraftTags] = useState('');
  const [draftPhoto, setDraftPhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listMoments();
      setMoments(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Moment Pages.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filtered = useMemo(
    () => filterMoments(moments, searchQuery, moodFilter),
    [moments, searchQuery, moodFilter],
  );

  const latestTodayMood = useMemo(
    () => moments.find((m) => m.dateIso === activeDateIso)?.mood ?? selectedMood,
    [moments, activeDateIso, selectedMood],
  );

  const openNewMoment = (presetMood?: StarlightMood) => {
    setEditingId(null);
    setDraftTitle('');
    setDraftBody('');
    setDraftMood(presetMood ?? latestTodayMood);
    setDraftTags('');
    setDraftPhoto(null);
    setEditorOpen(true);
  };

  const openEditMoment = (entry: MomentPage) => {
    setEditingId(entry.id);
    setDraftTitle(entry.title);
    setDraftBody(entry.body);
    setDraftMood(entry.mood);
    setDraftTags(entry.tags.join(', '));
    setDraftPhoto(entry.photoDataUrl ?? null);
    setEditorOpen(true);
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setDraftPhoto(compressed);
    } catch (err) {
      onNotify?.(
        'Photo skipped',
        err instanceof Error ? err.message : 'Could not attach image.',
        'amber',
      );
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim() && !draftBody.trim()) {
      onNotify?.('Add a note first', 'Write a short title or reflection to save.', 'amber');
      return;
    }
    setSaving(true);
    try {
      const tags = draftTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const saved = await saveMoment({
        id: editingId ?? undefined,
        dateIso: editingId ? undefined : activeDateIso,
        title: draftTitle,
        body: draftBody,
        mood: draftMood,
        tags,
        photoDataUrl: draftPhoto,
      });
      setMoments((prev) => {
        const rest = prev.filter((m) => m.id !== saved.id);
        return [saved, ...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });
      setSelectedMood(saved.mood);
      setEditorOpen(false);
      onNotify?.(
        editingId ? 'Moment updated' : 'Moment saved privately',
        'Stored only on this device.',
        'emerald',
      );
    } catch (err) {
      onNotify?.(
        'Could not save',
        err instanceof Error ? err.message : 'Please try again.',
        'amber',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMoment(id);
      setMoments((prev) => prev.filter((m) => m.id !== id));
      setConfirmDeleteId(null);
      onNotify?.('Moment removed', 'Deleted from this device.', 'indigo');
    } catch (err) {
      onNotify?.(
        'Could not delete',
        err instanceof Error ? err.message : 'Please try again.',
        'amber',
      );
    }
  };

  const handleExport = () => {
    const json = serializeMomentsExport(moments);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `task-library-moments-${activeDateIso}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div data-testid="moments-panel" className="flex flex-col gap-5">
      {/* Starlight Check-in (daily private mood strip) */}
      <section className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-[22px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
              Moment Pages
            </h2>
            <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92] mt-0.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Private journal stored only on this device (IndexedDB). Never shared.</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {moments.length > 0 && (
              <button
                type="button"
                onClick={handleExport}
                className="min-h-[44px] px-3 rounded-xl text-[12.5px] font-semibold text-[#4F4337] dark:text-[#C8BCAE] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                aria-label="Export Moment Pages"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Export</span>
              </button>
            )}
            <button
              type="button"
              data-testid="moments-new-btn"
              onClick={() => openNewMoment()}
              className="library-dark-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>New Moment</span>
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10 flex flex-col gap-2.5">
          <p className="text-[12px] font-medium text-[#5E5144] dark:text-[#A99F92]">
            Starlight Check-in · How are you feeling today?
          </p>
          <div
            role="group"
            aria-label="Starlight Check-in mood"
            className="grid grid-cols-2 sm:grid-cols-5 gap-2"
          >
            {STARLIGHT_MOODS.map((mood) => {
              const active = latestTodayMood === mood.id;
              return (
                <button
                  key={mood.id}
                  type="button"
                  data-testid={`starlight-mood-${mood.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedMood(mood.id);
                    openNewMoment(mood.id);
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-left border transition-colors cursor-pointer flex items-center gap-2 ${
                    active
                      ? 'bg-[#EFE8DA] dark:bg-[#23201B] border-[#1D4A2E]/40 dark:border-[#D9B568]/45 text-[#1C261F] dark:text-[#F5DC9B]'
                      : 'bg-transparent border-[#8E6747]/18 dark:border-white/10 text-[#4F4337] dark:text-[#B9AFA2] hover:bg-[#F4EFE4] dark:hover:bg-white/5'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: mood.dotColor }}
                  />
                  <span className="min-w-0 leading-tight">
                    <span className="block text-[12.5px] font-semibold truncate">{mood.label}</span>
                    <span className="block text-[10.5px] opacity-75 truncate">{mood.subtitle}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Inline Editor Sheet (never stacked) */}
      {editorOpen && (
        <form
          onSubmit={(e) => void handleSave(e)}
          data-testid="moments-editor-form"
          className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-[19px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
              {editingId ? 'Edit Moment' : 'New Moment Page'}
            </h3>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              aria-label="Close Moment editor"
              className="w-11 h-11 rounded-xl text-[#6E6050] dark:text-[#A99F92] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <input
            type="text"
            maxLength={MAX_MOMENT_TITLE}
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="Title (optional)"
            className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14px] focus:outline-none"
          />

          <textarea
            rows={5}
            maxLength={MAX_MOMENT_BODY}
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
            placeholder="What stood out today? Write freely — this stays on your device."
            className="themed-input w-full px-3.5 py-3 rounded-xl text-[14px] leading-relaxed focus:outline-none resize-y"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12px] font-medium text-[#5E5144] dark:text-[#A99F92]">
              <span>Mood</span>
              <select
                value={draftMood}
                onChange={(e) => setDraftMood(e.target.value as StarlightMood)}
                className="themed-input min-h-[44px] px-3 rounded-xl text-[13px] focus:outline-none"
              >
                {STARLIGHT_MOODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} · {m.subtitle}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[12px] font-medium text-[#5E5144] dark:text-[#A99F92]">
              <span>Tags (comma separated, max 5)</span>
              <input
                type="text"
                value={draftTags}
                onChange={(e) => setDraftTags(e.target.value)}
                placeholder="study, gratitude, focus"
                className="themed-input min-h-[44px] px-3 rounded-xl text-[13px] focus:outline-none"
              />
            </label>
          </div>

          {draftPhoto && (
            <div className="relative rounded-xl overflow-hidden border border-[#8E6747]/20 dark:border-white/10 max-w-xs">
              <img src={draftPhoto} alt="Attached moment" className="w-full max-h-48 object-cover" />
              <button
                type="button"
                onClick={() => setDraftPhoto(null)}
                aria-label="Remove attached photo"
                className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-black/60 text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
            <div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handlePhotoChange(e)}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="min-h-[44px] px-3 rounded-xl text-[12.5px] font-semibold text-[#4F4337] dark:text-[#C8BCAE] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" aria-hidden="true" />
                <span>{draftPhoto ? 'Change photo' : 'Add photo'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[44px] px-4 rounded-xl text-[13px] font-medium text-[#5E5144] dark:text-[#A99F92] hover:bg-[#EFE8DA] dark:hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                data-testid="moments-save-btn"
                className="library-dark-btn min-h-[44px] px-5 rounded-xl text-[13px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Moment'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      {moments.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-[#7E6C59] dark:text-[#9A8F82] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your Moment Pages..."
              className="themed-input w-full min-h-[44px] pl-10 pr-3.5 rounded-xl text-[13.5px] focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by mood"
            value={moodFilter}
            onChange={(e) => setMoodFilter(e.target.value as StarlightMood | 'all')}
            className="themed-input min-h-[44px] px-3.5 rounded-xl text-[13px] focus:outline-none sm:w-44"
          >
            <option value="all">All moods</option>
            {STARLIGHT_MOODS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* States: Loading / Error / Empty / List */}
      {loading ? (
        <div className="themed-card rounded-2xl p-6 text-[13.5px] text-[#6E6050] dark:text-[#A99F92]">
          Loading your private Moment Pages...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="themed-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3 text-[13.5px] text-[#A63A2B] dark:text-[#F2A391]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="min-h-[44px] px-4 rounded-xl bg-[#FBEAE5] dark:bg-[#331B17] font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="themed-card rounded-2xl px-5 py-10 text-center flex flex-col items-center gap-2.5">
          <BookOpen className="w-7 h-7 text-[#8E6747] dark:text-[#D9B568] opacity-75" aria-hidden="true" />
          <p className="font-display text-[19px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
            {moments.length === 0 ? 'Your private journal is open' : 'No matching moments'}
          </p>
          <p className="text-[13px] text-[#5E5144] dark:text-[#A99F92] max-w-sm">
            {moments.length === 0
              ? 'Capture a quick reflection or pick a Starlight Check-in mood above. Everything stays strictly on this device.'
              : 'Try clearing your search or choosing another mood.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((entry) => {
            const moodMeta = getMoodMeta(entry.mood);
            return (
              <article
                key={entry.id}
                data-testid="moment-entry-card"
                className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-[19px] leading-snug font-semibold text-[#1C261F] dark:text-[#F4ECE0] break-words">
                      {entry.title}
                    </h3>
                    <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92] mt-0.5 tabular-nums">
                      {entry.dateIso} · {moodMeta.label}
                      {entry.tags.length > 0 ? ` · ${entry.tags.join(', ')}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditMoment(entry)}
                      aria-label={`Edit ${entry.title || 'moment'}`}
                      className="w-11 h-11 rounded-xl text-[#5E5144] dark:text-[#A99F92] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" aria-hidden="true" />
                    </button>
                    {confirmDeleteId === entry.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[44px] px-2.5 rounded-xl text-[12px] font-medium text-[#5E5144] dark:text-[#A99F92] hover:bg-[#EFE8DA] dark:hover:bg-white/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(entry.id)}
                          className="min-h-[44px] px-3 rounded-xl bg-[#A63A2B] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(entry.id)}
                        aria-label={`Delete ${entry.title || 'moment'}`}
                        className="w-11 h-11 rounded-xl text-[#6E6050] dark:text-[#A99F92] hover:text-[#A63A2B] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {entry.body && (
                  <p className="text-[14px] leading-relaxed text-[#3E3328] dark:text-[#DCD3C7] whitespace-pre-wrap break-words max-w-[70ch]">
                    {entry.body}
                  </p>
                )}

                {entry.photoDataUrl && (
                  <div className="rounded-xl overflow-hidden border border-[#8E6747]/18 dark:border-white/10 max-w-md mt-1">
                    <img
                      src={entry.photoDataUrl}
                      alt={entry.title}
                      className="w-full max-h-64 object-cover"
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
