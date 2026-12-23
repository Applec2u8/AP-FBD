// Shared media-kind detector for AP-FBD (works for both Local and Cloud/MEGA items)

const VIDEO_EXT_RE = /\.(mp4|mov|webm|mkv|m4v|avi)(\?|#|$)/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif|heic)(\?|#|$)/i;

export function isVideoMediaItem(item) {
  if (!item || typeof item !== 'object') return false;
  const type = String(item.type || '').toLowerCase().trim();
  const mime = String(item.mimeType || item.mime_type || '').toLowerCase().trim();
  const mediaType = String(item.media_type || '').toLowerCase().trim();

  if (type === 'video' || mediaType === 'video' || mime.startsWith('video/')) {
    return true;
  }

  const probe = `${item.name || ''} ${item.file_name || ''} ${item.storage_path || ''} ${item.url || ''}`;
  return VIDEO_EXT_RE.test(probe);
}

export function isImageMediaItem(item) {
  if (!item || typeof item !== 'object') return false;
  if (isVideoMediaItem(item)) return false;

  const type = String(item.type || '').toLowerCase().trim();
  const mime = String(item.mimeType || item.mime_type || '').toLowerCase().trim();
  const mediaType = String(item.media_type || '').toLowerCase().trim();

  if (type === 'image' || mediaType === 'image' || mime.startsWith('image/')) {
    return true;
  }

  const probe = `${item.name || ''} ${item.file_name || ''} ${item.storage_path || ''} ${item.url || ''}`;
  if (IMAGE_EXT_RE.test(probe)) return true;

  // Non-video media entries default to image
  return Boolean(item.id || item.url || item.name);
}

/**
 * Returns { has_video, has_image, media_kind: 'video' | 'image' | 'mixed' | 'none', video_count, image_count }
 */
export function detectMediaKind(mediaList) {
  const list = Array.isArray(mediaList) ? mediaList : [];
  let videoCount = 0;
  let imageCount = 0;

  for (const item of list) {
    if (isVideoMediaItem(item)) {
      videoCount += 1;
    } else if (isImageMediaItem(item)) {
      imageCount += 1;
    }
  }

  const has_video = videoCount > 0;
  const has_image = imageCount > 0;

  let media_kind = 'none';
  if (has_video && has_image) {
    media_kind = 'mixed';
  } else if (has_video) {
    media_kind = 'video';
  } else if (has_image) {
    media_kind = 'image';
  }

  return {
    has_video,
    has_image,
    media_kind,
    video_count: videoCount,
    image_count: imageCount,
  };
}

export function isVideoKind(mediaKind, hasVideoFlag) {
  return Boolean(hasVideoFlag || mediaKind === 'video' || mediaKind === 'mixed');
}
