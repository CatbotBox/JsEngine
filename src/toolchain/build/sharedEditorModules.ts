import type {BunPlugin} from "bun";
import {SHARED_EDITOR_MODULE_NAMES, SHARED_EDITOR_MODULES_KEY} from "../../editor/project/editorExtensions";

const ENGINE_MODULE_FILTER = /^@jsengine\/(?!editor\/extensions$)/;
const SHARED_MODULE_NAMESPACE = "jsengine-shared-editor-module";
const EVERY_MODULE = /.*/;

export function sharedEditorModuleProblem(specifier: string): string | undefined {
    if ((SHARED_EDITOR_MODULE_NAMES as readonly string[]).includes(specifier)) return undefined;
    return `editor extensions run inside the editor and cannot import ${specifier}; they can import ${SHARED_EDITOR_MODULE_NAMES.join(", ")}`;
}

export function sharedEditorModuleSource(specifier: string): string {
    return `module.exports = globalThis[${JSON.stringify(SHARED_EDITOR_MODULES_KEY)}][${JSON.stringify(specifier)}];`;
}

export const SHARED_EDITOR_MODULES: BunPlugin = {
    name: "jsengine-shared-editor-modules",
    setup(build) {
        build.onResolve({filter: ENGINE_MODULE_FILTER}, ({path}) => {
            const problem = sharedEditorModuleProblem(path);
            if (problem !== undefined) throw new Error(problem);
            return {path, namespace: SHARED_MODULE_NAMESPACE};
        });
        build.onLoad({filter: EVERY_MODULE, namespace: SHARED_MODULE_NAMESPACE}, ({path}) => ({contents: sharedEditorModuleSource(path), loader: "js"}));
    },
};
