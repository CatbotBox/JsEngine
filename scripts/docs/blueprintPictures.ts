import {readdirSync, readFileSync} from "fs";
import {join} from "path";
import type {PixelFrame, PixelPresenterSize} from "../../src/backends/pixels";
import {RGBA_BYTES_PER_PIXEL} from "../../src/backends/pixels/pixelFrame";
import {openFakeWorkspace} from "../../src/editor/app/scripts/appTestWorkspace";
import {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {boundsOf} from "../../src/editor/model/blueprints";
import type {BlueprintCanvasController, BlueprintRect} from "../../src/editor/model/blueprints";
import {FakeInspectedWorld} from "../../src/editor/model/fakeInspectedWorld";
import {MemoryProjectTree} from "../../src/editor/model/memoryProjectTree";
import {VISITOR} from "../../src/editor/model/projectSharingAccess";
import {BLUEPRINT_REPORT_OP} from "../../src/editor/desktop/toolchainServerProtocol";
import {WarmToolchain} from "../../src/toolchain/serve/warmToolchain";
import {DOCS_FOLDER, runExampleOnPixels} from "./exampleRun";
import type {PixelExampleRun} from "./exampleRun";

export interface BlueprintPicture {
    readonly name: string;
    readonly blueprint: string;
    readonly nodes: readonly string[];
}

export interface DrawnPicture {
    readonly picture: BlueprintPicture;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly rgba: Uint8Array;
}

export const BLUEPRINT_EXAMPLE = join("examples", "first-game-blueprints");
export const BLUEPRINTS_FOLDER = "blueprints";

export const BLUEPRINT_PICTURES: readonly BlueprintPicture[] = [
    {name: "quit", blueprint: "quit", nodes: ["pressed", "quit"]},
    {name: "movement-distance", blueprint: "playerMovement", nodes: ["speed", "seconds", "distance"]},
    {name: "movement-direction", blueprint: "playerMovement", nodes: ["sideways", "upDown", "stepX", "stepY"]},
    {name: "movement-move", blueprint: "playerMovement", nodes: ["tick", "step", "move"]},
    {name: "coin-places", blueprint: "coin", nodes: ["player", "playerPlace", "ownPlace"]},
    {name: "coin-near", blueprint: "coin", nodes: ["tick", "distance", "isNear", "isTouched"]},
    {name: "coin-score", blueprint: "coin", nodes: ["touched", "value", "score"]},
    {name: "coin-jump", blueprint: "coin", nodes: ["randomX", "randomY", "place", "jump"]},
    {name: "score-words", blueprint: "scoreText", nodes: ["points", "text"]},
    {name: "score-shown", blueprint: "scoreText", nodes: ["changed", "show"]},
];

const EDITOR_APP = join("..", "src", "editor", "app");
const EDITOR_SIZE: PixelPresenterSize = {widthPx: 3600, heightPx: 1600};
const UI_UNIT_PX = {width: 8, height: 16};
const MARGIN_PX = 16;
const TICKS_PER_LOOK = 2;
const LOOKS_AT_MOST = 400;
const LOOKS_TO_DRAW = 3;
const PROJECT_NAME = "Your first game";
const NOT_USED = (): Promise<never> => Promise.reject(new Error("drawing blueprints needs only their reports"));

class DrawingEditor {
    private readonly project: EditorAppProject;

    private constructor(private readonly run: PixelExampleRun) {
        this.project = run.world.resources.getOrCreate(EditorAppProject);
    }

    public static async open(projectFolder: string): Promise<DrawingEditor> {
        const editor = new DrawingEditor(await runExampleOnPixels(EDITOR_APP, EDITOR_SIZE)), files = new MemoryProjectTree(), toolchain = new WarmToolchain();
        await editor.until("its start screen", () => editor.project.start !== undefined);
        for (const file of readdirSync(join(projectFolder, BLUEPRINTS_FOLDER))) await files.write(`${BLUEPRINTS_FOLDER}/${file}`, readFileSync(join(projectFolder, BLUEPRINTS_FOLDER, file), "utf8"));
        openFakeWorkspace(editor.project, new FakeInspectedWorld().client, files).services = {
            path: projectFolder, name: PROJECT_NAME, buildUnavailableReason: undefined, sharing: VISITOR, exportZip: () => Promise.resolve(new Uint8Array(0)),
        generate: NOT_USED, targetReport: NOT_USED, packageProject: NOT_USED, editorSettings: NOT_USED, updateEditorSettings: NOT_USED,
            blueprintReport: request => Promise.resolve(toolchain.blueprintReport({op: BLUEPRINT_REPORT_OP, project: projectFolder, ...request})),
        };
        await editor.project.start!.open(projectFolder, {open: path => Promise.resolve({kind: "opened", path, name: PROJECT_NAME})});
        await editor.until("no start screen", () => editor.project.start?.screenShown === false);
        await editor.until("its blueprint view", () => editor.project.blueprints.editors() !== undefined);
        return editor;
    }

    private async look(): Promise<void> {
        this.run.runTicks(TICKS_PER_LOOK);
        await new Promise(resolve => setTimeout(resolve));
    }

    private async until(what: string, isThere: () => boolean): Promise<void> {
        for (let look = 0; look < LOOKS_AT_MOST; look++) {
            if (isThere()) return;
            await this.look();
        }
        throw new Error(`the editor did not show ${what}`);
    }

    private async canvasOf(blueprint: string): Promise<BlueprintCanvasController> {
        const {blueprints} = this.project, path = `${BLUEPRINTS_FOLDER}/${blueprint}.blueprint.json`;
        blueprints.open(path);
        await this.until(path, () => blueprints.active?.path === path && blueprints.canvas()?.editor.report !== undefined && blueprints.placed.has(blueprints.canvas()!));
        const canvas = blueprints.canvas()!, problems = canvas.editor.report!.problems;
        if (problems.length > 0) throw new Error(`${path}: ${problems.map(({message}) => message).join("; ")}`);
        return canvas;
    }

    public async draw(picture: BlueprintPicture): Promise<DrawnPicture> {
        const canvas = await this.canvasOf(picture.blueprint), area = areaOf(canvas, picture);
        canvas.view.setOrigin({x: area.x, y: area.y});
        for (let look = 0; look < LOOKS_TO_DRAW; look++) await this.look();
        const {left, top} = this.project.blueprints.placement.box!;
        return {picture, ...cutOut(this.run.lastFrame()!, {...area, x: Math.ceil(left * UI_UNIT_PX.width), y: Math.ceil(top * UI_UNIT_PX.height)})};
    }
}

function areaOf(canvas: BlueprintCanvasController, {name, nodes}: BlueprintPicture): BlueprintRect {
    const layout = canvas.editor.layout!, shown = nodes.map(id => layout.byId.get(id)?.rect);
    const missing = nodes.filter((_, index) => shown[index] === undefined);
    if (missing.length > 0) throw new Error(`the picture ${name} names nodes its blueprint does not have: ${missing.join(", ")}`);
    const {x, y, width, height} = boundsOf(shown.flatMap(rect => rect ?? []))!;
    const area = {x: x - MARGIN_PX, y: y - MARGIN_PX, width: Math.ceil(width) + 2 * MARGIN_PX, height: Math.ceil(height) + 2 * MARGIN_PX};
    const strangers = layout.nodes.filter(({id, rect}) => !nodes.includes(id) && rect.x < area.x + area.width && area.x < rect.x + rect.width && rect.y < area.y + area.height && area.y < rect.y + rect.height);
    if (strangers.length > 0) throw new Error(`the picture ${name} would also show ${strangers.map(({id}) => id).join(", ")}; move them away or name them`);
    return area;
}

function cutOut({rgba, widthPx}: PixelFrame, {x, y, width, height}: BlueprintRect): Pick<DrawnPicture, "widthPx" | "heightPx" | "rgba"> {
    const rowBytes = width * RGBA_BYTES_PER_PIXEL, cut = new Uint8Array(rowBytes * height);
    for (let row = 0; row < height; row++) {
        const start = ((y + row) * widthPx + x) * RGBA_BYTES_PER_PIXEL;
        cut.set(rgba.subarray(start, start + rowBytes), row * rowBytes);
    }
    return {widthPx: width, heightPx: height, rgba: cut};
}

export function blueprintPictureFile({name}: BlueprintPicture): string {
    return join(DOCS_FOLDER, "images", "blueprints", `${name}.png`);
}

export async function drawBlueprintPictures(): Promise<readonly DrawnPicture[]> {
    const editor = await DrawingEditor.open(join(DOCS_FOLDER, BLUEPRINT_EXAMPLE)), drawn: DrawnPicture[] = [];
    for (const picture of BLUEPRINT_PICTURES) drawn.push(await editor.draw(picture));
    return drawn;
}
