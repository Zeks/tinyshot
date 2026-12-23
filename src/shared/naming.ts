import path from 'node:path';

const pad = (n: number): string => String(n).padStart(2, '0');

/** YYYYMMDD in local time. */
export function formatDateFolder(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

/** hhmmss, 24-hour local time. */
export function formatTimeStamp(date: Date): string {
  return `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function screenshotFileName(date: Date): string {
  return `${formatDateFolder(date)}_${formatTimeStamp(date)}.png`;
}

/** screenshots/YYYYMMDD/YYYYMMDD_hhmmss.png under the target folder. */
export function buildScreenshotPath(targetFolder: string, date: Date): string {
  return path.join(targetFolder, 'screenshots', formatDateFolder(date), screenshotFileName(date));
}
