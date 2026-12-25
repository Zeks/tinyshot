import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildScreenshotPath, buildUploadPath, canvasPathFor, flattenedPathFor, isScrapPath, preservedCanvasPathFor, preservedScenePathFor, refCandidates, scenePathFor, scrapPathFor, screenshotFileName, tempPathFor, tempRoot, unscrapPath, uploadFileName, uploadScrapPathFor } from '../src/shared/naming';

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
  it('appends a unique suffix so same-second captures never collide', () => {
    const d = new Date(2026, 11, 23, 15, 4, 5, 123);
    expect(screenshotFileName(d, '123-a1b2c3')).toBe('20261223_150405_123-a1b2c3.png');
    expect(buildScreenshotPath('C:\\shots', d, '123-a1b2c3')).toBe(
      path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405_123-a1b2c3.png'),
    );
    // Canvas/scene paths derive from the suffixed stem, so they stay distinct too.
    expect(canvasPathFor(path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405_123-a1b2c3.png'))).toBe(
      path.join('C:\\shots', 'canvases', '20261223', '20261223_150405_123-a1b2c3_canvas.png'),
    );
  });
  it('resolves refs live-first, then the scrapheap, screenshots then uploads', () => {
    expect(refCandidates('C:\\shots', '20261223_150405', '20261223')).toEqual([
      path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405.png'),
      path.join('C:\\shots', 'scrap', 'screenshots', '20261223', '20261223_150405.png'),
      path.join('C:\\shots', 'uploads', '20261223', '20261223_150405.png'),
      path.join('C:\\shots', 'scrap', 'uploads', '20261223', '20261223_150405.png'),
      path.join('C:\\shots', '20261223_150405.png'),
      path.join('C:\\shots', 'scrap', '20261223_150405.png'),
    ]);
    expect(refCandidates('C:\\shots', 'old', '')).toEqual([
      path.join('C:\\shots', 'screenshots', 'old.png'),
      path.join('C:\\shots', 'scrap', 'screenshots', 'old.png'),
      path.join('C:\\shots', 'uploads', 'old.png'),
      path.join('C:\\shots', 'scrap', 'uploads', 'old.png'),
      path.join('C:\\shots', 'old.png'),
      path.join('C:\\shots', 'scrap', 'old.png'),
    ]);
  });
  it('places external pastes in uploads/YYYYMMDD/ with an upload_ prefix', () => {
    const d = new Date(2026, 11, 23, 15, 4, 5, 123);
    expect(uploadFileName(d, '123-a1b2c3')).toBe('upload_20261223_150405_123-a1b2c3.png');
    expect(buildUploadPath('C:\\shots', d, '123-a1b2c3')).toBe(
      path.join('C:\\shots', 'uploads', '20261223', 'upload_20261223_150405_123-a1b2c3.png'),
    );
    expect(uploadScrapPathFor(path.join('C:\\shots', 'uploads', '20261223', 'upload_20261223_150405_123-a1b2c3.png'))).toBe(
      path.join('C:\\shots', 'scrap', 'uploads', '20261223', 'upload_20261223_150405_123-a1b2c3.png'),
    );
  });
  it('maps a screenshot to canvases/YYYYMMDD/<stem>_canvas.png', () => {
    expect(canvasPathFor(path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405.png'))).toBe(
      path.join('C:\\shots', 'canvases', '20261223', '20261223_150405_canvas.png'),
    );
  });
  it('maps a legacy flat file in the target folder to <target>/canvases/<stem>_canvas.png', () => {
    // Windows' own `Screenshot YYYY-MM-DD hhmmss.png` sits directly in the
    // target folder, with no screenshots/ segment: its canvas must land
    // beside the other canvases, not in the parent folder's canvases/.
    const file = path.join('C:\\shots', 'Screenshot 2025-06-20 004121.png');
    expect(canvasPathFor(file)).toBe(path.join('C:\\shots', 'canvases', 'Screenshot 2025-06-20 004121_canvas.png'));
    expect(scenePathFor(file)).toBe(path.join('C:\\shots', 'canvases', 'Screenshot 2025-06-20 004121_canvas.json'));
    expect(scrapPathFor(file, 'screenshot')).toBe(path.join('C:\\shots', 'scrap', 'Screenshot 2025-06-20 004121.png'));
    expect(scrapPathFor(file, 'canvas')).toBe(path.join('C:\\shots', 'scrap', 'canvases', 'Screenshot 2025-06-20 004121_canvas.png'));
  });
  it('treats a flat screenshots/<stem>.png as dateless, not a date folder named after the file', () => {
    const file = path.join('C:\\shots', 'screenshots', 'old.png');
    expect(canvasPathFor(file)).toBe(path.join('C:\\shots', 'canvases', 'old_canvas.png'));
  });
  it('maps a screenshot to canvases/YYYYMMDD/<stem>_canvas.json beside the flattened PNG', () => {
    expect(scenePathFor(path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405.png'))).toBe(
      path.join('C:\\shots', 'canvases', '20261223', '20261223_150405_canvas.json'),
    );
  });
  it('maps a screenshot to temp/<stem>_canvas.json under the target folder', () => {
    expect(tempPathFor(path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405.png'))).toBe(
      path.join('C:\\shots', 'temp', '20261223_150405_canvas.json'),
    );
    expect(tempRoot('C:\\shots')).toBe(path.join('C:\\shots', 'temp'));
  });
  it('suffixes preserved breaking canvases by the version that wrote them', () => {
    const file = path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405.png');
    expect(preservedScenePathFor(file, '2.0.0')).toBe(path.join('C:\\shots', 'canvases', '20261223', '20261223_150405_canvas.2.0.0.json'));
    expect(preservedCanvasPathFor(file, '2.0.0')).toBe(path.join('C:\\shots', 'canvases', '20261223', '20261223_150405_canvas.2.0.0.png'));
  });
  it('mirrors a screenshot into flattened/ with the same subfolders and file name', () => {
    expect(flattenedPathFor(path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405.png'))).toBe(
      path.join('C:\\shots', 'flattened', 'screenshots', '20261223', '20261223_150405.png'),
    );
    expect(flattenedPathFor(path.join('C:\\shots', 'uploads', '20261223', 'upload_20261223_150405.png'))).toBe(
      path.join('C:\\shots', 'flattened', 'uploads', '20261223', 'upload_20261223_150405.png'),
    );
    expect(flattenedPathFor(path.join('C:\\shots', 'screenshots', 'old.png'))).toBe(
      path.join('C:\\shots', 'flattened', 'screenshots', 'old.png'),
    );
    expect(flattenedPathFor(path.join('C:\\shots', 'Screenshot 2025-06-20 004121.png'))).toBe(
      path.join('C:\\shots', 'flattened', 'Screenshot 2025-06-20 004121.png'),
    );
  });
  it('detects scrapheap paths and maps them back to their live path', () => {
    expect(isScrapPath(path.join('C:\\shots', 'scrap', 'screenshots', '20261223', 'a.png'))).toBe(true);
    expect(isScrapPath(path.join('C:\\shots', 'screenshots', '20261223', 'a.png'))).toBe(false);
    expect(isScrapPath(path.join('C:\\shots', 'screenshots', '20261223', 'scrap.png'))).toBe(false);
    expect(unscrapPath(path.join('C:\\shots', 'scrap', 'screenshots', '20261223', 'a.png')))
      .toBe(path.join('C:\\shots', 'screenshots', '20261223', 'a.png'));
    expect(unscrapPath(path.join('C:\\shots', 'screenshots', 'a.png'))).toBe(path.join('C:\\shots', 'screenshots', 'a.png'));
  });
  it('maps a screenshot and its canvas into scrap/screenshots|canvases/YYYYMMDD/', () => {
    const file = path.join('C:\\shots', 'screenshots', '20261223', '20261223_150405.png');
    expect(scrapPathFor(file, 'screenshot')).toBe(path.join('C:\\shots', 'scrap', 'screenshots', '20261223', '20261223_150405.png'));
    expect(scrapPathFor(file, 'canvas')).toBe(path.join('C:\\shots', 'scrap', 'canvases', '20261223', '20261223_150405_canvas.png'));
  });
});
