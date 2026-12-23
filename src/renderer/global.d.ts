import type { TinyshotApi } from '../preload/index';

declare global {
  interface Window {
    tinyshot: TinyshotApi;
  }
}

export {};
