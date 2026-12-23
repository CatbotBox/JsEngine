import {audioClipSidecarPathOf} from "../../engine/audio/audioClipSidecar";
import {errorText} from "../../engine/debugging/errorText";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {settingsFilePreloads} from "./audioClipSettings";
import {ProjectFileReadings} from "./projectFileReadings";

export interface ClipSettingsReading {
    readonly preload: boolean | undefined;
    readonly problem: string | undefined;
}

const LOADING: ClipSettingsReading = {preload: undefined, problem: undefined};

async function readClipSettings(files: ProjectFileSystem, settingsPath: string): Promise<ClipSettingsReading> {
    try {
        return {preload: await settingsFilePreloads(files, settingsPath), problem: undefined};
    } catch (error) {
        return {preload: undefined, problem: errorText(error)};
    }
}

export class ClipSettingsFiles {
    private readonly readings: ProjectFileReadings<ClipSettingsReading>;

    public constructor(filesOf: () => ProjectFileSystem) {
        this.readings = new ProjectFileReadings(filesOf, readClipSettings, LOADING);
    }

    public reading(clipPath: string): ClipSettingsReading {
        return this.readings.reading(audioClipSidecarPathOf(clipPath));
    }

    public dispose(): void {
        this.readings.dispose();
    }
}
