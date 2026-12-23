import {errorText} from "../../engine/debugging/errorText";
import {encodeBase64} from "../../engine/scene/base64";
import {EDITOR_EXTENSIONS_EXPORT} from "../project/editorExtensions";
import type {EditorExtensions, FieldDrawerFactory} from "../project/editorExtensions";
import type {HttpFetch} from "../project/httpFetch";

export type ModuleImporter = (source: string) => Promise<unknown>;

export type FieldDrawerFactories = ReadonlyMap<string, FieldDrawerFactory>;

export interface FieldDrawerLoading {
    readonly fetch: HttpFetch;
    readonly reportError: (text: string) => void;
    readonly importSource?: ModuleImporter;
}

type ExtensionsRegistration = (editor: EditorExtensions) => void | Promise<void>;

export const NO_FIELD_DRAWERS: FieldDrawerFactories = new Map();

const MODULE_DATA_URL_PREFIX = "data:text/javascript;base64,";

function importModuleSource(source: string): Promise<unknown> {
    return import(MODULE_DATA_URL_PREFIX + encodeBase64(new TextEncoder().encode(source)));
}

function registrationOf(module: unknown): ExtensionsRegistration {
    const registration = typeof module === "object" && module !== null ? (module as Record<string, unknown>)[EDITOR_EXTENSIONS_EXPORT] : undefined;
    if (typeof registration !== "function") throw new Error(`the module does not export a ${EDITOR_EXTENSIONS_EXPORT}(editor) function`);
    return registration as ExtensionsRegistration;
}

export async function fieldDrawersOf(module: unknown): Promise<FieldDrawerFactories> {
    const drawers = new Map<string, FieldDrawerFactory>();
    await registrationOf(module)({
        registerFieldDrawer: (typeName, factory) => {
            if (typeName.length === 0) throw new Error("a field drawer needs a non-empty type name");
            if (typeof factory !== "function") throw new Error(`the field drawer for "${typeName}" must be a function that creates the field's controls`);
            if (drawers.has(typeName)) throw new Error(`a field drawer for "${typeName}" is already registered`);
            drawers.set(typeName, factory);
        },
    });
    return drawers;
}

export async function loadedFieldDrawers(bundleUrlOrNone: string | undefined, {fetch, reportError, importSource = importModuleSource}: FieldDrawerLoading): Promise<FieldDrawerFactories> {
    if (bundleUrlOrNone === undefined) return NO_FIELD_DRAWERS;
    try {
        const response = await fetch(bundleUrlOrNone);
        if (!response.ok) throw new Error(`the project server answered ${response.status}`);
        return await fieldDrawersOf(await importSource(await response.text()));
    } catch (error) {
        reportError(`The editor extensions did not load, so the editor runs without them: ${errorText(error)}`);
        return NO_FIELD_DRAWERS;
    }
}
