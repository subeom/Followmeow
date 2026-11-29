// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { contextBridge, ipcRenderer } from "electron";
import type {
  SettingsPatch,
  SettingsSnapshot,
  SettingsUpdateResult,
} from "../domain/settings";

const GET_CHANNEL = "followmeow:settings-get";
const UPDATE_CHANNEL = "followmeow:settings-update";
const SNAPSHOT_CHANNEL = "followmeow:settings-snapshot";

const bridge = {
  getSnapshot: (): Promise<SettingsSnapshot> =>
    ipcRenderer.invoke(GET_CHANNEL),
  update: (patch: SettingsPatch): Promise<SettingsUpdateResult> =>
    ipcRenderer.invoke(UPDATE_CHANNEL, patch),
  onSnapshot: (listener: (snapshot: SettingsSnapshot) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      snapshot: SettingsSnapshot,
    ) => listener(snapshot);
    ipcRenderer.on(SNAPSHOT_CHANNEL, handler);
    return () => ipcRenderer.removeListener(SNAPSHOT_CHANNEL, handler);
  },
} as const;

contextBridge.exposeInMainWorld("followmeowSettings", bridge);
