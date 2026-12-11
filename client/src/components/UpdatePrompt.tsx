import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, ExternalLink, RefreshCw, X } from 'lucide-react';
import { APP_VERSION_CODE, APP_VERSION_NAME } from '../config/appVersion';
import { apiRequest, getApiUrl, hasRemoteServer } from '../sync/apiClient';
import {
  getNativeAndroidVersion,
  installAndroidApkFromUrl,
  openUrlInSystemBrowser,
} from '../utils/exportHelper';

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
  allowSkipForce?: boolean;
}

export function UpdatePrompt({ triggerKey, allowSkipForce = false }: UpdatePromptProps) {
  const [release, setRelease] = useState<AppReleaseInfo | null>(null);
  const [installedInfo, setInstalledInfo] = useState({ versionName: APP_VERSION_NAME, versionCode: APP_VERSION_CODE });
  const [dismissed, setDismissed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  useEffect(() => {
    if (!isNativeAndroid) return;

    let active = true;
    async function checkUpdate() {
      if (!navigator.onLine || !hasRemoteServer()) return;
      try {
        const nativeVer = await getNativeAndroidVersion();
        const currentCode = nativeVer?.versionCode ?? APP_VERSION_CODE;
        const currentName = nativeVer?.versionName ?? APP_VERSION_NAME;
        if (active) {
          setInstalledInfo({ versionName: currentName, versionCode: currentCode });
        }

        const res = await apiRequest<{ release: AppReleaseInfo | null }>('/api/releases/latest?platform=android');
        if (!active || !res.release) return;
        if (res.release.versionCode > currentCode) {
          setRelease(res.release);
          setDismissed(false);
        } else {
          setRelease(null);
        }
      } catch {
        // Offline or unreachable — stay silent so counter works offline
      }
    }
    void checkUpdate();
    return () => {
      active = false;
    };
  }, [isNativeAndroid, triggerKey]);

  const isBlocking = Boolean(release?.forceUpdate) && !allowSkipForce;

  if (!isNativeAndroid || !release || (!isBlocking && dismissed)) return null;

  const resolvedUrl = release.downloadUrl.startsWith('http')
    ? release.downloadUrl
    : getApiUrl(release.downloadUrl);

  const sizeLabel = release.fileSizeBytes > 0 ? ` (${(release.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB)` : '';

  const triggerApkDownload = async () => {
    setDownloading(true);
    setDownloadErr(null);
    try {
      await installAndroidApkFromUrl(resolvedUrl, `ShelfCare-v${release.versionName}.apk`);
    } catch {
      try {
        await openUrlInSystemBrowser(resolvedUrl);
      } catch (err) {
        setDownloadErr(err instanceof Error ? err.message : 'Unable to download update.');
      }
    } finally {
      setDownloading(false);
    }
  };

  if (isBlocking) {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#11181C]/60 backdrop-blur-xs p-4">
        <div className="w-full max-w-md bg-white border border-[#E4E7E5] rounded-2xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <RefreshCw className={`w-5 h-5 ${downloading ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#11181C]">Update Required — v{release.versionName}</h2>
              <p className="text-xs text-[#5B6561]">
                Installed: v{installedInfo.versionName} (build {installedInfo.versionCode}) · New build {release.versionCode}
              </p>
            </div>
          </div>

          {release.releaseNotes && (
            <div className="p-3.5 rounded-xl bg-[#F7F8F7] border border-[#ECEFEE] text-xs text-[#3B4440] whitespace-pre-line leading-relaxed">
              {release.releaseNotes}
            </div>
          )}

          {downloadErr && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {downloadErr}
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void triggerApkDownload()}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-brand transition-colors disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Downloading APK...' : `Download & Install${sizeLabel}`}
            </button>
            <button
              type="button"
              onClick={() => void openUrlInSystemBrowser(resolvedUrl)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl text-xs font-medium text-[#5B6561] hover:text-[#11181C] hover:bg-[#F7F8F7] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open download in browser instead
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#0F3D35] text-white px-4 py-2.5 flex items-center justify-between gap-3 text-xs no-print">
      <div className="flex items-center gap-2 min-w-0">
        <RefreshCw className={`w-3.5 h-3.5 text-emerald-300 shrink-0 ${downloading ? 'animate-spin' : ''}`} />
        <p className="truncate">
          <strong className="font-semibold">ShelfCare v{release.versionName}</strong> is available
          {release.releaseNotes ? ` — ${release.releaseNotes}` : '.'}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={downloading}
          onClick={() => void triggerApkDownload()}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white text-[#0F3D35] font-semibold hover:bg-emerald-50 disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5" />
          {downloading ? 'Downloading...' : `Update${sizeLabel}`}
        </button>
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
