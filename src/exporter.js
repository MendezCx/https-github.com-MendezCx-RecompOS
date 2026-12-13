import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

// Native: write to cache, open the Android share sheet (Drive, Files, email...).
// Browser: normal download.
export async function saveAndShare(filename, text, mime = 'text/plain') {
  if (Capacitor.isNativePlatform()) {
    const res = await Filesystem.writeFile({
      path: filename,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8
    });
    try {
      await Share.share({ title: filename, url: res.uri, dialogTitle: 'Save or send file' });
    } catch (err) {
      if (!String(err?.message || '').toLowerCase().includes('cancel')) throw err;
    }
    return;
  }
  const blob = new Blob([text], { type: `${mime};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
