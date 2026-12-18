import {join} from "path";
import {App} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {LaunchParameters} from "../../src/engine/project";
import {UiHost} from "../../src/engine/ui";
import {installDefaultUiFontText} from "../../src/engine/ui/font";
import {MemoryUiHost} from "../../src/engine/testing";
import {installPixelsBackend} from "../../src/backends/pixels";
import {RGBA_BYTES_PER_PIXEL} from "../../src/backends/pixels/pixelFrame";
import type {PixelFrame} from "../../src/backends/pixels/pixelFrame";
import type {PixelPresenter, PixelPresenterSize} from "../../src/backends/pixels/pixelPresenter";
import {nodePlatform} from "../../src/hosts/terminal/nodePlatform";
import {provideProjectWorldHost} from "../../src/editor/model/providedProjectWorldHost";
import {PROJECT_QUERY_PARAMETER} from "../../src/editor/project/projectServerApi";
import {createTerminalProjectServer, terminalProjectWorldHost} from "../../src/toolchain/launch/terminalEditorHost";
import {editorAppFolder} from "../../src/toolchain/projectSites";

const GENERATED_FOLDER = "generated";
const NO_BYTES = 0;

export class CopyingPixelPresenter implements PixelPresenter {
    public presentedBytes = NO_BYTES;
    public presentedFrames = 0;
    private copy = new Uint8ClampedArray(0);

    public constructor(private readonly sizePx: PixelPresenterSize) {
    }

    public size(): PixelPresenterSize {
        return this.sizePx;
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: PixelFrame): void {
        if (this.copy.length !== frame.rgba.length) this.copy = new Uint8ClampedArray(frame.rgba.length);
        this.copy.set(frame.rgba);
        const area = frame.changedArea;
        this.presentedBytes += area === undefined ? frame.rgba.length : (area.right - area.left) * (area.bottom - area.top) * RGBA_BYTES_PER_PIXEL;
        this.presentedFrames++;
    }
}

export interface BootedEditor {
    readonly world: World;
    readonly presenter: CopyingPixelPresenter;
}

export async function bootEditor(size: PixelPresenterSize, projectPath: string): Promise<BootedEditor> {
    const generated = join(editorAppFolder(), GENERATED_FOLDER);
    const {startProject} = require(join(generated, "game"));
    const {generatedPixelsSchemas} = require(join(generated, "schemas.pixels"));
    const {generatedPixelsPasses, generatedPixelsSystems} = require(join(generated, "systems.pixels"));
    provideProjectWorldHost(terminalProjectWorldHost(createTerminalProjectServer()));
    const presenter = new CopyingPixelPresenter(size);
    const world = new App({platform: nodePlatform()}).createDebugWorld();
    world.resources.insert(new UiHost(new MemoryUiHost()));
    world.resources.insert(new LaunchParameters(new Map([[PROJECT_QUERY_PARAMETER, projectPath]])));
    installPixelsBackend(world, presenter, generatedPixelsPasses);
    installDefaultUiFontText(world);
    await startProject(world, {directory: editorAppFolder(), backendSystems: generatedPixelsSystems, hostSchemas: generatedPixelsSchemas});
    return {world, presenter};
}
