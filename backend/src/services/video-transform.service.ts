export const MOTION_MODEL = 'kwaivgi/kling-v3-motion-control';
export const EDIT_MODEL = 'kwaivgi/kling-v3-omni-video';
export const EDIT_PROVIDER_SECONDS = 15;
const MIB = 1024 * 1024;

export function transformMode(value: unknown): 'standard' | 'pro' {
  if (value === undefined) return 'pro';
  if (value === 'standard' || value === 'pro') return value;
  throw new Error('Choose Standard or Pro quality');
}

export function validateTransformVideo(object: { url: string; mimeType: string | null; byteSize: number | null } | null, motion: boolean): string {
  if (!object || !['video/mp4', 'video/quicktime'].includes(object.mimeType || '')) {
    throw new Error('Choose an owned MP4 or MOV source video');
  }
  if (motion && object.byteSize !== null && object.byteSize > 100 * MIB) throw new Error('Motion source must be 100 MB or less');
  return object.url;
}

export function validateMotionImage(object: { url: string; mimeType: string | null; byteSize: number | null } | null): string {
  if (!object || !['image/jpeg', 'image/png'].includes(object.mimeType || '')) {
    throw new Error('Choose an owned JPG or PNG target frame');
  }
  if (object.byteSize !== null && object.byteSize > 10 * MIB) throw new Error('Target frame must be 10 MB or less');
  return object.url;
}

export function transformBillingDuration(duration: number, motion: boolean): number {
  if (!Number.isFinite(duration) || duration < 3 || (motion ? duration > 30 : duration >= 9.8)) {
    throw new Error(motion ? 'Motion source must be 3 to 30 seconds' : 'Edit source must be at least 3 seconds and under 9.8 seconds');
  }
  return motion ? Math.ceil(duration) : EDIT_PROVIDER_SECONDS;
}

export function motionPredictionInput(video: string, image: string, mode: 'standard' | 'pro', prompt: string, keepSound: boolean) {
  return {
    video, image, prompt: prompt || undefined,
    mode: mode === 'standard' ? 'std' : 'pro',
    character_orientation: 'video',
    keep_original_sound: keepSound,
  };
}
