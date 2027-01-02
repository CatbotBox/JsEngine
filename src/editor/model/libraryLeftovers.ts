import type {SaveData} from "../../engine/saveData/saveData";
import type {EditorStorage} from "./editorStorage";
import {KeptChangeRecords} from "./keptChangeRecords";
import {isLibraryProjectKey, libraryProjectKey} from "./libraryProjectKeys";
import {projectsWithRecentScenes, RECENT_SCENES_STORAGE_KEY, withoutRecentScenes} from "./recentScenes";
import {projectsWithSceneViewCameras, SCENE_VIEW_CAMERAS_STORAGE_KEY, withoutSceneViewCameras} from "./sceneViewCameras";

export type ForgetAllBut = (projectIds: readonly string[]) => Promise<void>;

interface ProjectSetting {
    readonly key: string;
    readonly projectsIn: (text: string | null) => readonly string[];
    readonly without: (text: string | null, projectKey: string) => string;
}

const PROJECT_SETTINGS: readonly ProjectSetting[] = [
    {key: RECENT_SCENES_STORAGE_KEY, projectsIn: projectsWithRecentScenes, without: withoutRecentScenes},
    {key: SCENE_VIEW_CAMERAS_STORAGE_KEY, projectsIn: projectsWithSceneViewCameras, without: withoutSceneViewCameras},
];

export class LibraryLeftovers {
    public constructor(private readonly saveData: SaveData, private readonly storage: EditorStorage) {
    }

    public async noted(): Promise<ForgetAllBut> {
        const records = await KeptChangeRecords.keysInLibrary(this.saveData);
        const settings = PROJECT_SETTINGS.map(setting => ({setting, projectKeys: setting.projectsIn(this.storage.read(setting.key)).filter(isLibraryProjectKey)}));
        return async projectIds => {
            const kept = projectIds.map(libraryProjectKey);
            for (const {setting: {key, without}, projectKeys} of settings) {
                for (const gone of projectKeys.filter(each => !kept.includes(each))) this.storage.write(key, without(this.storage.read(key), gone));
            }
            await KeptChangeRecords.forgetAllBut(this.saveData, records, kept);
        };
    }
}
