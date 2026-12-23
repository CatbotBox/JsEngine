import type {System, SystemCtor} from "../core";
import {FullscreenSettingSystem} from "./fullscreenSettingSystem";
import {SettingRowsSystem} from "./settingRowsSystem";

export const GAME_SETTINGS_SYSTEMS: readonly SystemCtor<System>[] = [SettingRowsSystem, FullscreenSettingSystem];
