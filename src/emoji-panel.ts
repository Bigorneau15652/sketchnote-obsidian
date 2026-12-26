// Opens the emoji panel of the system (the one of the Windows key and the dot, or of Ctrl, Cmd and space on a Mac) when the application allows it. Nothing is sent anywhere: the panel is the
// one of the computer, and what is chosen in it goes to the text field that has the focus. Returns false when it cannot be opened from the plugin (the user then uses the keys).
import { Platform } from "obsidian";

interface PanelApp {
  showEmojiPanel?: () => void;
}

// Tries the ways that the application gives to reach the main application of the system; the first one that offers the panel is used.
export function showSystemEmojiPanel(): boolean {
  if (!Platform.isDesktopApp) return false;
  try {
    const load = (window as unknown as { require?: (name: string) => unknown }).require;
    if (typeof load !== `function`) return false;
    for (const name of [`@electron/remote`, `electron`]) {
      let loaded: unknown;
      try {
        loaded = load(name);
      } catch {
        continue;
      }
      const app = name === `electron` ? (loaded as { remote?: { app?: PanelApp } } | undefined)?.remote?.app : (loaded as { app?: PanelApp } | undefined)?.app;
      if (app && typeof app.showEmojiPanel === `function`) {
        app.showEmojiPanel();
        return true;
      }
    }
  } catch {
    // The panel cannot be opened from here.
  }
  return false;
}
