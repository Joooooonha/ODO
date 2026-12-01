const MB = 1024 * 1024;

/** 파일 크기: 0.5MB, 512MB, 1.5GB */
export function formatFileSize(bytes: number): string {
  if (bytes < MB) return `${(bytes / MB).toFixed(1)}MB`;
  if (bytes < 1024 * MB) return `${Math.floor(bytes / MB)}MB`;
  return `${Math.round((bytes / (1024 * MB)) * 10) / 10}GB`;
}
