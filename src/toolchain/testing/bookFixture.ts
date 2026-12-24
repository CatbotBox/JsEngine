import {dataAssetText, sceneText} from "../../engine/testing/sceneDocuments";
import {ProjectFixture} from "./projectFixture";
import type {ProjectFiles} from "./projectFixture";

export const PRIVATE_TEXT = "nobody outside may read this";
export const HOSTED_PATH = "examples/listed";
export const UNLISTED_PATH = "examples/unlisted";
export const GUIDE_FILE = "guides/start.md";
export const HOSTED_MODEL_FILE = "models/tile.obj";
export const HOSTED_NOTE_FILE = "notes/tile.txt";
export const HOSTED_CODE_TEXT = "a system only the listed project has";
export const BOOK_MANIFEST = {
    name: "Book",
    startScene: "scenes/main.scene.json",
    resources: [{type: "Guide", path: "assets/guide.asset.json"}],
    projects: [HOSTED_PATH],
};

const TILE_MODEL = "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n";

function componentModule(name: string): string {
    return `import {Component} from "@jsengine/engine/core";\nexport class ${name} extends Component {\n    public size = 1;\n}\n`;
}

function systemModule(name: string, text: string): string {
    return `import {System} from "@jsengine/engine/core";\nexport class ${name} extends System {\n    public readonly label = ${JSON.stringify(text)};\n\n    public onUpdate(): void {\n    }\n}\n`;
}

function textResourceModule(name: string): string {
    return `import type {TextFile} from "@jsengine/engine/assets";\nimport {Resource} from "@jsengine/engine/core";\n\nexport class ${name} extends Resource {\n    public text: TextFile | undefined = undefined;\n}\n`;
}

function projectIn(folder: string, files: ProjectFiles): ProjectFiles {
    return Object.fromEntries(Object.entries(files).map(([path, text]) => [`${folder}/${path}`, text]));
}

const BOOK_FILES: ProjectFiles = {
    "scenes/main.scene.json": sceneText({name: "Page", components: {Camera: {}}}),
    "scripts/guide.ts": textResourceModule("Guide"),
    "assets/guide.asset.json": dataAssetText("Guide", {text: {path: GUIDE_FILE}}),
    [GUIDE_FILE]: "# Start\n",
    "plans/secret.md": PRIVATE_TEXT,
    "plans/x.txt": PRIVATE_TEXT,
    ...projectIn(HOSTED_PATH, {
        "jsengine.project.json": JSON.stringify({name: "Listed", startScene: "scenes/main.scene.json", resources: [{type: "TileNote", path: "assets/note.asset.json"}]}),
        "scenes/main.scene.json": sceneText({name: "Tile", components: {RenderMesh: {mesh: {path: HOSTED_MODEL_FILE}}, Tile: {}}}),
        "assets/note.asset.json": dataAssetText("TileNote", {text: {path: HOSTED_NOTE_FILE}}),
        "scripts/tile.ts": componentModule("Tile"),
        "scripts/tileNote.ts": textResourceModule("TileNote"),
        "scripts/tileSystem.ts": systemModule("TileSystem", HOSTED_CODE_TEXT),
        "plans/hidden.md": PRIVATE_TEXT,
        [HOSTED_MODEL_FILE]: TILE_MODEL,
        [HOSTED_NOTE_FILE]: "one tile\n",
    }),
    ...projectIn(UNLISTED_PATH, {
        "jsengine.project.json": JSON.stringify({name: PRIVATE_TEXT, startScene: "scenes/main.scene.json"}),
        "scenes/main.scene.json": sceneText({name: PRIVATE_TEXT, components: {Draft: {}}}),
        "assets/draft.asset.json": dataAssetText("DraftNote", {text: PRIVATE_TEXT}),
        "scripts/draft.ts": componentModule("Draft"),
        "scripts/draftSystem.ts": systemModule("DraftSystem", PRIVATE_TEXT),
        "backends/pixels/draftPass.ts": systemModule("DraftPass", PRIVATE_TEXT),
    }),
};

export function bookProject(manifest: object = BOOK_MANIFEST): ProjectFixture {
    return new ProjectFixture(BOOK_FILES, manifest);
}
