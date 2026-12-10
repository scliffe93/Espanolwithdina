// A photo straight off a phone can be 6 MB and 8000 pixels wide: slow for a student to open, and more than the AI
// reader can take. A photo that big is redrawn at a size that is still easy to read (a worksheet page at 2400 pixels
// on its long side) before it is uploaded. Photos under 3 MB and 6000 pixels, and every other kind of file, are left
// exactly as they are.

export const PHOTO_MAX_BYTES = 3 * 1024 * 1024;
/** Wider than this and the AI reader's model refuses the photo outright, whatever it weighs. */
export const PHOTO_MAX_SIDE = 6000;
const TARGET_SIDE = 2400;

/** The file to upload: the photo itself, or a lighter copy of it when it is very large. Never throws. */
export async function shrinkPhoto(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return file;
  try {
    const bmp = await createImageBitmap(file);
    const side = Math.max(bmp.width, bmp.height);
    const tooWide = side > PHOTO_MAX_SIDE;
    if (file.size <= PHOTO_MAX_BYTES && !tooWide) { bmp.close(); return file; }
    const k = Math.min(1, TARGET_SIDE / side);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * k));
    canvas.height = Math.max(1, Math.round(bmp.height * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) { bmp.close(); return file; }
    ctx.fillStyle = '#fff'; // a see-through PNG becomes a JPEG: give it a white page, not a black one
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    // A lighter copy only if it is lighter; a photo that was only too wide is always replaced.
    if (!blob || (!tooWide && blob.size >= file.size)) return file;
    return new File([blob], `${file.name.replace(/\.[a-z0-9]+$/i, '')}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    return file; // a photo the browser cannot draw is uploaded as it is
  }
}
