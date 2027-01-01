import {readdirSync, readFileSync} from "fs";
import {join, posix} from "path";
import {isBlueprintFile, parseBlueprintFile} from "../../src/engine/blueprints/blueprintFile";
import {PROJECT_MANIFEST_FILE, SCENE_FILE_SUFFIX} from "../../src/engine/project/projectManifest";
import type {ProjectManifest} from "../../src/engine/project/projectManifest";
import {ComponentSchemaRegistry, PREFAB_FILE_SUFFIX, registerSchemaEntries} from "../../src/engine/scene";
import type {FieldSchema} from "../../src/engine/scene";
import {ENGINE_SCHEMAS} from "../../src/engine/scene/engineComponentSchemas";
import {colourText} from "../../docs/scripts/live/liveColour";
import {Color} from "../../src/engine/rendering";
import type {ExampleMarker, LiveName} from "../../docs/scripts/text/exampleMarker";
import {isPublicDocsFile} from "./docsFiles";
import {changeableFieldsOfClass} from "./sourceDeclarations";

const SCENES_FOLDER = "scenes";
const SCRIPT_EXTENSION = ".ts";
const INPUT_MAP_TYPE = "InputMap";
const FOLDERS_WITHOUT_SCRIPTS: ReadonlySet<string> = new Set(["generated", "node_modules", ".jsengine"]);

interface FieldOwner {
    has(field: string): boolean;
    initialValue(path: readonly string[]): unknown;
}

interface SceneFile {
    readonly entities?: readonly {readonly components?: Readonly<Record<string, unknown>>}[];
    readonly resources?: Readonly<Record<string, unknown>>;
}

interface AssetFile {
    readonly fields?: Readonly<Record<string, unknown>>;
}

interface InputMapFields {
    readonly actions?: readonly {readonly name: string}[];
}

function sourceFilesUnder(folder: string): readonly string[] {
    return readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
        const full = join(folder, entry.name);
        if (entry.isDirectory()) return FOLDERS_WITHOUT_SCRIPTS.has(entry.name) ? [] : sourceFilesUnder(full);
        return entry.name.endsWith(SCRIPT_EXTENSION) || isBlueprintFile(entry.name) ? [full] : [];
    });
}

function changeableFieldsIn(file: string, name: string): ReadonlyMap<string, unknown> | undefined {
    const text = readFileSync(file, "utf8");
    if (!isBlueprintFile(file)) return changeableFieldsOfClass(file, text, name);
    const {component, variables} = parseBlueprintFile(text, file);
    return component.name === name ? new Map(variables.map(variable => [variable.name, variable.default])) : undefined;
}

function engineRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerSchemaEntries(registry, ENGINE_SCHEMAS);
    return registry;
}

const ENGINE_REGISTRY = engineRegistry();

function valueAt(value: unknown, path: readonly string[]): unknown {
    return path.reduce<unknown>((parent, key) => typeof parent === "object" && parent !== null ? (parent as Record<string, unknown>)[key] : undefined, value);
}

function writtenValue(field: FieldSchema, value: unknown): unknown {
    if (field.kind === "rgb" && typeof value === "number") return colourText(Color.packedRgb(value));
    return field.kind === "enum" ? field.members.find(member => member.value === value)?.name : value;
}

function engineOwner(name: string): FieldOwner | undefined {
    const schema = ENGINE_REGISTRY.byName(name) ?? ENGINE_REGISTRY.resourceByName(name);
    if (schema === undefined) return undefined;
    const fieldOf = (key: string) => schema.fields.find(field => field.key === key);
    return {
        has: key => fieldOf(key) !== undefined,
        initialValue: path => {
            const field = fieldOf(path[0]);
            return field === undefined ? undefined : writtenValue(field, valueAt(schema.create(), path));
        },
    };
}

function prefabPathsIn(value: unknown): readonly string[] {
    if (typeof value === "string") return value.endsWith(PREFAB_FILE_SUFFIX) ? [value] : [];
    return typeof value === "object" && value !== null ? Object.values(value).flatMap(prefabPathsIn) : [];
}

export class ExampleValues {
    private readonly _folder: string;
    private readonly _manifest: ProjectManifest;
    private readonly _files: readonly SceneFile[];

    public constructor(docsFolder: string, {folder, scene}: ExampleMarker) {
        if (!isPublicDocsFile(docsFolder, posix.join(folder, PROJECT_MANIFEST_FILE))) throw new Error(`the example ${folder} has no ${PROJECT_MANIFEST_FILE}`);
        this._folder = join(docsFolder, folder);
        this._manifest = this.json(PROJECT_MANIFEST_FILE);
        const sceneFile = scene === undefined ? this._manifest.startScene : posix.join(SCENES_FOLDER, scene + SCENE_FILE_SUFFIX);
        if (scene !== undefined && !isPublicDocsFile(docsFolder, posix.join(folder, sceneFile!))) throw new Error(`the example ${folder} has no scene ${scene}`);
        this._files = sceneFile === undefined ? [] : this.withPrefabs(sceneFile);
    }

    public hasAction(name: string): boolean {
        return this.resourceFields(INPUT_MAP_TYPE).some(fields => (fields as InputMapFields).actions?.some(action => action.name === name));
    }

    public hasField({owner, path}: LiveName): boolean {
        const isField = this.ownerOf(owner)?.has(path[0]) === true;
        return isField && (path.length === 1 || this.valuesOf({owner, path}).length > 0);
    }

    public valuesOf({owner, path}: LiveName): readonly string[] {
        const written = [
            ...this._files.flatMap(file => file.entities ?? []).map(({components}) => components?.[owner]),
            ...this._files.map(({resources}) => resources?.[owner]),
            ...this.resourceFields(owner),
        ].flatMap(fields => valueAt(fields, path) ?? []);
        const values = written.length > 0 ? written : [this.ownerOf(owner)?.initialValue(path)];
        return [...new Set(values.filter(value => value !== undefined).map(String))];
    }

    private json<Contents>(file: string): Contents {
        return JSON.parse(readFileSync(join(this._folder, file), "utf8")) as Contents;
    }

    private withPrefabs(sceneFile: string): readonly SceneFile[] {
        const files = new Map<string, SceneFile>();
        for (const waiting = [sceneFile]; waiting.length > 0;) {
            const path = waiting.pop()!;
            if (files.has(path)) continue;
            const file = this.json<SceneFile>(path);
            files.set(path, file);
            waiting.push(...prefabPathsIn(file));
        }
        return [...files.values()];
    }

    private resourceFields(type: string): readonly Readonly<Record<string, unknown>>[] {
        const bindings = this._manifest.resources?.filter(binding => binding.type === type) ?? [];
        return bindings.flatMap(({path}) => {
            const {fields} = this.json<AssetFile>(path);
            return fields === undefined ? [] : [fields];
        });
    }

    private ownerOf(name: string): FieldOwner | undefined {
        for (const file of sourceFilesUnder(this._folder)) {
            const fields = changeableFieldsIn(file, name);
            if (fields !== undefined) return {has: field => fields.has(field), initialValue: ([field, ...inner]) => inner.length === 0 ? fields.get(field) : undefined};
        }
        return engineOwner(name);
    }
}
