export interface CliStep {
    readonly args: readonly string[];
    readonly exitCode: number;
    readonly shows: readonly string[];
}

export interface FileChange {
    readonly file: string;
    readonly added: string;
}

export interface CliJob {
    readonly name: string;
    readonly brokenBy?: FileChange;
    readonly steps: readonly CliStep[];
}

export interface CliJobProjects {
    readonly marble: string;
    readonly demo2d: string;
}

const PASSED = 0;
const FAILED = 1;
const MISUSED = 2;
const WALL_ROW = "4,5:6,5";

function passes(args: readonly string[], ...shows: readonly string[]): CliStep {
    return {args, exitCode: PASSED, shows};
}

function fails(args: readonly string[], ...shows: readonly string[]): CliStep {
    return {args, exitCode: FAILED, shows};
}

function isRefused(args: readonly string[], ...shows: readonly string[]): CliStep {
    return {args, exitCode: MISUSED, shows};
}

export function typicalCliJobs({marble, demo2d}: CliJobProjects): readonly CliJob[] {
    const marbleProject = ["--project", marble], demo2dProject = ["--project", demo2d];
    const level = `${marble}/scenes/level1.scene.json`, config = `${marble}/assets/config.asset.json`;
    const mainScene = `${demo2d}/scenes/main.scene.json`, cave = `${demo2d}/scenes/cave.scene.json`;
    const movement = `${demo2d}/blueprints/playerMovement.blueprint.json`;
    return [
        {
            name: "generate the first time, then again",
            steps: [
                passes(["generate", ...marbleProject], "wrote"),
                passes(["generate", ...demo2dProject], "wrote"),
                passes(["generate", ...marbleProject], "up to date"),
            ],
        },
        {
            name: "find out what is in a project",
            steps: [
                passes(["help"], "inspect", "data", "world"),
                passes(["inspect", "project", ...marbleProject], "level24", "assets/config.asset.json"),
                passes(["inspect", "systems", ...marbleProject], "RenderingSystemGroup"),
            ],
        },
        {
            name: "find an object in a scene and change one value",
            steps: [
                passes(["inspect", "scene", level], "19 marble", "railNear"),
                isRefused(["inspect", "scene", level, "marbel"], "marble"),
                passes(["inspect", "scene", level, "marble"], "[-4.2,0.6,-4.2]"),
                isRefused(["data", "set", level, "marble", "LocalPosition.x", "3"], "xyz"),
                isRefused(["data", "set", level, "marble", "LocalPosition.xyz", "3"], "LocalPosition.xyz"),
                passes(["data", "set", level, "marble", "LocalPosition.xyz", "[3,1,2]"], "[3,1,2]", "was [-4.2,0.6,-4.2]"),
            ],
        },
        {
            name: "add an object with components",
            steps: [
                passes(["inspect", "schemas", ...demo2dProject], "UiText"),
                isRefused(["data", "create-entity", mainScene, "Lamp", "--components", '{"SpriteRenderer":{}}'], "Sprite"),
                isRefused(["data", "create-entity", mainScene, "Lamp", "--components", '{"UiText":{"txt":"hi"}}'], "text"),
                passes(["data", "create-entity", mainScene, "Lamp", "--components", '{"UiText":{"text":"hi"},"LocalPosition":{"xyz":[3,1,0]}}'], "Lamp"),
            ],
        },
        {
            name: "learn the fields of two component types",
            steps: [
                passes(["inspect", "schemas", ...marbleProject], "PhysicsBody", "Camera"),
                isRefused(["inspect", "schemas", "RigidBody", "Camera", ...marbleProject], "PhysicsBody", "nearPlaneDistance"),
                passes(["inspect", "schemas", "PhysicsBody", ...marbleProject], "linearDampingPerSecond"),
            ],
        },
        {
            name: "change one number deep in a data asset",
            steps: [
                isRefused(["data", "set", config, "jumpPads.hight", "2"], "jumpPads"),
                passes(["inspect", "asset", config, "--find", "apex"], "jumpPads.apexUnits: 1.8"),
                isRefused(["data", "set", config, "jumpPads.apexUnits", "high"], "jumpPads.apexUnits"),
                passes(["data", "set", config, "jumpPads.apexUnits", "2"], "was 1.8"),
            ],
        },
        {
            name: "look through a whole data asset",
            steps: [passes(["inspect", "asset", config], "jumpPads", "--full")],
        },
        {
            name: "look at a running world",
            steps: [
                passes(["world", "start", ...demo2dProject], "started the world"),
                passes(["world", "entities", ...demo2dProject], "cross1"),
                isRefused(["world", "get", "cros1", ...demo2dProject], "cross1"),
                passes(["world", "get", "cross1", ...demo2dProject], "cross1"),
                passes(["world", "step", "3", ...demo2dProject], "stepped 3"),
                passes(["world", "get", "cross1", "LocalPosition.xyz", ...demo2dProject], "LocalPosition.xyz"),
                passes(["world", "set", "cross1", "LocalPosition.xyz", "[1,1,0]", ...demo2dProject], "[1,1,0]"),
                passes(["world", "status", ...demo2dProject], "paused"),
                passes(["world", "start", ...demo2dProject], "already runs"),
                passes(["world", "stop", ...demo2dProject], "stopped"),
                fails(["world", "status", ...demo2dProject], "jsengine world start"),
            ],
        },
        {
            name: "paint a few tiles",
            steps: [
                passes(["inspect", "scene", cave, "--find", "TileMap"], "3 rock"),
                isRefused(["data", "paint", cave, "rock", WALL_ROW, "stone"], "# rock"),
                passes(["data", "paint", cave, "rock", WALL_ROW, "#"], "painted"),
                passes(["inspect", "scene", cave, "rock", "TileMap.areas.0.rows.4-6"], "5:"),
            ],
        },
        {
            name: "change a blueprint",
            steps: [
                passes(["inspect", "blueprint", movement], "upStep input.actionStep"),
                fails(["data", "set", movement, "upStep.action", "movePlayerUpp"], "movePlayerUp", "as it was before"),
                passes(["data", "set", movement, "upStep.action", "movePlayerDown"], "was \"movePlayerUp\""),
            ],
        },
        {
            name: "find out why a build fails: a missing import",
            brokenBy: {file: `${demo2d}/scripts/color.ts`, added: '\nimport {nothing} from "./missing";\nexport const broken: number = nothing("x");\n'},
            steps: [
                passes(["generate", ...demo2dProject]),
                fails(["build", "--target", "terminal", ...demo2dProject], "scripts/color.ts", "./missing"),
                fails(["build", "--target", "web", ...demo2dProject], "./missing"),
                fails(["world", "start", ...demo2dProject], "scripts/color.ts:15", "./missing"),
                fails(["inspect", "systems", ...demo2dProject], "./missing"),
            ],
        },
        {
            name: "find out why a game does not start: an error while it loads",
            brokenBy: {file: `${demo2d}/scripts/color.ts`, added: '\nthrow new Error("no colours today");\n'},
            steps: [
                fails(["world", "start", ...demo2dProject], "no colours today"),
                fails(["inspect", "systems", ...demo2dProject], "no colours today", "scripts/color.ts:15"),
            ],
        },
        {
            name: "build for every target",
            steps: [
                passes(["build", "--target", "terminal", ...demo2dProject], "features OK"),
                passes(["build", "--target", "web", ...demo2dProject], "first load", "features OK"),
                passes(["build", "--target", "editor", ...demo2dProject], "built"),
            ],
        },
    ];
}
