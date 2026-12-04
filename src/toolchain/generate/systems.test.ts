import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join, resolve} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import type {GeneratedSource, GeneratorOutput} from "./generatedHeader";
import {isInside} from "./projectSources";
import {generateProjectSystems, SYSTEMS_GENERATED_HEADER} from "./systems";
import type {GenerateProjectSystemsOptions} from "./systems";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene/sceneDocument";
import {SCRIPT_EXTENSION, scriptTemplate} from "../../editor/model/projectTemplates";
import {CliError} from "../cliArguments";
import {linkEnginePackages} from "../enginePackageLinks";
import {GENERATED_PROJECT_SYSTEMS_EXPORT, GENERATED_SYSTEMS_EXPORT} from "../projectLayout";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const LINE_BREAK = "\r\n";
const INSIDE_REPO_FIXTURE_PREFIX = join(__dirname, "fixture-");
const OUTSIDE_REPO_FIXTURE_PREFIX = join(tmpdir(), "jsengine-systems-");
const ENTRY_PREFIX = "    ";
const SHARED_LIST = "generated/systems.ts";
const CELLS_LIST = "generated/systems.cells.ts";
const PIXELS_LIST = "generated/systems.pixels.ts";
const GPU_LIST = "generated/systems.gpu.ts";
const NO_LIST_CHOICES: Omit<GenerateProjectSystemsOptions, "repoRoot"> = {};
const NOT_FOUND = -1;
const LIST_END = "];";
const EMPTY_LIST_END = "[];";
const PROJECT_SYSTEMS_SPREAD = `...${GENERATED_PROJECT_SYSTEMS_EXPORT}`;

type FixtureFiles = Readonly<Record<string, string>>;

function generateFixture(files: FixtureFiles, folderPrefix = OUTSIDE_REPO_FIXTURE_PREFIX, choices = NO_LIST_CHOICES): GeneratorOutput {
    const projectFolder = mkdtempSync(folderPrefix);
    try {
        if (!isInside(REPO_ROOT, projectFolder)) linkEnginePackages(projectFolder);
        for (const [path, text] of Object.entries(files)) {
            const target = join(projectFolder, path);
            mkdirSync(dirname(target), {recursive: true});
            writeFileSync(target, text);
        }
        return generateProjectSystems(projectFolder, {repoRoot: REPO_ROOT, ...choices});
    } finally {
        rmSync(projectFolder, {recursive: true, force: true});
    }
}

function sourceOf(output: GeneratorOutput, file: string): string {
    const generated = output.sources.find((source: GeneratedSource) => source.file === file);
    if (generated === undefined) throw new Error(`the generator wrote no ${file}`);
    return generated.source;
}

function entryText(line: string): string {
    return line.trim().replace(/,$/, "");
}

function entriesOf(output: GeneratorOutput, file: string): string[] {
    return sourceOf(output, file).split(LINE_BREAK).filter(line => line.startsWith(ENTRY_PREFIX)).map(entryText);
}

function sharedFileEntriesOf(output: GeneratorOutput, exportName: string): string[] {
    const lines = sourceOf(output, SHARED_LIST).split(LINE_BREAK);
    const declaration = lines.findIndex(line => line.startsWith(`export const ${exportName}:`));
    if (declaration === NOT_FOUND) throw new Error(`${SHARED_LIST} declares no ${exportName}`);
    if (lines[declaration].endsWith(EMPTY_LIST_END)) return [];
    return lines.slice(declaration + 1, lines.indexOf(LIST_END, declaration)).map(entryText);
}

function projectEntriesOf(output: GeneratorOutput): string[] {
    return sharedFileEntriesOf(output, GENERATED_PROJECT_SYSTEMS_EXPORT);
}

function sharedEntriesOf(output: GeneratorOutput): string[] {
    return sharedFileEntriesOf(output, GENERATED_SYSTEMS_EXPORT);
}

const DISCOVERY_FIXTURE: FixtureFiles = {
    "game.ts": `
import {System, SystemGroup} from "@jsengine/engine/core";

export class MoveSystem extends System {
}

export class CombatGroup extends SystemGroup {
}

export abstract class BaseSystem extends System {
}

export class DerivedSystem extends BaseSystem {
}

class HiddenSystem extends System {
}

export class NotASystem {
}

export class NeedsArguments extends System {
    public constructor(public readonly speed: number) {
        super();
    }
}

export class OptionalArguments extends System {
    public constructor(public readonly speed = 1) {
        super();
    }
}

export {HiddenSystem as ShownSystem};
`,
    "ai/brain.ts": `
import {System} from "@jsengine/engine/core";

export class BrainSystem extends System {
}
`,
    "defaults.ts": `
import {System} from "@jsengine/engine/core";

export default class DefaultSystem extends System {
}
`,
    "game.test.ts": `
import {System} from "@jsengine/engine/core";

export class TestSystem extends System {
}
`,
    "backend/cells/cellsControls.ts": `
import {System} from "@jsengine/engine/core";

export class CellsControlsSystem extends System {
}
`,
    "backend/gpu/shaders/shaderSystem.ts": `
import {System} from "@jsengine/engine/core";

export class ShaderSystem extends System {
}
`,
    "backend/gpu/controls.ts": `
import {System} from "@jsengine/engine/core";

export class GpuControlsSystem extends System {
}
`,
    "backend/vulkan/vulkanSystem.ts": `
import {System} from "@jsengine/engine/core";

export class VulkanSystem extends System {
}

export class OtherVulkanSystem extends System {
}
`,
    "backend/loose.ts": `
import {System} from "@jsengine/engine/core";

export class LooseSystem extends System {
}
`,
};

describe("generateProjectSystems discovery", () => {
    const discovery = () => generateFixture(DISCOVERY_FIXTURE);

    test("finds the system in the editor's Create Script template without warnings", () => {
        const template = scriptTemplate("Spinner");
        const output = generateFixture({[`scripts/${template.fileStem}${SCRIPT_EXTENSION}`]: template.text});
        expect(projectEntriesOf(output)).toEqual([template.systemName]);
        expect(output.warnings).toEqual([]);
    });

    test("lists exported, non-abstract systems and groups by file path then class name, skipping tests", () => {
        expect(projectEntriesOf(discovery())).toEqual([
            "BrainSystem",
            "CombatGroup",
            "DerivedSystem",
            "ShownSystem",
            "MoveSystem",
            "OptionalArguments",
        ]);
    });

    test("puts systems under backend/<kind>/ in that backend's list, nested folders included, and none in the shared list", () => {
        const output = discovery();
        expect(entriesOf(output, CELLS_LIST)).toEqual(["CellsControlsSystem"]);
        expect(entriesOf(output, PIXELS_LIST)).toEqual([]);
        expect(entriesOf(output, GPU_LIST)).toEqual(["GpuControlsSystem", "ShaderSystem"]);
    });

    test("warns about default exports, constructor arguments and systems outside the backend folders, once per place", () => {
        expect(discovery().warnings).toEqual([
            "backend/loose.ts is outside the render backend folders, so its systems are left out; put backend code in backend/cells/, backend/pixels/, backend/gpu/",
            "backend/vulkan/ is outside the render backend folders, so its systems are left out; put backend code in backend/cells/, backend/pixels/, backend/gpu/",
            "DefaultSystem: default-exported systems are skipped; export it by name (defaults.ts)",
            "NeedsArguments takes constructor arguments, so the system list cannot create it; give it a constructor without parameters (game.ts)",
        ]);
    });

    test("leaves out excluded class names and warns about an excluded name that matches no system", () => {
        const output = generateFixture(DISCOVERY_FIXTURE, OUTSIDE_REPO_FIXTURE_PREFIX, {exclude: ["MoveSystem", "ShaderSystem", "Renamed"]});
        expect(projectEntriesOf(output).includes("MoveSystem")).toBe(false);
        expect(entriesOf(output, GPU_LIST)).toEqual(["GpuControlsSystem"]);
        expect(output.warnings.includes(`systems.exclude: "Renamed" matches no system; remove it from jsengine.project.json`)).toBe(true);
        expect(output.warnings.some(warning => warning.includes(`"MoveSystem"`) || warning.includes(`"ShaderSystem"`))).toBe(false);
    });

    test("warns about an empty subclass of an engine system and still lists it, pointing at systems.include or at the component that brings the base", () => {
        const output = generateFixture({
            "scripts/motion.ts": `import {MotionSystem} from "@jsengine/engine/motion";\nexport class GameMotionSystem extends MotionSystem {\n}\n`,
            "scripts/camera.ts": `import {PanCameraSystem} from "@jsengine/engine/cameraControllers/2d";\nexport class GamePanCameraSystem extends PanCameraSystem {\n}\n`,
            "scripts/tuned.ts": `import {MotionSystem} from "@jsengine/engine/motion";\nexport class TunedMotionSystem extends MotionSystem {\n    public readonly tuned = true;\n}\n`,
            "scripts/grouped.ts": `import {SystemGroup} from "@jsengine/engine/core";\nexport class GameGroup extends SystemGroup {\n}\n`,
            "scripts/twice.ts": `import {GameMotionSystem} from "./motion";\nexport class TwiceRemovedMotionSystem extends GameMotionSystem {\n}\n`,
        });
        expect(projectEntriesOf(output)).toEqual(["GamePanCameraSystem", "GameGroup", "GameMotionSystem", "TunedMotionSystem", "TwiceRemovedMotionSystem"]);
        expect(output.warnings).toEqual([
            "GamePanCameraSystem is an empty subclass of PanCameraSystem, which arrives with its component (PanCamera); delete it (scripts/camera.ts)",
            `GameMotionSystem is an empty subclass of MotionSystem; add "MotionSystem" to systems.include in jsengine.project.json and delete it (scripts/motion.ts)`,
        ]);
    });

    test("aliases a class name that collides with another file's", () => {
        const output = generateFixture({
            "a.ts": `import {System} from "@jsengine/engine/core";\nexport class TickSystem extends System {\n}\n`,
            "b.ts": `import {System} from "@jsengine/engine/core";\nexport class TickSystem extends System {\n}\n`,
        });
        expect(sourceOf(output, SHARED_LIST).split(LINE_BREAK).slice(1, 4)).toEqual([
            `import type {System, SystemCtor} from "@jsengine/engine/core";`,
            `import {TickSystem} from "../a";`,
            `import {TickSystem as TickSystem_2} from "../b";`,
        ]);
        expect(projectEntriesOf(output)).toEqual(["TickSystem", "TickSystem_2"]);
    });
});

describe("generateProjectSystems output", () => {
    test("writes one list per backend beside the shared one, each starting with the header, in CRLF", () => {
        const output = generateFixture({"game.ts": `import {System} from "@jsengine/engine/core";\nexport class MoveSystem extends System {\n}\n`});
        expect(output.sources.map(source => source.file)).toEqual([SHARED_LIST, CELLS_LIST, PIXELS_LIST, GPU_LIST]);
        for (const {source} of output.sources) {
            expect(source.startsWith(SYSTEMS_GENERATED_HEADER + LINE_BREAK)).toBe(true);
            expect(source.endsWith(LINE_BREAK)).toBe(true);
            expect(source.split(LINE_BREAK).some(line => line.includes("\n") || line.includes("\r"))).toBe(false);
        }
        expect(sourceOf(output, SHARED_LIST).split(LINE_BREAK).slice(1)).toEqual([
            `import type {System, SystemCtor} from "@jsengine/engine/core";`,
            `import {MoveSystem} from "../game";`,
            "",
            "export const generatedProjectSystems: readonly SystemCtor<System>[] = [",
            "    MoveSystem,",
            "];",
            "",
            "export const generatedSystems: readonly SystemCtor<System>[] = [",
            "    ...generatedProjectSystems,",
            "];",
            "",
        ]);
    });

    test("spreads the engine system lists the project reaches ahead of the project's own list in the shared list only", () => {
        const output = generateFixture({
            "game.ts": `import {System} from "@jsengine/engine/core";\nexport class MoveSystem extends System {\n}\n`,
            "scenes/main.scene.json": JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
                {id: 1, name: "ball", enabled: true, components: {SphereCollider: {}}},
                {id: 2, name: "button", enabled: true, components: {UiInteractable: {}}},
            ]}),
        });
        expect(sourceOf(output, SHARED_LIST).split(LINE_BREAK).slice(1)).toEqual([
            `import type {System, SystemCtor} from "@jsengine/engine/core";`,
            `import {MoveSystem} from "../game";`,
            `import {PHYSICS_SYSTEMS} from "@jsengine/engine/physics";`,
            `import {UI_INPUT_SYSTEMS} from "@jsengine/engine/ui";`,
            "",
            "export const generatedProjectSystems: readonly SystemCtor<System>[] = [",
            "    MoveSystem,",
            "];",
            "",
            "export const generatedSystems: readonly SystemCtor<System>[] = [",
            "    ...PHYSICS_SYSTEMS,",
            "    ...UI_INPUT_SYSTEMS,",
            "    ...generatedProjectSystems,",
            "];",
            "",
        ]);
        const engineListNames = ["PHYSICS_SYSTEMS", "UI_INPUT_SYSTEMS"];
        expect([CELLS_LIST, PIXELS_LIST, GPU_LIST].filter(file => engineListNames.some(name => sourceOf(output, file).includes(name)))).toEqual([]);
    });

    test("writes an empty list for a backend without systems", () => {
        expect(sourceOf(generateFixture({"empty.ts": "export const NOTHING = 0;\n"}), PIXELS_LIST).split(LINE_BREAK).slice(1)).toEqual([
            `import type {System, SystemCtor} from "@jsengine/engine/core";`,
            `import type {RenderPassCtor} from "@jsengine/engine/rendering";`,
            "",
            "export const generatedPixelsSystems: readonly SystemCtor<System>[] = [];",
            "",
            "export const generatedPixelsPasses: readonly RenderPassCtor[] = [];",
            "",
        ]);
    });

    test("imports the engine through @jsengine/ when the project is inside the repo too", () => {
        const output = generateFixture({"inside.ts": `import {System} from "@jsengine/engine/core";\nexport class InsideSystem extends System {\n}\n`}, INSIDE_REPO_FIXTURE_PREFIX);
        expect(sourceOf(output, SHARED_LIST).split(LINE_BREAK).slice(1, 3)).toEqual([
            `import type {System, SystemCtor} from "@jsengine/engine/core";`,
            `import {InsideSystem} from "../inside";`,
        ]);
    });

    test("lists included engine systems by name after the engine lists the project reaches and before its own systems", () => {
        const output = generateFixture({
            "game.ts": `import {System} from "@jsengine/engine/core";\nexport class MoveSystem extends System {\n}\n`,
            "scenes/main.scene.json": JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
                {id: 1, name: "ball", enabled: true, components: {SphereCollider: {}}},
            ]}),
        }, OUTSIDE_REPO_FIXTURE_PREFIX, {include: ["MotionSystem", "LifetimeSystem", "MotionSystem"]});
        expect(sharedEntriesOf(output)).toEqual(["...PHYSICS_SYSTEMS", "LifetimeSystem", "MotionSystem", PROJECT_SYSTEMS_SPREAD]);
        expect(projectEntriesOf(output)).toEqual(["MoveSystem"]);
        expect(sourceOf(output, SHARED_LIST).includes(`import {LifetimeSystem, MotionSystem} from "@jsengine/engine/motion";`)).toBe(true);
        expect([CELLS_LIST, PIXELS_LIST, GPU_LIST].filter(file => sourceOf(output, file).includes("MotionSystem"))).toEqual([]);
        expect(output.warnings).toEqual([]);
    });

    test("an included name that is no exported engine system fails generation, naming it and its close matches", () => {
        let failure: unknown;
        try {
            generateFixture({"empty.ts": "export const NOTHING = 0;\n"}, OUTSIDE_REPO_FIXTURE_PREFIX, {include: ["MotionSytem", "Nonsense", "SystemGroup"]});
        } catch (error) {
            failure = error;
        }
        expect(failure instanceof CliError).toBe(true);
        if (failure instanceof CliError) {
            expect(failure.message).toBe("jsengine.project.json names unknown engine systems under systems.include");
            expect(failure.details).toEqual([
                `systems.include: "MotionSytem" is not an exported, non-abstract engine system; close matches: MotionSystem`,
                `systems.include: "Nonsense" is not an exported, non-abstract engine system; no engine system has a close name`,
                `systems.include: "SystemGroup" is not an exported, non-abstract engine system; close matches: QuitSystemGroup, PhysicsSystemGroup, UiInputSystemGroup`,
            ]);
        }
    });

    test("including a system a reached component already brings lists it once and warns that the include is redundant", () => {
        const output = generateFixture({
            "scenes/main.scene.json": JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
                {id: 1, name: "camera", enabled: true, components: {Camera: {}, PanCamera: {}}},
            ]}),
        }, OUTSIDE_REPO_FIXTURE_PREFIX, {include: ["PanCameraSystem"]});
        expect(sharedEntriesOf(output)).toEqual(["...PAN_CAMERA_SYSTEMS", PROJECT_SYSTEMS_SPREAD]);
        expect(output.warnings).toEqual([
            `systems.include: "PanCameraSystem" is redundant: the project already gets it with PAN_CAMERA_SYSTEMS (brought by PanCamera); remove it from jsengine.project.json`,
        ]);
    });

    test("including a component-owned system the project does not reach lists it on its own without a warning", () => {
        const output = generateFixture({"empty.ts": "export const NOTHING = 0;\n"}, OUTSIDE_REPO_FIXTURE_PREFIX, {include: ["PanCameraSystem"]});
        expect(sharedEntriesOf(output)).toEqual(["PanCameraSystem", PROJECT_SYSTEMS_SPREAD]);
        expect(projectEntriesOf(output)).toEqual([]);
        expect(output.warnings).toEqual([]);
    });

    test("is deterministic", () => {
        expect(generateFixture(DISCOVERY_FIXTURE).sources).toEqual(generateFixture(DISCOVERY_FIXTURE).sources);
    });
});
