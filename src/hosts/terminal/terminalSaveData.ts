import type {World} from "../../engine/core/world";
import {isAbsolutePath, joinPath} from "../../engine/platform/paths";
import {FileSaveDataStore, SaveData, saveDataProcessesOf, saveFolderNameOf} from "../../engine/saveData";
import type {SaveDataFileSystem} from "../../engine/saveData";

export type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

const WINDOWS_PLATFORM = "win32";
const MAC_PLATFORM = "darwin";
const WINDOWS_ROAMING_FOLDER = "AppData/Roaming";
const MAC_APPLICATION_SUPPORT_FOLDER = "Library/Application Support";
const XDG_DATA_FOLDER = ".local/share";
const SAVE_FOLDER = "save";

function absoluteOrUndefined(path: string | undefined): string | undefined {
    return path !== undefined && path.length > 0 && isAbsolutePath(path) ? path : undefined;
}

export function userDataDirectoryOf(environment: EnvironmentVariables, platformName: string, homeDirectory: string): string {
    switch (platformName) {
        case WINDOWS_PLATFORM:
            return absoluteOrUndefined(environment.APPDATA) ?? joinPath(homeDirectory, WINDOWS_ROAMING_FOLDER);
        case MAC_PLATFORM:
            return joinPath(homeDirectory, MAC_APPLICATION_SUPPORT_FOLDER);
        default:
            return absoluteOrUndefined(environment.XDG_DATA_HOME) ?? joinPath(homeDirectory, XDG_DATA_FOLDER);
    }
}

export function terminalSaveDataDirectory(gameName: string, userDataDirectory: string): string {
    return joinPath(joinPath(userDataDirectory, saveFolderNameOf(gameName)), SAVE_FOLDER);
}

interface NodeMachine {
    homedir(): string;

    uptime(): number;
}

export async function installSaveData(world: World, gameName: string): Promise<SaveData> {
    const files = require("fs") as SaveDataFileSystem, machine = require("os") as NodeMachine;
    const directory = terminalSaveDataDirectory(gameName, userDataDirectoryOf(process.env, process.platform, machine.homedir()));
    const store = new FileSaveDataStore(files, directory, saveDataProcessesOf(process, machine));
    const saveData = world.resources.insert(await SaveData.open(store));
    world.platform.holdQuitUntil?.(() => saveData.flush());
    return saveData;
}
