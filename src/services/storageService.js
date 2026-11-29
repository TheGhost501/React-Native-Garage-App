import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { storage } from '../config/firebase';

// Every Firebase Storage call lives here; screens never import firebase/storage.
// Path: users/{uid}/photos/{timestamp}.jpg (the Storage rules only allow users/{own uid}/**).

// fetch(uri).blob() is unreliable in React Native (empty or broken blobs),
// so read the local file:// image with XHR instead.
function uriToBlob(uri) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => resolve(xhr.response);
    xhr.onerror = () => reject(new Error('Could not read the image file'));
    xhr.responseType = 'blob';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

// Uploads a local image and returns its public download URL (saved as photoUrl).
export async function uploadImage(uid, localUri) {
  const blob = await uriToBlob(localUri);
  try {
    const fileRef = ref(storage, `users/${uid}/photos/${Date.now()}.jpg`);
    await uploadBytes(fileRef, blob, { contentType: 'image/jpeg' });
    return await getDownloadURL(fileRef);
  } finally {
    blob.close?.(); // free the native memory, also when the upload fails
  }
}

// Best-effort: never throws, so callers can fire and forget.
// ref() accepts a download URL, so no separate path needs to be stored.
export async function deleteImage(url) {
  if (!url) return;
  try {
    await deleteObject(ref(storage, url));
  } catch (e) {
    // Already gone (e.g. deleted in the console) is fine; anything else is only logged.
    if (e.code !== 'storage/object-not-found') console.warn('deleteImage failed:', e.code ?? e);
  }
}
