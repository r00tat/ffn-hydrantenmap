import { getStorage, ref, uploadBytesResumable } from 'firebase/storage';
import { v4 as uuid } from 'uuid';
import { inspectionImagePath } from '../../common/atemschutzInspection';
import type { CompressedImage } from '../Fahrtenbuch/compressImage';
import app from '../firebase/firebase';

/**
 * Uploads a prepared photo and returns its storage path. The UUID in the name
 * keeps two `IMG_0042.jpg` apart — storage.rules only allow creating files.
 */
export async function uploadInspectionImage(
  groupId: string,
  inspectionId: string,
  image: CompressedImage,
): Promise<string> {
  const fileRef = ref(
    getStorage(app),
    inspectionImagePath(groupId, inspectionId, `${uuid()}-${image.fileName}`),
  );
  const task = uploadBytesResumable(fileRef, image.blob, { contentType: image.contentType });
  await task;
  return task.snapshot.ref.fullPath;
}
