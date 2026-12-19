import {STARTER_SCENE_FILE} from "../../editor/project/newProjectTemplates";
import type {NewProjectTemplate} from "../../editor/project/newProjectTemplates";
import {SCRIPT_EXTENSION} from "../../editor/model/projectTemplates";
import type {ScriptTemplate} from "../../editor/model/projectTemplates";
import {INPUT_MAP_RESOURCE_NAME} from "../../engine/input/inputMap";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import type {ProjectManifest} from "../../engine/project/projectManifest";
import {GENERATED_FOLDER} from "../projectLayout";
import {movementInputMapText, quitOnlyInputMapText, STARTER_INPUT_MAP_FILE} from "./starterInputMaps";
import {emptySceneText, meshSceneText, spriteSceneText} from "./starterScenes";
import {QUIT_SCRIPT_FILE, quitScriptText} from "./starterQuitScript";
import {playerMovementScript, spinScript} from "./starterScripts";

export interface StarterFile {
    readonly path: string;
    readonly contents: string;
}

export const GIT_IGNORE_FILE = ".gitignore";

const SCRIPTS_FOLDER = "scripts";
const JSON_INDENT_SPACES = 2;
const LINE_BREAK = "\n";
const IGNORED_FOLDERS: readonly string[] = [`${GENERATED_FOLDER}/`, ".jsengine/", "node_modules/"];

interface StarterContent {
    readonly sceneText: string;
    readonly inputMapText: string;
    readonly scriptOrNone?: ScriptTemplate;
}

function starterContent(template: NewProjectTemplate): StarterContent {
    switch (template) {
        case "empty":
            return {sceneText: emptySceneText(), inputMapText: quitOnlyInputMapText()};
        case "2d":
            return {sceneText: spriteSceneText(), inputMapText: movementInputMapText(), scriptOrNone: playerMovementScript()};
        case "3d":
            return {sceneText: meshSceneText(), inputMapText: quitOnlyInputMapText(), scriptOrNone: spinScript()};
    }
}

function manifestText(name: string): string {
    const manifest: ProjectManifest = {name, startScene: STARTER_SCENE_FILE, resources: [{type: INPUT_MAP_RESOURCE_NAME, path: STARTER_INPUT_MAP_FILE}]};
    return JSON.stringify(manifest, null, JSON_INDENT_SPACES) + LINE_BREAK;
}

export function starterProjectFiles(name: string, template: NewProjectTemplate): readonly StarterFile[] {
    const content = starterContent(template);
    const files: StarterFile[] = [
        {path: PROJECT_MANIFEST_FILE, contents: manifestText(name)},
        {path: STARTER_SCENE_FILE, contents: content.sceneText},
        {path: GIT_IGNORE_FILE, contents: IGNORED_FOLDERS.join(LINE_BREAK) + LINE_BREAK},
        {path: STARTER_INPUT_MAP_FILE, contents: content.inputMapText},
        {path: QUIT_SCRIPT_FILE, contents: quitScriptText()},
    ];
    const script = content.scriptOrNone;
    if (script !== undefined) files.push({path: `${SCRIPTS_FOLDER}/${script.fileStem}${SCRIPT_EXTENSION}`, contents: script.text});
    return files;
}
