import fs from "fs";
import { config } from "@constants/values";

interface ChangeCallbackParams {
  name: string;
  eventType: fs.WatchEventType;
  extension?: string;
}

export class FileWatcher {
  private watcher: fs.FSWatcher | undefined;
  private directory: string;
  private changeCallback?: (params: ChangeCallbackParams) => void;

  constructor(directory: string) {
    this.directory = directory;
  }

  private onFileChange(fileName: string, eventType: fs.WatchEventType) {
    if (!this.changeCallback) return;
    if (config.dev.watcher.ignore.some((dir) => fileName.startsWith(`${dir}/`))) return;

    const [extension, ...nameParts] = fileName.split(".").reverse();
    const name = nameParts.reverse().join(".");

    this.changeCallback({ name, extension, eventType });
  }

  watchForFileChanges(changeCallback: (params: ChangeCallbackParams) => void) {
    if (this.watcher) return;

    this.changeCallback = changeCallback;
    this.watcher = fs.watch(
      this.directory,
      {
        recursive: true,
      },
      (eventType, fileName) => {
        if (!fileName) return;

        this.onFileChange(fileName, eventType);
      },
    );
  }

  stopWatching() {
    if (!this.watcher) return;

    this.watcher.close();
    this.watcher = undefined;
  }
}
