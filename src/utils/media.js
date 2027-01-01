/**
 * Media helpers for running without a file-storage service (Firebase Spark free plan).
 *
 *  - Photos are resized and compressed in the browser and saved as small JPEG
 *    data URLs inside the Firestore document itself (Firestore allows up to 1 MB
 *    per document; every preset below stays well under that).
 *  - Videos and documents (worksheets, PDFs, Word files) are shared as links:
 *    a Google Drive share link, a YouTube link or any public web address.
 *    Google Drive and YouTube links are converted so they display inside the site.
 */

export const IMAGE_PRESETS = {
  avatar: { maxSide: 400, quality: 0.82, maxBytes: 90 * 1024 },
  hero: { maxSide: 1600, quality: 0.72, maxBytes: 600 * 1024 },
  gallery: { maxSide: 1280, quality: 0.7, maxBytes: 350 * 1024 },
  update: { maxSide: 1100, quality: 0.68, maxBytes: 200 * 1024 },
  submission: { maxSide: 1400, quality: 0.68, maxBytes: 190 * 1024 }
};

export const NOT_A_PHOTO_MESSAGE =
  'Only photos can be added directly. For videos, PDFs and Word documents, upload them to Google Drive (set sharing to "Anyone with the link") or YouTube and paste the link instead.';

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`"${file.name}" could not be read as a photo. Use a JPEG or PNG image.`));
    };
    image.src = url;
  });
}

function dataUrlBytes(dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.ceil((base64.length * 3) / 4);
}

/**
 * Resizes and compresses a photo. Returns { url, name, contentType, size } where url is a JPEG data URL.
 * Quality and size are lowered step by step until the result fits the preset's byte budget.
 */
export async function compressImage(file, presetName = 'gallery') {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error(NOT_A_PHOTO_MESSAGE);
  }
  const preset = IMAGE_PRESETS[presetName] || IMAGE_PRESETS.gallery;
  const image = await loadImage(file);
  let maxSide = preset.maxSide;
  let quality = preset.quality;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const bytes = dataUrlBytes(dataUrl);
    if (bytes <= preset.maxBytes) {
      return { url: dataUrl, name: file.name, contentType: 'image/jpeg', size: bytes };
    }
    if (quality > 0.5) {
      quality -= 0.08;
    } else {
      maxSide = Math.round(maxSide * 0.8);
    }
  }
  throw new Error(`"${file.name}" is too detailed to compress. Please use a smaller photo.`);
}

// ---------------------------------------------------------------------------
// Links (Google Drive, YouTube, web)
// ---------------------------------------------------------------------------

export function googleDriveId(url) {
  const text = String(url || '');
  if (!/drive\.google\.com|docs\.google\.com/.test(text)) return null;
  const pathMatch = text.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch) return pathMatch[1];
  const queryMatch = text.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  return queryMatch ? queryMatch[1] : null;
}

export function youTubeId(url) {
  const text = String(url || '');
  const match = text.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

export function isValidLink(url) {
  if (!url) return false;
  if (String(url).startsWith('data:image/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch (error) {
    return false;
  }
}

/**
 * Describes how a stored media value should be displayed.
 *   kind: 'image' | 'youtube' | 'drive' | 'video' | 'link'
 *   thumb: image URL for previews (may be '' for plain links)
 *   embed: iframe URL for players (YouTube, Google Drive)
 *   href: URL to open in a new tab
 */
export function describeMedia(url, declaredType = '') {
  const value = String(url || '');
  if (value.startsWith('data:image/')) {
    return { kind: 'image', thumb: value, embed: '', href: '' };
  }
  const youtube = youTubeId(value);
  if (youtube) {
    return {
      kind: 'youtube',
      thumb: `https://img.youtube.com/vi/${youtube}/hqdefault.jpg`,
      embed: `https://www.youtube-nocookie.com/embed/${youtube}`,
      href: `https://www.youtube.com/watch?v=${youtube}`
    };
  }
  const drive = googleDriveId(value);
  if (drive) {
    return {
      kind: declaredType === 'image' ? 'image' : 'drive',
      thumb: `https://drive.google.com/thumbnail?id=${drive}&sz=w1600`,
      embed: `https://drive.google.com/file/d/${drive}/preview`,
      href: `https://drive.google.com/file/d/${drive}/view`
    };
  }
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(value)) {
    return { kind: 'video', thumb: '', embed: '', href: value };
  }
  if (/\.(jpe?g|png|gif|webp|avif)(\?|#|$)/i.test(value) || declaredType === 'image') {
    return { kind: 'image', thumb: value, embed: '', href: value };
  }
  return { kind: 'link', thumb: '', embed: '', href: value };
}
