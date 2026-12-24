import {realpathSync} from "fs";
import {posix, resolve} from "path";
import type {BuildConfig, BuildOutput} from "bun";
import {CliError} from "../cliArguments";
import {projectFilesOnly} from "./projectFilesOnly";

interface MetafileImport {
    readonly path: string;
    readonly kind?: string;
    readonly entryPoint?: string;
}

interface MetafileInput {
    readonly imports?: readonly MetafileImport[];
}

interface MetafileOutputInput {
    readonly bytesInOutput: number;
}

interface MetafileOutput {
    readonly inputs: Readonly<Record<string, MetafileOutputInput>>;
    readonly imports?: readonly MetafileImport[];
    readonly entryPoint?: string;
}

export interface BundleChunks {
    readonly withEntry: readonly string[];
    readonly onDemand: readonly string[];
}

const DYNAMIC_IMPORT_KIND = "dynamic-import";

export interface BundleMetafile {
    readonly inputs: Readonly<Record<string, MetafileInput>>;
    readonly outputs: Readonly<Record<string, MetafileOutput>>;
}

export type MetafileBuildConfig = BuildConfig & {readonly metafile: boolean};
export type MetafileBuildOutput = BuildOutput & {readonly metafile?: BundleMetafile};

const WITHOUT_MACROS = {macros: false} as const;

export interface BundleInputs {
    readonly entry: string;
    readonly modules: readonly string[];
    readonly imports: ReadonlyMap<string, readonly string[]>;
}

export async function bundleProjectCode(projectFolder: string, config: MetafileBuildConfig): Promise<MetafileBuildOutput> {
    return await Bun.build({...config, plugins: [projectFilesOnly(projectFolder), ...config.plugins ?? []], ...WITHOUT_MACROS});
}

export function requireMetafile(result: MetafileBuildOutput, bundle: string): BundleMetafile {
    if (result.metafile === undefined) throw new CliError(`bundling ${bundle} produced no metafile; this bun does not support Bun.build({metafile: true})`);
    return result.metafile;
}

function contributingModules(metafile: BundleMetafile): string[] {
    const modules = new Set<string>();
    for (const output of Object.values(metafile.outputs)) {
        for (const [path, input] of Object.entries(output.inputs)) {
            if (input.bytesInOutput > 0) modules.add(resolve(path));
        }
    }
    return [...modules];
}

function importGraph(metafile: BundleMetafile): Map<string, string[]> {
    return new Map(Object.entries(metafile.inputs).map(([path, input]) => [resolve(path), (input.imports ?? []).map(imported => resolve(imported.entryPoint ?? imported.path))]));
}

export function bundleInputsOf(entry: string, metafile: BundleMetafile): BundleInputs {
    return {entry: realpathSync(entry), modules: contributingModules(metafile), imports: importGraph(metafile)};
}

export function dynamicallyImportedModules(metafile: BundleMetafile): string[] {
    return Object.values(metafile.inputs).flatMap(input => (input.imports ?? []).filter(imported => imported.kind === DYNAMIC_IMPORT_KIND).map(imported => resolve(imported.path)));
}

export function bundleChunksOf(entry: string, metafile: BundleMetafile): BundleChunks {
    const realEntry = realpathSync(entry);
    const outputs = new Map(Object.entries(metafile.outputs).map(([path, output]) => [posix.normalize(path), output]));
    const entryOutput = [...outputs].find(([, output]) => output.entryPoint !== undefined && resolve(output.entryPoint) === realEntry);
    if (entryOutput === undefined) throw new CliError(`the metafile of ${entry} does not name the entry's own output`);
    const [entryPath] = entryOutput;
    const withEntry = new Set([entryPath]);
    for (const path of withEntry) {
        for (const imported of outputs.get(path)?.imports ?? []) {
            const importedPath = posix.normalize(imported.path);
            if (imported.kind !== DYNAMIC_IMPORT_KIND && outputs.has(importedPath)) withEntry.add(importedPath);
        }
    }
    const isOwnChunk = (path: string) => path !== entryPath;
    return {withEntry: [...withEntry].filter(isOwnChunk), onDemand: [...outputs.keys()].filter(path => !withEntry.has(path))};
}
