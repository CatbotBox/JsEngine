import {mkdirSync, mkdtempSync, rmSync, symlinkSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {GENERATED_SCHEMAS_FILE} from "../projectLayout";
import {REPO_ROOT} from "../repoPaths";
import {ENGINE_KEEPING_PROGRAM_HOST, sourceOf, withProject, writeFileUnder} from "../testing/projectFixture";
import type {ProjectFiles} from "../testing/projectFixture";
import {ProjectSources} from "./projectSources";
import {GENERATED_HEADER, SCHEMAS_GENERATOR} from "./schemas";

const LINE_BREAK = "\r\n";
const UNLINKED_PROJECT_PREFIX = join(tmpdir(), "jsengine-schemas-");
const INDENT = "    ";
const ENTRY_END_PREFIX = `${INDENT}]`;
const NESTED_LINE_PREFIX = `${INDENT}${INDENT}`;
const EMPTY_FIELDS = "fields: []";
const ENTRY_PREFIX = "{kind: ";
const SHIP_SOURCE = 'import {Component} from "@jsengine/engine/core";\nexport class Ship extends Component {}\n';

interface GeneratedSchemas {
    readonly source: string;
    readonly warnings: readonly string[];
}

function generateFixture(files: ProjectFiles, manifest?: object): GeneratedSchemas {
    const output = withProject(files, project => SCHEMAS_GENERATOR.generate(project.sources()), manifest);
    return {source: sourceOf(output, GENERATED_SCHEMAS_FILE), warnings: output.warnings};
}

function isEntryEnd(line: string): boolean {
    return line.startsWith(ENTRY_END_PREFIX) && !line.startsWith(NESTED_LINE_PREFIX);
}

function registrationBlock(source: string, schemaName: string): string {
    const lines = source.split(LINE_BREAK);
    const start = lines.findIndex(line => line.includes(`ctor: ${schemaName}, name: ${JSON.stringify(schemaName)}, fields: `));
    if (start < 0) throw new Error(`no entry for ${schemaName} in:\n${source}`);
    if (lines[start].includes(EMPTY_FIELDS)) return lines[start].trim();
    const end = lines.findIndex((line, index) => index > start && isEntryEnd(line));
    return lines.slice(start, end + 1).map(line => line.trim()).join("\n");
}

function entryLines(source: string): string[] {
    return source.split(LINE_BREAK).filter(line => line.startsWith(INDENT + ENTRY_PREFIX)).map(line => line.trim());
}

function fieldLine(source: string, schemaName: string, key: string): string | undefined {
    const prefix = `{key: ${JSON.stringify(key)}, `;
    return registrationBlock(source, schemaName).split("\n").find(line => line.startsWith(prefix));
}

function fieldKeys(source: string, schemaName: string): string[] {
    const keyPattern = /^\{key: "([^"]+)"/;
    return registrationBlock(source, schemaName).split("\n").slice(1, -1)
        .map(line => keyPattern.exec(line)?.[1]).filter((key): key is string => key !== undefined);
}

const MAPPING_FIXTURE: ProjectFiles = {
    "mapping.ts": `
import {Component, NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Vec2, Vec3, Vec4} from "@jsengine/engine/math";
import type {Mesh} from "@jsengine/engine/rendering/3d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Color, TextColor} from "@jsengine/engine/rendering";
import type {ShaderSource} from "@jsengine/engine/rendering";
import type {SpriteAnimation} from "@jsengine/engine/animation";
import type {Int, PrefabAsset, Quat, TextLines} from "@jsengine/engine/scene";

export type Health = Int;
export type Speed = number;
export type Label = string;
export type Mode = "walk" | "run";
export const Phase = {Idle: "idle", Busy: "busy"} as const;
export type Phase = typeof Phase[keyof typeof Phase];
export enum Facing { North, South = 5 }
export enum Tone { Warm = "warm", Cool = "cool" }

export class GameSettings extends Resource {
    public volume = 1;
}

export class Mapping extends Component {
    public inferredNumber = 0;
    public annotatedNumber: number = 1;
    public flag = false;
    public title = "x";
    public optionalTitle: string | undefined = undefined;
    public optionalCount?: number;
    public nullableCount: number | null = null;
    public count: Int = 0;
    public nullableInt: Int | undefined = undefined;
    public color: Color = Color.BLACK;
    public inferredColor = Color.WHITE;
    public lines: TextLines = [];
    public textColor: TextColor = TextColor.DEFAULT;
    public inferredTextColor = TextColor.DEFAULT;
    public flat: Vec2 = Vec2.alloc();
    public position: Vec3 = Vec3.alloc();
    public inferredPosition = Vec3.alloc();
    public rotation: Vec4 = Vec4.alloc();
    public quat!: Quat;
    public target: Entity = NULL_ENTITY;
    public inferredTarget = NULL_ENTITY;
    public mode: Mode = "walk";
    public inlineMode: "a" | "b" = "a";
    public numericMode: 1 | 2 = 1;
    public phase: Phase = Phase.Idle;
    public facing = Facing.North;
    public tone: Tone = Tone.Warm;
    public mesh: Mesh | undefined = undefined;
    public sprite?: SpriteImage;
    public prefab: PrefabAsset | undefined = undefined;
    public shader: ShaderSource | undefined = undefined;
    public animation: SpriteAnimation | undefined = undefined;
    public settings: GameSettings | undefined = undefined;
    public health: Health = 1;
    public speed: Speed = 1;
    public label: Label = "";
    public numbers: number[] = [];
    public readonlyNames: readonly string[] = [];
    public healths: Array<Health> = [];
    public grid: Vec3[][] = [];
}
`,
};

const SKIPPING_FIXTURE: ProjectFiles = {
    "skips.ts": `
import {Component} from "@jsengine/engine/core";
import {TaskComponent} from "@jsengine/engine/tasks";

export class Skips extends Component {
    public kept = 0;
    private hidden = 0;
    protected guarded = 0;
    #secret = 0;
    public _internal = 0;
    public readonly fixed = 0;
    public static shared = 0;
    public callback = () => {};
    public handler: ((value: number) => void) | undefined = undefined;
    private backing = 0;

    public constructor(public fromConstructor: number = 0, private hiddenParameter = 0, public readonly fixedParameter = 0) {
        super();
    }

    public get value(): number {
        return this.backing;
    }

    public set value(value: number) {
        this.backing = value;
    }

    public get onlyGetter(): number {
        return 0;
    }

    public set onlySetter(value: number) {
        this.backing = value;
    }

    private get hiddenAccessor(): number {
        return 0;
    }

    private set hiddenAccessor(value: number) {
    }

    public method(): void {
    }
}

export abstract class AbstractBase extends Component {
    public baseValue = 0;
}

export class Derived extends AbstractBase {
    public ownValue = 0;
}

class NotExported extends Component {
    public value = 0;
}

export class NotASchema {
    public value = 0;
}

export class FetchTask extends TaskComponent<string> {
    public attempts = 0;

    public run(): Promise<string> {
        return Promise.resolve("fetched");
    }
}
`,
    "skips.test.ts": `
import {Component} from "@jsengine/engine/core";
export class FromTest extends Component {}
`,
    "generated/schemas.ts": `
import {Component} from "@jsengine/engine/core";
export class FromGenerated extends Component {}
`,
    ".jsengine/build/cached.ts": `
import {Component} from "@jsengine/engine/core";
export class FromBuild extends Component {}
`,
};

const REPEATED_STRUCT_FIXTURE: ProjectFiles = {
    "sounds.ts": `
import {Component} from "@jsengine/engine/core";

export class Range {
    public min = 0;
}

export class Sound {
    public pitch = new Range();
    public volume = new Range();
}

export class Once {
    public min = 0;
}

export class rangeFields extends Component {
    public shot = new Sound();
    public hits: Sound[] = [];
    public once = new Once();
}
`,
};

const STRUCT_FIXTURE: ProjectFiles = {
    "shapes/range.ts": `
export class Range {
    public min = 0;
    public max = 1;
}
`,
    "structs.ts": `
import {Component} from "@jsengine/engine/core";
import type {ComponentSchemaRegistry} from "@jsengine/engine/scene";
import {Range} from "./shapes/range";

export type Pair = [number, number];
export type Lookup = Map<string, number>;

export interface Tint {
    r: number;
    g: number;
}

export type Offset = {dx: number; dy: number};

class Hidden {
    public value = 0;
}

export class NeedsArguments {
    public constructor(public value: number) {
    }
}

export class TreeNode {
    public value = 0;
    public children: TreeNode[] = [];
}

export interface Frozen {
    readonly value: number;
}

export class Structs extends Component {
    public range = new Range();
    public tint: Tint = {r: 0, g: 0};
    public offset: Offset = {dx: 0, dy: 0};
    public inline: {x: number; y: number} = {x: 0, y: 0};
    public ranges: Range[] = [];
    public hidden = new Hidden();
    public needsArguments = new NeedsArguments(1);
    public frozen: Frozen = {value: 0};
    public tree = new TreeNode();
    public table = new Map<string, number>();
    public anything: any = undefined;
    public pair: [number, number] = [0, 0];
    public lookup: {[key: string]: number} = {};
    public maybeRange: Range | undefined = undefined;
    public optionalTint?: Tint;
    public nullOffset: Offset | null = null;
    public samples = new Float32Array(4);
    public registry!: ComponentSchemaRegistry;
    public namedPair: Pair = [0, 0];
    public namedLookup: Lookup = new Map();
}
`,
};

const READONLY_VECTOR_FIXTURE: ProjectFiles = {
    "anchored.ts": `
import {Component} from "@jsengine/engine/core";
import {Vec2, Vec3, Vec4} from "@jsengine/engine/math";
import type {Quat} from "@jsengine/engine/scene";

export interface Waypoint {
    readonly at: Vec3;
    readonly label: string;
}

export class Anchored extends Component {
    public readonly position = Vec3.alloc();
    public readonly flat: Vec2 = Vec2.alloc();
    public readonly rotation = Vec4.alloc(0, 0, 0, 1);
    public readonly quat: Quat = Vec4.alloc(0, 0, 0, 1);
    public readonly fixed = 0;
    public readonly names: string[] = [];
    public readonly maybePosition?: Vec3;
    public readonly nullablePosition: Vec3 | undefined = undefined;
    public waypoint: Waypoint = {at: Vec3.alloc(), label: ""};
    private readonly hidden = Vec3.alloc();
    public static readonly shared = Vec3.alloc();
}
`,
};

const LOOKALIKE_FIXTURE: ProjectFiles = {
    "lookalikes.ts": `
import {Component} from "@jsengine/engine/core";

export type Int = number;
export type Color = number;
export type TextLines = string;

export class PrefabAsset {
    public sourcePath = "";
}

export class Lookalikes extends Component {
    public count: Int = 0;
    public color: Color = 0;
    public lines: TextLines = "";
    public prefab = new PrefabAsset();
}
`,
};

const ORDER_FIXTURE: ProjectFiles = {
    "b.ts": `
import {Component} from "@jsengine/engine/core";
export class Zebra extends Component {}
export class Apple extends Component {}
`,
    "a/z.ts": `
import {Component} from "@jsengine/engine/core";
export class Middle extends Component {}
`,
};

describe("schemas generator engine checkout", () => {
    function failureIn(prepare: (projectFolder: string) => void): () => void {
        return () => {
            const root = mkdtempSync(UNLINKED_PROJECT_PREFIX);
            try {
                const projectFolder = join(root, "game");
                writeFileUnder(projectFolder, "components.ts", SHIP_SOURCE);
                prepare(projectFolder);
                SCHEMAS_GENERATOR.generate(ProjectSources.read(projectFolder, REPO_ROOT, ENGINE_KEEPING_PROGRAM_HOST));
            } finally {
                rmSync(root, {recursive: true, force: true});
            }
        };
    }

    test("refuses a project whose node_modules links another engine checkout", () => {
        expect(failureIn(projectFolder => {
            const otherEngine = join(dirname(projectFolder), "other", "src", "engine"), linkedEngine = join(projectFolder, "node_modules", "@jsengine", "engine");
            writeFileUnder(otherEngine, "package.json", JSON.stringify({name: "@jsengine/engine", exports: {".": "./index.ts", "./core": "./core/index.ts"}}));
            writeFileUnder(otherEngine, "index.ts", "export * from \"./core\";\n");
            writeFileUnder(otherEngine, "core/index.ts", "export class Component {}\n");
            mkdirSync(dirname(linkedEngine), {recursive: true});
            symlinkSync(otherEngine, linkedEngine, "junction");
        })).toThrow("imports the engine of");
    });

    test("refuses a project that cannot resolve the engine packages and names jsengine link", () => {
        expect(failureIn(() => undefined)).toThrow("jsengine link --project");
    });
});

describe("schemas generator type mapping", () => {
    const mapping = generateFixture(MAPPING_FIXTURE);

    test("maps each field type to its kind, in declaration order and without warnings", () => {
        expect(registrationBlock(mapping.source, "Mapping").split("\n").slice(1, -1)).toEqual([
            `{key: "inferredNumber", kind: "number"},`,
            `{key: "annotatedNumber", kind: "number"},`,
            `{key: "flag", kind: "boolean"},`,
            `{key: "title", kind: "string", nullable: false},`,
            `{key: "optionalTitle", kind: "string", nullable: true},`,
            `{key: "optionalCount", kind: "number", nullable: true},`,
            `{key: "nullableCount", kind: "number", nullable: true},`,
            `{key: "count", kind: "integer"},`,
            `{key: "nullableInt", kind: "integer", nullable: true},`,
            `{key: "color", kind: "rgb"},`,
            `{key: "inferredColor", kind: "rgb"},`,
            `{key: "lines", kind: "textLines"},`,
            `{key: "textColor", kind: "textColor"},`,
            `{key: "inferredTextColor", kind: "textColor"},`,
            `{key: "flat", kind: "vec2"},`,
            `{key: "position", kind: "vec3"},`,
            `{key: "inferredPosition", kind: "vec3"},`,
            `{key: "rotation", kind: "rotation"},`,
            `{key: "quat", kind: "rotation"},`,
            `{key: "target", kind: "entity", nullable: true},`,
            `{key: "inferredTarget", kind: "entity", nullable: true},`,
            `{key: "mode", kind: "enum", typeName: "Mode", members: [{name: "walk", value: "walk"}, {name: "run", value: "run"}]},`,
            `{key: "inlineMode", kind: "enum", members: [{name: "a", value: "a"}, {name: "b", value: "b"}]},`,
            `{key: "numericMode", kind: "enum", members: [{name: "1", value: 1}, {name: "2", value: 2}]},`,
            `{key: "phase", kind: "enum", typeName: "Phase", members: [{name: "Idle", value: "idle"}, {name: "Busy", value: "busy"}]},`,
            `{key: "facing", kind: "enum", typeName: "Facing", members: [{name: "North", value: 0}, {name: "South", value: 5}]},`,
            `{key: "tone", kind: "enum", typeName: "Tone", members: [{name: "Warm", value: "warm"}, {name: "Cool", value: "cool"}]},`,
            `{key: "mesh", kind: "asset", assetType: "mesh"},`,
            `{key: "sprite", kind: "asset", assetType: "spriteImage"},`,
            `{key: "prefab", kind: "asset", assetType: "prefab"},`,
            `{key: "shader", kind: "asset", assetType: "shader"},`,
            `{key: "animation", kind: "asset", assetType: "spriteAnimation"},`,
            `{key: "settings", kind: "asset", assetType: "GameSettings"},`,
            `{key: "health", kind: "integer", typeName: "Health"},`,
            `{key: "speed", kind: "number", typeName: "Speed"},`,
            `{key: "label", kind: "string", nullable: false, typeName: "Label"},`,
            `{key: "numbers", kind: "list", element: {kind: "number"}},`,
            `{key: "readonlyNames", kind: "list", element: {kind: "string", nullable: false}},`,
            `{key: "healths", kind: "list", element: {kind: "integer", typeName: "Health"}},`,
            `{key: "grid", kind: "list", element: {kind: "list", element: {kind: "vec3"}}},`,
        ]);
        expect(mapping.warnings).toEqual([]);
    });

    test("maps the engine names only when they come from the engine", () => {
        const result = generateFixture(LOOKALIKE_FIXTURE);
        expect(registrationBlock(result.source, "Lookalikes").split("\n").slice(1, 5)).toEqual([
            `{key: "count", kind: "number", typeName: "Int"},`,
            `{key: "color", kind: "number", typeName: "Color"},`,
            `{key: "lines", kind: "string", nullable: false, typeName: "TextLines"},`,
            `{key: "prefab", kind: "struct", typeName: "PrefabAsset", create: () => new PrefabAsset(), fields: [`,
        ]);
        expect(result.warnings).toEqual([]);
    });

    test("registers resource subclasses as resources", () => {
        expect(registrationBlock(mapping.source, "GameSettings").split("\n")).toEqual([
            `{kind: "resource", ctor: GameSettings, name: "GameSettings", fields: [`,
            `{key: "volume", kind: "number"},`,
            `]},`,
        ]);
    });

    test("starts with the header, imports the engine through @jsengine/, uses CRLF and ends with a line break", () => {
        const lines = mapping.source.split(LINE_BREAK);
        expect(lines.slice(0, 2)).toEqual([GENERATED_HEADER, `import type {SchemaEntry} from "@jsengine/engine/scene";`]);
        expect(lines.slice(-2)).toEqual(["];", ""]);
        expect(lines.some(line => line.includes("\n") || line.includes("\r"))).toBe(false);
    });
});

describe("schemas generator field filtering", () => {
    const skipping = generateFixture(SKIPPING_FIXTURE);

    test("keeps public writable data members and accessor pairs in declaration order, inherited ones first", () => {
        expect(fieldKeys(skipping.source, "Skips")).toEqual(["kept", "fromConstructor", "value"]);
        expect(fieldKeys(skipping.source, "Derived")).toEqual(["baseValue", "ownValue"]);
    });

    test("skips abstract, non-exported and other classes, task components, and test, generated and .jsengine files, without warnings", () => {
        expect(["AbstractBase", "NotExported", "NotASchema", "FetchTask", "FromTest", "FromGenerated", "FromBuild"].filter(name => skipping.source.includes(name))).toEqual([]);
        expect(skipping.warnings).toEqual([]);
    });

    test("keeps read-only vector fields and skips other read-only members", () => {
        const result = generateFixture(READONLY_VECTOR_FIXTURE);
        expect(registrationBlock(result.source, "Anchored").split("\n")).toEqual([
            `{kind: "component", ctor: Anchored, name: "Anchored", fields: [`,
            `{key: "position", kind: "vec3"},`,
            `{key: "flat", kind: "vec2"},`,
            `{key: "rotation", kind: "rotation"},`,
            `{key: "quat", kind: "rotation"},`,
            `{key: "waypoint", kind: "struct", typeName: "Waypoint", fields: [`,
            `{key: "at", kind: "vec3"},`,
            `]},`,
            `]},`,
        ]);
        expect(result.warnings).toEqual([]);
    });
});

describe("schemas generator structs", () => {
    const structs = generateFixture(STRUCT_FIXTURE);

    test("expands classes with create, interfaces and object aliases with type names, and falls back to custom for named types it cannot expand", () => {
        expect(registrationBlock(structs.source, "Structs").split("\n").slice(1, -1)).toEqual([
            `{key: "range", kind: "struct", typeName: "Range", create: () => new Range(), fields: rangeFields},`,
            `{key: "tint", kind: "struct", typeName: "Tint", fields: tintFields},`,
            `{key: "offset", kind: "struct", typeName: "Offset", fields: offsetFields},`,
            `{key: "inline", kind: "struct", fields: [`,
            `{key: "x", kind: "number"},`,
            `{key: "y", kind: "number"},`,
            `]},`,
            `{key: "ranges", kind: "list", element: {kind: "struct", typeName: "Range", create: () => new Range(), fields: rangeFields}},`,
            `{key: "hidden", kind: "custom", typeName: "Hidden"},`,
            `{key: "needsArguments", kind: "custom", typeName: "NeedsArguments"},`,
            `{key: "frozen", kind: "custom", typeName: "Frozen"},`,
            `{key: "tree", kind: "struct", typeName: "TreeNode", create: () => new TreeNode(), fields: [`,
            `{key: "value", kind: "number"},`,
            `]},`,
            `{key: "maybeRange", kind: "struct", nullable: true, typeName: "Range", create: () => new Range(), fields: rangeFields},`,
            `{key: "optionalTint", kind: "struct", nullable: true, typeName: "Tint", fields: tintFields},`,
            `{key: "nullOffset", kind: "struct", nullable: true, typeName: "Offset", fields: offsetFields},`,
            `{key: "namedPair", kind: "custom", typeName: "Pair"},`,
            `{key: "namedLookup", kind: "custom", typeName: "Lookup"},`,
        ]);
    });

    test("writes the fields of a struct used more than once in one list, before the lists that use it, under a name no import has", () => {
        const {source} = generateFixture(REPEATED_STRUCT_FIXTURE);
        const lines = source.split(LINE_BREAK), lists = lines.slice(lines.findIndex(line => line.startsWith("const ")), lines.findIndex(line => line.startsWith("export const ")));
        expect(lines[1]).toBe(`import type {FieldSchema, SchemaEntry} from "@jsengine/engine/scene";`);
        expect(lists.map(line => line.trim())).toEqual([
            `const rangeFields_2: readonly FieldSchema[] = [`,
            `{key: "min", kind: "number"},`,
            `];`,
            ``,
            `const soundFields: readonly FieldSchema[] = [`,
            `{key: "pitch", kind: "struct", typeName: "Range", create: () => new Range(), fields: rangeFields_2},`,
            `{key: "volume", kind: "struct", typeName: "Range", create: () => new Range(), fields: rangeFields_2},`,
            `];`,
            ``,
        ]);
        expect(registrationBlock(source, "rangeFields").split("\n").slice(1, -1)).toEqual([
            `{key: "shot", kind: "struct", typeName: "Sound", create: () => new Sound(), fields: soundFields},`,
            `{key: "hits", kind: "list", element: {kind: "struct", typeName: "Sound", create: () => new Sound(), fields: soundFields}},`,
            `{key: "once", kind: "struct", typeName: "Once", create: () => new Once(), fields: [`,
            `{key: "min", kind: "number"},`,
            `]},`,
        ]);
    });

    test("imports struct classes from their own files", () => {
        expect(structs.source.includes(`import {Range} from "../shapes/range";${LINE_BREAK}`)).toBe(true);
    });

    test("skips unsupported fields and the recursion of a self-referential struct with a warning", () => {
        expect(structs.warnings).toEqual([
            "Structs.tree.children[]: recursive type TreeNode skipped",
            "Structs.table: unsupported type Map<string, number>",
            "Structs.anything: unsupported type any",
            "Structs.pair: unsupported type [number, number]",
            "Structs.lookup: unsupported type {[key: string]: number}",
            "Structs.samples: unsupported type Float32Array<ArrayBuffer>",
            "Structs.registry: unsupported type ComponentSchemaRegistry",
        ]);
    });
});

describe("schemas generator output", () => {
    test("orders entries by file path then class name", () => {
        expect(entryLines(generateFixture(ORDER_FIXTURE).source)).toEqual([
            `{kind: "component", ctor: Middle, name: "Middle", fields: []},`,
            `{kind: "component", ctor: Apple, name: "Apple", fields: []},`,
            `{kind: "component", ctor: Zebra, name: "Zebra", fields: []},`,
        ]);
    });

    test("writes an empty list for a project without schemas", () => {
        expect(generateFixture({}).source.split(LINE_BREAK).slice(1)).toEqual([
            `import type {SchemaEntry} from "@jsengine/engine/scene";`,
            "",
            "export const generatedSchemas: readonly SchemaEntry[] = [];",
            "",
        ]);
    });
});

const CATEGORY_FIXTURE: ProjectFiles = {
    "categories.ts": `
import {Component, Resource} from "@jsengine/engine/core";

const COMBAT_CATEGORY = "Combat";

export class Tagged extends Component {
    public static readonly category = COMBAT_CATEGORY;
    public health = 1;
}

export abstract class CombatComponent extends Component {
    public static readonly category = COMBAT_CATEGORY;
}

export class Shielded extends CombatComponent {
}

export class Widened extends Component {
    public static category = "Loose";
}

export class Settings extends Resource {
    public static readonly category = "Ignored";
    public volume = 1;
}
`,
};

describe("schemas generator categories", () => {
    const {source, warnings} = generateFixture(CATEGORY_FIXTURE);

    test("passes the static readonly category of a component to its entry, inherited or its own", () => {
        expect(registrationBlock(source, "Tagged").split("\n")).toEqual([
            `{kind: "component", ctor: Tagged, name: "Tagged", fields: [`,
            `{key: "health", kind: "number"},`,
            `], category: "Combat"},`,
        ]);
        expect(entryLines(source).includes(`{kind: "component", ctor: Shielded, name: "Shielded", fields: [], category: "Combat"},`)).toBe(true);
    });

    test("warns about a category that is not a string literal or sits on a resource, and leaves it out", () => {
        expect(entryLines(source).includes(`{kind: "component", ctor: Widened, name: "Widened", fields: []},`)).toBe(true);
        expect(registrationBlock(source, "Settings").endsWith("\n]},")).toBe(true);
        expect(warnings.map(warning => warning.split(" (")[0])).toEqual([
            "Widened.category: the static category is not a string literal; declare it as static readonly category = \"Name\"",
            "Settings.category: resources have no category",
        ]);
    });
});

const CONVENTION_FIXTURE: ProjectFiles = {
    "gradient.ts": `
import type {FieldTypeCodec} from "@jsengine/engine/scene";

export class Gradient {
    public static readonly fieldType: FieldTypeCodec<Gradient> = {
        encode: gradient => [gradient.from, gradient.to],
        decode: () => new Gradient(),
        defaultValue: () => new Gradient(),
    };
    public from = 0;
    public to = 1;
}

export class Partial {
    public static readonly fieldType = {encode: () => 0};
}

class Hidden {
    public static readonly fieldType = {encode: () => 0, decode: () => new Hidden(), defaultValue: () => new Hidden()};
}

export class HiddenHolder {
    public first = new Hidden();
    public second = new Hidden();
}
`,
    "conventions.ts": `
import {Component, Resource} from "@jsengine/engine/core";
import {fieldAlias} from "@jsengine/engine/scene";
import type {FieldAlias} from "@jsengine/engine/scene";
import {Gradient, HiddenHolder} from "./gradient";

export type Percent = number;
export const Percent = fieldAlias({min: 0, max: 1});
export const Count: FieldAlias = fieldAlias({min: 0}, "integer");
export const LooksLikeAlias = {options: {min: 0}};

export class Patrol extends Component {
    public chance: Percent = 0.5;
    public gradient = new Gradient();
    public holder = new HiddenHolder();
}

export class Beacon extends Component {
    public static readonly category = "Ignored";
    public static readonly schema = {name: "Beacon"};
    public range = 0.5;
}

export class Settings extends Resource {
    public static readonly schema = {name: "Settings"};
    public volume = 1;
}

export class DebugOverlay extends Component {
    public visible = true;
}
`,
};

describe("schemas generator conventions", () => {
    const conventions = generateFixture(CONVENTION_FIXTURE);

    test("lists field aliases and field types first, then the classes, those with their own static schema as class entries", () => {
        expect(entryLines(conventions.source)).toEqual([
            `{kind: "fieldAlias", typeName: "Count", alias: Count},`,
            `{kind: "fieldAlias", typeName: "Percent", alias: Percent},`,
            `{kind: "fieldType", typeName: "Gradient", definition: Gradient.fieldType},`,
            `{kind: "componentClass", ctor: Beacon},`,
            `{kind: "component", ctor: DebugOverlay, name: "DebugOverlay", fields: [`,
            `{kind: "component", ctor: Patrol, name: "Patrol", fields: [`,
            `{kind: "resourceClass", ctor: Settings},`,
        ]);
        expect(conventions.source.includes("LooksLikeAlias")).toBe(false);
    });

    test("maps a class with a static fieldType to its custom type even when it could be a struct", () => {
        expect(fieldLine(conventions.source, "Patrol", "chance")).toBe(`{key: "chance", kind: "number", typeName: "Percent"},`);
        expect(fieldLine(conventions.source, "Patrol", "gradient")).toBe(`{key: "gradient", kind: "custom", typeName: "Gradient"},`);
    });

    test("warns once about an unexported field type class and about a static fieldType without a codec", () => {
        expect(conventions.warnings).toEqual([
            "Partial.fieldType: needs encode, decode and defaultValue (gradient.ts)",
            "Hidden.fieldType: Hidden is not exported, so the schema list cannot register its field type; export it by name",
        ]);
    });

    test("leaves out excluded names and warns about an excluded name that matches nothing", () => {
        const result = generateFixture(CONVENTION_FIXTURE, {name: "Excluding", schemas: {exclude: ["DebugOverlay", "Count", "Renamed"]}});
        expect(result.source.includes("DebugOverlay")).toBe(false);
        expect(result.source.includes("Count")).toBe(false);
        expect(result.warnings.includes(`schemas.exclude: "Renamed" matches no component, resource, field alias or field type; remove it from jsengine.project.json`)).toBe(true);
        expect(result.warnings.some(warning => warning.includes(`"DebugOverlay"`) || warning.includes(`"Count"`))).toBe(false);
    });
});

describe("schemas generator asset types of own static schemas", () => {
    const ASSET_TYPE_ENTRIES = ["AUDIO_CLIP_ASSET_TYPE_ENTRY", "MESH_ASSET_TYPE_ENTRY", "PREFAB_ASSET_TYPE_ENTRY"];
    const CASES: readonly (readonly [builders: string, entries: readonly string[]])[] = [
        [`.integer("count").replicated().category("Game")`, []],
        [`.integer("count").prefab("prefab")`, ["PREFAB_ASSET_TYPE_ENTRY"]],
        [`.integer("count").asset("prefab", "audioClip")`, ["AUDIO_CLIP_ASSET_TYPE_ENTRY"]],
        [`.integer("count").asset("prefab", String("audioClip"))`, ASSET_TYPE_ENTRIES],
        [`.list("names", {kind: "string", nullable: false})`, []],
        [`.list("places", {kind: "struct", typeName: "Place", fields: structFields<Place>().number("x").prefab("marker").build(), create: () => new Place()})`, ["PREFAB_ASSET_TYPE_ENTRY"]],
        [`.list("sounds", {kind: "asset", assetType: "audioClip", nullable: true})`, ["AUDIO_CLIP_ASSET_TYPE_ENTRY"]],
        [`.struct("place", structFields<Place>().list("sounds", {kind: "asset", assetType: "audioClip", nullable: true}).build())`, ["AUDIO_CLIP_ASSET_TYPE_ENTRY"]],
        [`.list("places", PLACE_TYPE)`, ASSET_TYPE_ENTRIES],
        [`.list("sounds", {kind: "asset", assetType: String("audioClip"), nullable: true})`, ASSET_TYPE_ENTRIES],
    ];

    test("brings the asset types its fields name, and every one when a name is not a literal", () => {
        for (const [builders, entries] of CASES) {
            const {source} = generateFixture({"owned.ts": `
import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int, PrefabAsset} from "@jsengine/engine/scene";

export class Owned extends Component {
    public static readonly schema = componentSchema(Owned, "Owned")${builders}.build();
    public count: Int = 0;
    public prefab: PrefabAsset | undefined = undefined;
}
`});
            expect([builders, ASSET_TYPE_ENTRIES.filter(entry => source.includes(entry))]).toEqual([builders, entries]);
        }
    });
});
