import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { APP_VERSION_CODE, APP_VERSION_NAME } from '../config/appVersion';
import { apiRequest, getApiUrl, hasRemoteServer } from '../sync/apiClient';

export interface AppReleaseInfo {
  id: string;
  platform: string;
  versionName: string;
  versionCode: number;
  downloadUrl: string;
  releaseNotes: string;
  forceUpdate: boolean;
  fileSizeBytes: number;
  createdAt: string;
}

interface UpdatePromptProps {
  triggerKey?: string;
}

export function UpdatePrompt({ triggerKey }: UpdatePromptProps) {
  const [release, setRelease] = useState<AppReleaseInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkUpdate() {
      if (!navigator.onLine || !hasRemoteServer()) return;
      try {
        const res = await apiRequest<{ release: AppReleaseInfo | null }>('/api/releases/latest?platform=android');
        if (!active || !res.release) return;
        if (res.release.versionCode > APP_VERSION_CODE) {
          setRelease(res.release);
          setDismissed(false);
        } else {
          setRelease(null);
        }
      } catch {
        // Offline or unreachable — stay silent and let user work offline
      }
    }
    void checkUpdate();
    return () => {
      active = false;
    };
  }, [triggerKey]);

  if (!release || (!release.forceUpdate && dismissed)) return null;

  const resolvedUrl = release.downloadUrl.startsWith('http')
    ? release.downloadUrl
    : getApiUrl(release.downloadUrl);

  const sizeLabel = release.fileSizeBytes > 0 ? ` (${(release.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB)` : '';

  if (release.forceUpdate) {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#11181C]/60 backdrop-blur-xs p-4">
        <div className="w-full max-w-md bg-white border border-[#E4E7E5] rounded-2xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#11181C]">Update Required — v{release.versionName}</h2>
              <p className="text-xs text-[#5B6561]">
                Installed: v{APP_VERSION_NAME} · New version required to continue
              </p>
            </div>
          </div>

          {release.releaseNotes && (
            <div className="p-3.5 rounded-xl bg-[#F7F8F7] border border-[#ECEFEE] text-xs text-[#3B4440] whitespace-pre-line leading-relaxed">
              {release.releaseNotes}
            </div>
          )}

          <a
            href={resolvedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-brand transition-colors"
          >
            <Download className="w-4 h-4" />
            Download Update{sizeLabel}
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#0F3D35] text-white px-4 py-2.5 flex items-center justify-between gap-3 text-xs no-print">
      <div className="flex items-center gap-2 min-w-0">
        <RefreshCw className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
        <p className="truncate">
          <strong className="font-semibold">ShelfCare v{release.versionName}</strong> is available
          {release.releaseNotes ? ` — ${release.releaseNotes}` : '.'}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <a
          href={resolvedUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white text-[#0F3D35] font-semibold hover:bg-emerald-50"
        >
          <Download className="w-3.5 h-3.5" />
          Update{sizeLabel}
        </a>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="p-1 rounded hover:bg-white/10"
          aria-label="Dismiss update banner"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
