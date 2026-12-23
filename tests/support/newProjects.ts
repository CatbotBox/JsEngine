import {mkdtempSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {App} from "../../src/engine/core";
import type {DebugWorld} from "../../src/engine/core";
import {Input} from "../../src/engine/input";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {installCellsBackend} from "../../src/backends/cells/cellsBackend";
import type {StartedGame, StartProject} from "../../src/engine/project/startGameTypes";
import type {RenderPassCtor} from "../../src/engine/rendering/renderPasses";
import type {SchemaEntry} from "../../src/engine/scene/schemaEntries";
import type {System, SystemCtor} from "../../src/engine/core";
import {Ansi, AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {TerminalInput} from "../../src/hosts/terminalInput";
import type {NewProjectTemplate} from "../../src/editor/project/newProjectTemplates";
import {linkEnginePackages} from "../../src/toolchain/enginePackageLinks";
import {writeGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {ENGINE_KEEPING_PROGRAM_HOST} from "../../src/toolchain/testing/projectFixture";
import {TerminalScreen} from "./terminalScreen";
import {writeNewProject} from "../../src/toolchain/newProject/newProjectFolder";

const TERMINAL_SIZE = {columns: 80, rows: 24};
const FRAME_MS = 1000 / 60;
const HALF_BLOCKS = /[▀▄]/g;
const NO_MATCHES: readonly string[] = [];
export const KEY_RELEASE_DELAY_MS = 20;

export interface CreatedProject {
    readonly folder: string;
    readonly generateWarnings: readonly string[];
}

export interface RunningProject {
    readonly world: DebugWorld;
    readonly platform: MemoryPlatform;
    readonly started: StartedGame;
    feed(text: string): void;
    tick(): void;
    halfBlockCells(): number;
    screen(): string;
}

export function createProjectOutsideTheRepo(template: NewProjectTemplate, name: string): CreatedProject {
    const folder = mkdtempSync(join(tmpdir(), `jsengine-new-${template}-`));
    writeNewProject({folder, name, template});
    linkEnginePackages(folder);
    return {folder, generateWarnings: writeGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST).warnings};
}

export async function startProjectHeadless(folder: string): Promise<RunningProject> {
    const game = await import(join(folder, "generated", "game.ts")) as {startProject: StartProject};
    const systems = await import(join(folder, "generated", "systems.cells.ts")) as {generatedCellsSystems: readonly SystemCtor<System>[], generatedCellsPasses: readonly RenderPassCtor[]};
    const schemas = await import(join(folder, "generated", "schemas.cells.ts")) as {generatedCellsSchemas: readonly SchemaEntry[]};
    const platform = new MemoryPlatform({fileSource: nodePlatform().files});
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const world = new App({platform}).createDebugWorld();
    new TerminalInput({terminal, platform, sink: world.resources.getOrCreate(Input), mouse: false, keyReleaseDelayMs: KEY_RELEASE_DELAY_MS}).start();
    installCellsBackend(world, new AnsiCellPresenter(terminal), systems.generatedCellsPasses);
    const started = await game.startProject(world, {directory: folder, backendSystems: systems.generatedCellsSystems, hostSchemas: schemas.generatedCellsSchemas});
    await started.startSceneLoaded;
    return {
        world,
        platform,
        started,
        feed: text => terminal.feed(text),
        tick: () => world.step(FRAME_MS),
        halfBlockCells: () => (Ansi.strip(terminal.text()).match(HALF_BLOCKS) ?? NO_MATCHES).length,
        screen: () => {
            const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
            screen.write(terminal.text());
            return screen.text();
        },
    };
}
