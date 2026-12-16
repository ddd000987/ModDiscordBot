import type { DesktopApi } from '../shared/types.ts';

declare global {
  interface Window {
    api: DesktopApi;
  }
}
