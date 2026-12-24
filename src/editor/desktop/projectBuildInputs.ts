import {isBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {PROJECT_ENTRY_EXTENSIONS, PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {projectFileExtension} from "../../engine/project/projectPaths";

const PACKAGE_MANIFEST_FILE = "package.json";
const COMPILER_SETTINGS_FILE = /^(ts|js)config(\..+)?\.json$/i;

export function slashed(path: string): string {
    return path.replace(/\\/g, "/");
}

export function isCodeFile(path: string): boolean {
    return PROJECT_ENTRY_EXTENSIONS.includes(projectFileExtension(slashed(path)));
}

export function isBuildInput(path: string): boolean {
    return isCodeFile(path) || isBlueprintFile(path) || slashed(path) === PROJECT_MANIFEST_FILE;
}

export function choosesBuiltFiles(path: string): boolean {
    const name = slashed(path).split("/").at(-1)!.toLowerCase();
    return slashed(path).toLowerCase() === PROJECT_MANIFEST_FILE || name === PACKAGE_MANIFEST_FILE || COMPILER_SETTINGS_FILE.test(name);
}
