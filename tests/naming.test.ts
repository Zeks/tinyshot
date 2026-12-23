import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildScreenshotPath, screenshotFileName } from '../src/shared/naming';

describe('screenshot naming', () => {
  it('uses YYYYMMDD_hhmmss.png in 24-hour local time', () => {
    expect(screenshotFileName(new Date(2026, 11, 23, 15, 4, 5))).toBe('20261223_150405.png');
    expect(screenshotFileName(new Date(2026, 0, 2, 3, 4, 5))).toBe('20260102_030405.png');
  });
  it('places files in screenshots/YYYYMMDD/ under the target folder', () => {
    expect(buildScreenshotPath('C:\\shots', new Date(2026, 11, 23, 15, 4, 5))).toBe(
      path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405.png'),
    );
  });
});
