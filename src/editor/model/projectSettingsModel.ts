import {INPUT_MAP_RESOURCE_NAME} from "../../engine/input/inputMap";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import type {NetworkPlaySettings} from "../project/editorSettings";
import type {NetworkPlaySettingsStore} from "../project/networkPlaySettings";
import type {GenerateProjectReport} from "../project/projectServerApi";
import type {ProjectEntry, ProjectFileSystem} from "../project/projectFileSystem";
import {projectFileVersionOf} from "../project/projectFileVersions";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import type {EditorNoticeLevel} from "./editorSession";
import {askForFileConflictChoice, conflictOf, versionToOverwrite} from "./fileConflicts";
import type {ChoicePrompts} from "./fileConflicts";
import {EMPTY_INPUT_MAP, inputMapProblems, inputMapText, isInputMapDirty, openInputMapDraft} from "./inputMapDraft";
import type {InputMapDraft} from "./inputMapDraft";
import type {KeptProjectSettings} from "./keptChanges";
import {checkNetworkPlayDraft, isNetworkPlayDraftDirty, networkPlayDraftOf} from "./networkPlayDraft";
import type {NetworkPlayDraft, NetworkPlayDraftCheck, NetworkPlayField} from "./networkPlayDraft";
import {joinProjectPath, normalizeProjectPath} from "./projectFiles";
import {checkManifestDraft, isManifestDraftDirty, manifestWithResource, openManifestDraft} from "./projectManifestEdits";
import type {ManifestDraft, ManifestDraftCheck} from "./projectManifestEdits";
import {PROJECT_SETTINGS_TAB_LABELS} from "./projectSettingsTexts";
import type {ProjectSettingsTabName} from "./projectSettingsTexts";
import {errorText} from "../../engine/debugging/errorText";

export interface ProjectSettingsServices {
    readonly files: () => ProjectFileSystem;
    readonly prompts: ChoicePrompts;
    readonly report: (level: EditorNoticeLevel, text: string) => void;
    readonly generate?: () => Promise<GenerateProjectReport>;
    readonly manifestSaved?: () => Promise<void>;
    readonly networkPlay?: NetworkPlaySettingsStore;
}

export type NetworkPlayState =
    | {readonly kind: "unavailable"}
    | {readonly kind: "loaded", readonly saved: NetworkPlaySettings, readonly draft: NetworkPlayDraft};

export type ManifestState =
    | {readonly kind: "loaded", readonly savedText: string, readonly version: ProjectFileVersion, readonly draft: ManifestDraft}
    | {readonly kind: "broken", readonly problems: readonly string[]};

export type InputMapState =
    | {readonly kind: "unbound"}
    | {readonly kind: "missing", readonly path: string}
    | {readonly kind: "broken", readonly path: string, readonly problems: readonly string[]}
    | {readonly kind: "loaded", readonly path: string, readonly savedText: string, readonly version: ProjectFileVersion, readonly saved: InputMapDraft, readonly draft: InputMapDraft};

export type ProjectSettingsDocument = "manifest" | "inputMap";

interface LoadedText {
    readonly text: string;
    readonly version: ProjectFileVersion;
}

export interface GenerateReportLine {
    readonly level: EditorNoticeLevel;
    readonly text: string;
}

export const DEFAULT_INPUT_MAP_PATH = "assets/input.asset.json";
export const GENERATE_UNAVAILABLE_TEXT = `Saved ${PROJECT_MANIFEST_FILE}, but this editor has no project server to run jsengine generate; run it in a terminal to update generated/`;

const RESOURCES_KEY = "resources";
const NETWORK_SAVED_TEXT = "Saved the network play settings; running clients use the new conditions now";
const GENERATE_LABEL = "jsengine generate";
const LINE_BREAK = "\n";

function isRecord(value: unknown): value is {readonly [key: string]: unknown} {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function inputMapPathOf(manifestText: string): string | undefined {
    let parsed: unknown;
    try {
        parsed = JSON.parse(manifestText);
    } catch {
        return undefined;
    }
    if (!isRecord(parsed) || !Array.isArray(parsed[RESOURCES_KEY])) return undefined;
    const binding = (parsed[RESOURCES_KEY] as unknown[]).find(entry => isRecord(entry) && entry.type === INPUT_MAP_RESOURCE_NAME && typeof entry.path === "string");
    return isRecord(binding) ? normalizeProjectPath(binding.path as string) : undefined;
}

function pathsOf(entry: ProjectEntry): readonly string[] {
    const path = normalizeProjectPath(entry.path);
    return entry.isOtherProject === true ? [path, joinProjectPath(path, PROJECT_MANIFEST_FILE)] : [path];
}

export function generateReportLines(report: GenerateProjectReport): GenerateReportLine[] {
    if (!report.ok) return [{level: "error", text: `${GENERATE_LABEL} failed:${LINE_BREAK}${report.errors.join(LINE_BREAK)}`}];
    const summary = report.written.length === 0
        ? `${GENERATE_LABEL}: generated/ is up to date (${report.unchanged.length} files)`
        : `${GENERATE_LABEL} wrote ${report.written.join(", ")}; the game code reloads once the editor worker rebuilds`;
    return [{level: "info", text: summary}, ...report.warnings.map((warning): GenerateReportLine => ({level: "warn", text: `${GENERATE_LABEL}: ${warning}`}))];
}

export class ProjectSettingsModel {
    public manifest: ManifestState | undefined;
    public inputMap: InputMapState = {kind: "unbound"};
    public network: NetworkPlayState = {kind: "unavailable"};
    public projectFiles: ReadonlySet<string> = new Set();
    public readonly changedOnDisk = new Set<ProjectSettingsDocument>();
    public saving = false;
    public revision = 0;
    private existingPaths: ReadonlySet<string> = new Set();

    public constructor(private readonly services: ProjectSettingsServices, private keptOrNone?: KeptProjectSettings) {
    }

    public get manifestDirty(): boolean {
        const manifest = this.manifest;
        return manifest?.kind === "loaded" && isManifestDraftDirty(manifest.savedText, manifest.draft);
    }

    public get inputMapDirty(): boolean {
        const inputMap = this.inputMap;
        return inputMap.kind === "loaded" && isInputMapDirty(inputMap.saved, inputMap.draft);
    }

    public get networkDirty(): boolean {
        const network = this.network;
        return network.kind === "loaded" && isNetworkPlayDraftDirty(network.saved, network.draft);
    }

    public get dirty(): boolean {
        return this.manifestDirty || this.inputMapDirty || this.networkDirty;
    }

    public networkCheck(): NetworkPlayDraftCheck | undefined {
        const network = this.network;
        return network.kind === "loaded" ? checkNetworkPlayDraft(network.draft) : undefined;
    }

    public networkProblems(): ReadonlyMap<NetworkPlayField, string> {
        return this.networkCheck()?.problems ?? new Map();
    }

    public manifestCheck(): ManifestDraftCheck | undefined {
        const manifest = this.manifest;
        if (manifest?.kind !== "loaded") return undefined;
        return checkManifestDraft(manifest.savedText, manifest.draft, path => this.existingPaths.has(normalizeProjectPath(path)));
    }

    public inputMapProblems(): ReadonlyMap<number, readonly string[]> {
        return this.inputMap.kind === "loaded" ? inputMapProblems(this.inputMap.draft) : new Map();
    }

    public get savable(): boolean {
        if (!this.dirty || this.saving) return false;
        const manifestValid = !this.manifestDirty || this.manifestCheck()?.valid === true;
        const inputMapValid = !this.inputMapDirty || this.inputMapProblems().size === 0;
        const networkValid = !this.networkDirty || this.networkProblems().size === 0;
        return manifestValid && inputMapValid && networkValid;
    }

    public async load(): Promise<void> {
        this.changedOnDisk.clear();
        await this.refreshFiles();
        await this.loadManifest();
        await this.loadInputMap();
        await this.loadNetwork();
        this.restoreKept();
    }

    public changesToKeep(): KeptProjectSettings | undefined {
        if (!this.dirty) return this.keptOrNone;
        const {manifest, inputMap, network} = this;
        return {
            manifest: this.manifestDirty && manifest?.kind === "loaded" ? {path: PROJECT_MANIFEST_FILE, baseVersion: manifest.version, draft: manifest.draft} : undefined,
            inputMap: this.inputMapDirty && inputMap.kind === "loaded" ? {path: inputMap.path, baseVersion: inputMap.version, draft: inputMap.draft} : undefined,
            network: this.networkDirty && network.kind === "loaded" ? network.draft : undefined,
        };
    }

    public setNetworkDraft(draft: NetworkPlayDraft): void {
        const network = this.network;
        if (network.kind !== "loaded") return;
        this.network = {...network, draft};
    }

    public setManifestDraft(draft: ManifestDraft): void {
        const manifest = this.manifest;
        if (manifest?.kind !== "loaded") return;
        this.manifest = {...manifest, draft};
    }

    public setInputMapDraft(draft: InputMapDraft): void {
        const inputMap = this.inputMap;
        if (inputMap.kind !== "loaded") return;
        this.inputMap = {...inputMap, draft};
    }

    public async save(): Promise<boolean> {
        if (!this.savable) return false;
        this.saving = true;
        try {
            if (this.networkDirty) await this.saveNetwork();
            return (!this.inputMapDirty || await this.saveInputMap()) && (!this.manifestDirty || await this.saveManifest());
        } catch (error) {
            this.services.report("error", `Could not save the project settings: ${errorText(error)}`);
            return false;
        } finally {
            this.saving = false;
        }
    }

    public async createInputMap(): Promise<void> {
        const manifest = this.manifest;
        const inputMap = this.inputMap;
        if (manifest?.kind !== "loaded" || this.manifestDirty || (inputMap.kind !== "unbound" && inputMap.kind !== "missing")) return;
        const path = inputMap.kind === "missing" ? inputMap.path : DEFAULT_INPUT_MAP_PATH;
        const files = this.services.files();
        try {
            if (!this.projectFiles.has(path)) await files.write(path, inputMapText(EMPTY_INPUT_MAP));
            else if (!openInputMapDraft(await files.readText(path), path).ok) throw new Error(`${path} already exists and is not an ${INPUT_MAP_RESOURCE_NAME} data asset`);
            const isBound = inputMap.kind === "missing" || await this.bindInputMap(manifest.savedText, manifest.version, path);
            if (isBound) this.services.report("info", `${path} holds the project's input map`);
        } catch (error) {
            this.services.report("error", `Could not create the input map: ${errorText(error)}`);
        }
        await this.load();
    }

    private async bindInputMap(manifestText: string, manifestVersion: ProjectFileVersion, path: string): Promise<boolean> {
        const edit = manifestWithResource(manifestText, {type: INPUT_MAP_RESOURCE_NAME, path});
        if (!edit.ok) throw new Error(`${PROJECT_MANIFEST_FILE}: ${edit.problems.join("; ")}`);
        if (!await this.writeManifest(edit.text, manifestVersion)) return false;
        await this.afterManifestSaved();
        return true;
    }

    public async filesChanged(paths: readonly string[]): Promise<void> {
        const changed = new Set(paths.map(normalizeProjectPath));
        await this.refreshFiles();
        if (changed.has(PROJECT_MANIFEST_FILE)) await this.manifestChangedOnDisk();
        const inputMap = this.inputMap;
        if (inputMap.kind !== "unbound" && changed.has(inputMap.path)) await this.inputMapChangedOnDisk();
    }

    private restoreKept(): void {
        const kept = this.keptOrNone, {manifest, inputMap, network} = this;
        this.keptOrNone = undefined;
        if (kept === undefined) return;
        const lost: ProjectSettingsTabName[] = [];
        if (kept.manifest !== undefined) {
            if (manifest?.kind === "loaded") {
                this.manifest = {...manifest, version: kept.manifest.baseVersion, draft: kept.manifest.draft};
                if (manifest.version !== kept.manifest.baseVersion) this.changedOnDisk.add("manifest");
            } else {
                lost.push("manifest");
            }
        }
        if (kept.inputMap !== undefined) {
            if (inputMap.kind === "loaded" && inputMap.path === kept.inputMap.path) {
                this.inputMap = {...inputMap, version: kept.inputMap.baseVersion, draft: kept.inputMap.draft};
                if (inputMap.version !== kept.inputMap.baseVersion) this.changedOnDisk.add("inputMap");
            } else {
                lost.push("inputMap");
            }
        }
        if (kept.network !== undefined) {
            if (network.kind === "loaded") this.network = {...network, draft: kept.network};
            else lost.push("network");
        }
        for (const tab of lost) this.services.report("warn", `The unsaved changes on the ${PROJECT_SETTINGS_TAB_LABELS[tab]} tab were dropped, because its settings could not be read`);
    }

    private async refreshFiles(): Promise<void> {
        try {
            const entries = await this.services.files().list();
            this.projectFiles = new Set(entries.filter(entry => entry.kind === "file").map(entry => normalizeProjectPath(entry.path)));
            this.existingPaths = new Set(entries.flatMap(pathsOf));
        } catch (error) {
            this.services.report("error", `Could not list the project files: ${errorText(error)}`);
        }
    }

    private async read(path: string): Promise<LoadedText | undefined> {
        try {
            const bytes = await this.services.files().read(path);
            return {text: new TextDecoder().decode(bytes), version: await projectFileVersionOf(bytes)};
        } catch {
            return undefined;
        }
    }

    private async write(document: ProjectSettingsDocument, path: string, text: string, loadedVersion: ProjectFileVersion): Promise<boolean> {
        const files = this.services.files();
        try {
            await files.write(path, text, loadedVersion);
            return true;
        } catch (error) {
            const conflict = conflictOf(error);
            if (conflict === undefined) throw error;
            const choice = await askForFileConflictChoice(this.services.prompts, conflict);
            if (choice === "overwrite") {
                await files.write(path, text, versionToOverwrite(conflict));
                return true;
            }
            if (choice === "reload") {
                await this.loadDocument(document);
                return false;
            }
            this.changedOnDisk.add(document);
            this.services.report("info", `${path} was not saved; your changes are still open`);
            return false;
        }
    }

    private async loadDocument(document: ProjectSettingsDocument): Promise<void> {
        if (document === "manifest") await this.loadManifest();
        if (document === "inputMap" || !this.inputMapDirty) await this.loadInputMap();
    }

    private async loadManifest(): Promise<void> {
        this.revision++;
        this.changedOnDisk.delete("manifest");
        const loaded = await this.read(PROJECT_MANIFEST_FILE);
        if (loaded === undefined) {
            this.manifest = {kind: "broken", problems: [`${PROJECT_MANIFEST_FILE} could not be read`]};
            return;
        }
        const opened = openManifestDraft(loaded.text);
        this.manifest = opened.ok ? {kind: "loaded", savedText: loaded.text, version: loaded.version, draft: opened.draft} : {kind: "broken", problems: opened.problems};
    }

    private async loadInputMap(): Promise<void> {
        this.revision++;
        this.changedOnDisk.delete("inputMap");
        const manifest = this.manifest;
        const path = manifest?.kind === "loaded" ? inputMapPathOf(manifest.savedText) : undefined;
        if (path === undefined) {
            this.inputMap = {kind: "unbound"};
            return;
        }
        if (!this.projectFiles.has(path)) {
            this.inputMap = {kind: "missing", path};
            return;
        }
        const loaded = await this.read(path);
        const opened = loaded === undefined ? {ok: false as const, problems: [`${path} could not be read`]} : openInputMapDraft(loaded.text, path);
        this.inputMap = opened.ok && loaded !== undefined
            ? {kind: "loaded", path, savedText: loaded.text, version: loaded.version, saved: opened.draft, draft: opened.draft}
            : {kind: "broken", path, problems: opened.ok ? [] : opened.problems};
    }

    private async manifestChangedOnDisk(): Promise<void> {
        const manifest = this.manifest;
        const loaded = await this.read(PROJECT_MANIFEST_FILE);
        if (manifest?.kind === "loaded" && loaded?.version === manifest.version) return;
        if (manifest?.kind === "loaded" && this.manifestDirty) {
            this.changedOnDisk.add("manifest");
            return;
        }
        await this.loadDocument("manifest");
    }

    private async inputMapChangedOnDisk(): Promise<void> {
        const inputMap = this.inputMap;
        if (inputMap.kind === "loaded") {
            const loaded = await this.read(inputMap.path);
            if (loaded?.version === inputMap.version) return;
            if (this.inputMapDirty) {
                this.changedOnDisk.add("inputMap");
                return;
            }
        }
        await this.loadInputMap();
    }

    private async loadNetwork(): Promise<void> {
        this.revision++;
        const store = this.services.networkPlay;
        if (store === undefined) {
            this.network = {kind: "unavailable"};
            return;
        }
        const saved = await store.load();
        this.network = {kind: "loaded", saved, draft: networkPlayDraftOf(saved)};
    }

    private async saveNetwork(): Promise<void> {
        const store = this.services.networkPlay;
        const settings = this.networkCheck()?.settings;
        if (store === undefined || settings === undefined) return;
        const saved = await store.save(settings);
        this.network = {kind: "loaded", saved, draft: networkPlayDraftOf(saved)};
        this.revision++;
        this.services.report("info", NETWORK_SAVED_TEXT);
    }

    private async saveInputMap(): Promise<boolean> {
        const inputMap = this.inputMap;
        if (inputMap.kind !== "loaded") return false;
        const text = inputMapText(inputMap.draft);
        if (!await this.write("inputMap", inputMap.path, text, inputMap.version)) return false;
        this.inputMap = {...inputMap, savedText: text, version: await projectFileVersionOf(text), saved: inputMap.draft};
        this.changedOnDisk.delete("inputMap");
        this.services.report("info", `Saved the input map ${inputMap.path}`);
        return true;
    }

    private async saveManifest(): Promise<boolean> {
        const manifest = this.manifest, check = this.manifestCheck();
        if (manifest?.kind !== "loaded" || check === undefined || !check.valid) return false;
        if (!await this.writeManifest(check.text, manifest.version)) return false;
        await this.afterManifestSaved();
        return true;
    }

    private async writeManifest(text: string, loadedVersion: ProjectFileVersion): Promise<boolean> {
        if (!await this.write("manifest", PROJECT_MANIFEST_FILE, text, loadedVersion)) return false;
        const opened = openManifestDraft(text);
        if (opened.ok) this.manifest = {kind: "loaded", savedText: text, version: await projectFileVersionOf(text), draft: opened.draft};
        this.revision++;
        this.changedOnDisk.delete("manifest");
        this.services.report("info", `Saved ${PROJECT_MANIFEST_FILE}`);
        return true;
    }

    private async afterManifestSaved(): Promise<void> {
        await this.services.manifestSaved?.();
        await this.generate();
    }

    private async generate(): Promise<void> {
        const generate = this.services.generate;
        if (generate === undefined) {
            this.services.report("info", GENERATE_UNAVAILABLE_TEXT);
            return;
        }
        let report: GenerateProjectReport;
        try {
            report = await generate();
        } catch (error) {
            report = {ok: false, errors: [errorText(error)]};
        }
        for (const line of generateReportLines(report)) this.services.report(line.level, line.text);
    }
}
