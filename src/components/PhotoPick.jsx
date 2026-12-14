import React from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Camera as CameraIcon, Image as ImageIcon } from 'lucide-react';
import { Btn } from './ui';

// Our own dark chooser. Capacitor's built-in "Photos / Take Picture" prompt is a white native dialog we cannot style.
// Returns { base64, format }, or null when the person backs out. Real failures are thrown.
export async function takePhoto(from) {
  try {
    const photo = await Camera.getPhoto({
      quality: 80,
      allowEditing: false,
      resultType: CameraResultType.Base64,
      source: from === 'gallery' ? CameraSource.Photos : CameraSource.Camera
    });
    return photo && photo.base64String ? { base64: photo.base64String, format: photo.format || 'jpeg' } : null;
  } catch (e) {
    if (String((e && e.message) || '').toLowerCase().includes('cancel')) return null;
    throw e;
  }
}

/** Two dark buttons: take a photo / choose one from the gallery. `guard` may throw to stop before the camera opens. */
export function PhotoSourceButtons({ onPick, onError, guard, disabled, cameraLabel = 'Take photo', galleryLabel = 'From gallery' }) {
  const go = async (from) => {
    try {
      if (guard) guard();
      const photo = await takePhoto(from);
      if (photo) onPick(photo);
    } catch (e) {
      if (onError) onError(e);
    }
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <Btn variant="primary" className="py-3" disabled={disabled} onClick={() => go('camera')}>
        <CameraIcon className="h-4 w-4" /> {cameraLabel}
      </Btn>
      <Btn variant="outline" className="py-3" disabled={disabled} onClick={() => go('gallery')}>
        <ImageIcon className="h-4 w-4" /> {galleryLabel}
      </Btn>
    </div>
  );
}
