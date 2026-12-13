import { Filesystem, Directory } from '@capacitor/filesystem';

// Progress photos stay on this device (app-private storage), never in the JSON backup or the cloud.
const dir = Directory.Data;
const pathFor = (id) => `recompos/photos/${id}.jpg`;

export async function savePhoto(id, base64) {
  await Filesystem.writeFile({ path: pathFor(id), data: base64, directory: dir, recursive: true });
}
export async function loadPhoto(id, format = 'jpeg') {
  const res = await Filesystem.readFile({ path: pathFor(id), directory: dir });
  return `data:image/${format};base64,${res.data}`;
}
export async function removePhoto(id) {
  try {
    await Filesystem.deleteFile({ path: pathFor(id), directory: dir });
  } catch {
    /* already gone */
  }
}
