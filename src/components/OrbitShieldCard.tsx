import { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { fetchOrbitShield, updateOrbitShield } from '../utils/universeSocialClient';

export function OrbitShieldCard() {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchOrbitShield()
      .then((val) => {
        if (active) {
          setEnabled(val);
          setError(null);
        }
      })
      .catch(() => {
        if (active) setError('Could not load Orbit Shield setting right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleToggle = async () => {
    setSaving(true);
    setError(null);
    try {
      const next = await updateOrbitShield(!enabled);
      setEnabled(next);
    } catch {
      setError('Could not update Orbit Shield. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="orbit-shield-card"
      className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10 flex flex-col gap-1.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] inline-flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
            <span>Orbit Shield</span>
          </p>
          <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92] mt-0.5">
            Hide your Transmissions &amp; Stardust Notes from rivals. Flares stay visible.
          </p>
        </div>
        <button
          type="button"
          disabled={loading || saving}
          aria-pressed={enabled}
          onClick={() => void handleToggle()}
          className={`min-h-[44px] px-4 rounded-xl text-[12.5px] font-semibold shrink-0 cursor-pointer disabled:opacity-50 ${
            enabled
              ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#4FA975] dark:text-[#0C1710]'
              : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#C8BCAE]'
          }`}
        >
          {enabled ? 'On' : 'Off'}
        </button>
      </div>
      {error && (
        <p className="text-[11.5px] text-[#A63A2B] dark:text-[#F08A7B]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
