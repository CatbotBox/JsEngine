import {MemorySaveDataStore} from "../../engine/saveData/memorySaveDataStore";
import {SaveData} from "../../engine/saveData/saveData";
import {describe, expect, test} from "../../engine/testing/harness";
import {KeptChangeRecords} from "./keptChangeRecords";
import {NOTHING_KEPT} from "./keptChanges";
import {LibraryLeftovers} from "./libraryLeftovers";
import {libraryProjectKey} from "./libraryProjectKeys";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {RECENT_SCENES_STORAGE_KEY, recentScenesOf, withRecentScene} from "./recentScenes";
import {SCENE_VIEW_CAMERAS_STORAGE_KEY, storedSceneViewCamera, withSceneViewCamera} from "./sceneViewCameras";
import type {SceneViewCamera} from "./sceneViewCameras";

const KEPT = libraryProjectKey("my-game-1"), GONE = libraryProjectKey("my-game-2"), LATER = libraryProjectKey("my-game-3"), ON_DISK = "My Game\nMy Game";
const SCENE = "scenes/main.scene.json";
const CAMERA: SceneViewCamera = {kind: "2d", position: [1, 2, 0], rotation: [0, 0, 0, 1]};

class Editor {
    public readonly saveData = new SaveData(new MemorySaveDataStore());
    public readonly storage = new MemoryEditorStorage();
    public readonly leftovers = new LibraryLeftovers(this.saveData, this.storage);

    public async worksOn(projectKey: string): Promise<void> {
        await (await KeptChangeRecords.of(this.saveData, projectKey)).store({keptAtMs: 1, keptFor: "nextOpening", changes: NOTHING_KEPT});
        this.storage.write(RECENT_SCENES_STORAGE_KEY, withRecentScene(this.storage.read(RECENT_SCENES_STORAGE_KEY), projectKey, SCENE));
        this.storage.write(SCENE_VIEW_CAMERAS_STORAGE_KEY, withSceneViewCamera(this.storage.read(SCENE_VIEW_CAMERAS_STORAGE_KEY), projectKey, "scene", CAMERA));
        await this.saveData.flush();
    }

    public async keptOf(projectKey: string): Promise<readonly number[]> {
        const scenes = recentScenesOf(this.storage.read(RECENT_SCENES_STORAGE_KEY), projectKey), camera = storedSceneViewCamera(this.storage.read(SCENE_VIEW_CAMERAS_STORAGE_KEY), projectKey, "scene");
        return [(await (await KeptChangeRecords.of(this.saveData, projectKey)).leftByEndedEditors()).length, scenes.length, camera === undefined ? 0 : 1];
    }
}

describe("what a project in the browser leaves behind", () => {
    test("is forgotten with the project: unsaved changes, recent scenes and cameras", async () => {
        const editor = new Editor();
        for (const project of [KEPT, GONE, ON_DISK]) await editor.worksOn(project);
        await (await editor.leftovers.noted())(["my-game-1"]);
        expect(await Promise.all([KEPT, GONE, ON_DISK].map(project => editor.keptOf(project)))).toEqual([[1, 1, 1], [0, 0, 0], [1, 1, 1]]);
    });

    test("stays when its project was made after the list was asked for", async () => {
        const editor = new Editor(), forgetAllBut = await editor.leftovers.noted();
        await editor.worksOn(LATER);
        await forgetAllBut([]);
        expect(await editor.keptOf(LATER)).toEqual([1, 1, 1]);
    });
});
