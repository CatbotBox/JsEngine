import {HttpError} from "../../editor/desktop/httpError";
import {newProjectFolderName, typedNameProblem} from "../../editor/model/newProjectForm";
import type {ExampleProject} from "../../editor/project/inPageProjects";
import {ProjectOrigin, StorageTrouble} from "../../editor/project/projectLibraryApi";
import type {LibraryProject, LibraryStorage, NewLibraryProject, ProjectLibrary} from "../../editor/project/projectLibraryApi";
import {HTTP_NOT_FOUND} from "../../editor/project/projectServerApi";
import {projectFilesInZip, projectZipOf} from "../../editor/project/projectZip";
import {ZipProblem} from "../../editor/project/zipReading";
import {characterCount, oneLineText} from "../../engine/project/oneLineText";
import {MAX_PROJECT_NAME_CHARACTERS, PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import {starterProjectFiles} from "../newProject/starterProjectFiles";
import type {ProjectLocks, ReleaseProject} from "./projectLocks";
import {NO_ENTRY_CHANGES, ProjectIdTakenError, StorageFullError} from "./projectStore";
import type {EntryChanges, ProjectStore, StoredEntry} from "./projectStore";
import type {StorageRoomReading} from "./storageRoom";

export type ProjectBytes = Readonly<Record<string, Uint8Array<ArrayBuffer>>>;

export interface ProjectLibraryOptions {
    readonly store: ProjectStore;
    readonly keepsProjects: boolean;
    readonly locks: ProjectLocks;
    readonly room: StorageRoomReading;
    readonly examples: readonly ExampleProject[];
    readonly readExample: (name: string) => Promise<ProjectBytes>;
    readonly nowMs: () => number;
}

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const HTTP_STORAGE_FULL = 507;
const MEGABYTE = 1_000_000;
const ROOM_NEEDED_BYTES = 50 * MEGABYTE;
const USED_PART_TO_WARN_AT = 0.9;
const STORAGE_OVERHEAD = 1.2;
const JSON_INDENT = 2;
const FIRST_NUMBERED_NAME = 2;
const ID_BYTES = 8;
const HEX_RADIX = 16;
const HEX_DIGITS_PER_BYTE = 2;
const MAX_ID_NAME_CHARACTERS = 40;
const ID_SEPARATOR = "-";
const MAX_LISTED_PROBLEMS = 3;
const MAX_ZIP_PROBLEM_CHARACTERS = 400;

export const OPEN_ELSEWHERE = "This project is open in another tab. Go on there, or close it there first.";
export const STORAGE_FULL = "The browser's storage is full, so this was not saved. Your change is still here: export or delete a project, or free space on this computer, and save again.";
export const PROJECT_NAME_NEEDED = "The project needs a name.";

function textBytes(text: string): Uint8Array<ArrayBuffer> {
    return new TextEncoder().encode(text);
}

function withName(manifest: Uint8Array, name: string): Uint8Array<ArrayBuffer> {
    const fields = JSON.parse(new TextDecoder().decode(manifest)) as Readonly<Record<string, unknown>>;
    return textBytes(`${JSON.stringify({...fields, name}, null, JSON_INDENT)}\n`);
}

function newIdFor(name: string): string {
    const digits = [...crypto.getRandomValues(new Uint8Array(ID_BYTES))].map(byte => byte.toString(HEX_RADIX).padStart(HEX_DIGITS_PER_BYTE, "0")).join("");
    return [...[...newProjectFolderName(name)].slice(0, MAX_ID_NAME_CHARACTERS), ID_SEPARATOR, digits].join("");
}

function nameIn(manifest: Uint8Array | null | undefined): string | undefined {
    if (manifest === null || manifest === undefined) return undefined;
    const validation = validateProjectManifest(new TextDecoder().decode(manifest));
    return validation.ok ? validation.manifest.name : undefined;
}

export class ProjectLibraryKeeper {
    private readonly held = new Map<string, ReleaseProject>();
    private storageWasFull = false;

    public constructor(private readonly options: ProjectLibraryOptions) {
    }

    public async library(): Promise<ProjectLibrary> {
        const projects = [...await this.options.store.projects()].sort((a, b) => b.changedAtMs - a.changedAtMs);
        return {projects, storage: await this.storage()};
    }

    public async projectOrNone(id: string): Promise<LibraryProject | undefined> {
        return (await this.options.store.projects()).find(project => project.id === id);
    }

    public async project(id: string): Promise<LibraryProject> {
        const project = await this.projectOrNone(id);
        if (project === undefined) throw new HttpError(HTTP_NOT_FOUND, `There is no project ${id} in this browser.`);
        return project;
    }

    public async create({name, template}: NewLibraryProject): Promise<LibraryProject> {
        this.requireName(name);
        return await this.added(name, this.entriesOf(Object.fromEntries(starterProjectFiles(name.trim(), template).map(({path, contents}) => [path, textBytes(contents)]))), ProjectOrigin.Own);
    }

    public isExample(name: string): boolean {
        return this.options.examples.some(example => example.name === name);
    }

    public async copyExample(name: string): Promise<LibraryProject> {
        const example = this.options.examples.find(each => each.name === name);
        if (example === undefined) throw new HttpError(HTTP_NOT_FOUND, `${name} is not one of the examples: ${this.options.examples.map(each => each.name).join(", ")}`);
        return await this.added(example.title, this.entriesOf(await this.options.readExample(name)), ProjectOrigin.Own, {copiedExample: name});
    }

    public async latestCopyOfExample(name: string): Promise<LibraryProject | undefined> {
        return (await this.library()).projects.find(project => project.copiedExample === name);
    }

    public async copy(id: string): Promise<LibraryProject> {
        const project = await this.project(id);
        return await this.added(project.name, await this.options.store.entriesOf(id), project.origin, {mayRun: project.mayRun});
    }

    public async import(zip: Uint8Array<ArrayBuffer>): Promise<LibraryProject> {
        const files = await projectFilesInZip(zip).catch((error: unknown): never => {
            throw error instanceof ZipProblem ? new HttpError(HTTP_BAD_REQUEST, oneLineText(error.message, MAX_ZIP_PROBLEM_CHARACTERS)) : error;
        });
        const validation = validateProjectManifest(new TextDecoder().decode(files[PROJECT_MANIFEST_FILE]), path => files[path] !== undefined || path.startsWith("generated/"));
        if (!validation.ok) throw new HttpError(HTTP_BAD_REQUEST, `The project in the zip has problems: ${validation.problems.slice(0, MAX_LISTED_PROBLEMS).join("; ")}`);
        await this.requireRoomFor(Object.values(files).reduce((sum, bytes) => sum + bytes.length, 0));
        return await this.added(validation.manifest.name, this.entriesOf(files), ProjectOrigin.SomebodyElse);
    }

    public async rename(id: string, name: string): Promise<LibraryProject> {
        this.requireName(name);
        return await this.whileHeld(id, async project => {
            const manifest = (await this.options.store.entriesOf(id)).find(entry => entry.path === PROJECT_MANIFEST_FILE)?.bytesOrNullForFolder;
            if (manifest === undefined || manifest === null) throw new HttpError(HTTP_CONFLICT, `The project has no ${PROJECT_MANIFEST_FILE}, which holds its name.`);
            return await this.keep(project, {written: [{path: PROJECT_MANIFEST_FILE, bytesOrNullForFolder: withName(manifest, name.trim()), writtenAtMs: this.options.nowMs()}], removed: []});
        });
    }

    public async delete(id: string): Promise<void> {
        await this.whileHeld(id, () => this.options.store.remove(id));
    }

    public async allowCode(id: string): Promise<LibraryProject> {
        const allowed = {...await this.project(id), mayRun: true};
        await this.stored(() => this.options.store.change(allowed, NO_ENTRY_CHANGES));
        return allowed;
    }

    public async zipOf(id: string): Promise<Uint8Array<ArrayBuffer>> {
        const project = await this.project(id), files = (await this.options.store.entriesOf(id)).flatMap(({path, bytesOrNullForFolder, writtenAtMs}) => bytesOrNullForFolder === null ? [] : [{path, bytes: bytesOrNullForFolder, modifiedMs: writtenAtMs}]);
        const zip = await projectZipOf(newProjectFolderName(project.name), files);
        await this.options.store.change({...await this.project(id), exportedAtMsOrNull: this.options.nowMs()}, NO_ENTRY_CHANGES).catch(() => undefined);
        return zip;
    }

    public async hold(id: string): Promise<void> {
        if (this.held.has(id)) return;
        const release = await this.options.locks.holdOrNone(id);
        if (release === undefined) throw new HttpError(HTTP_CONFLICT, OPEN_ELSEWHERE);
        this.held.set(id, release);
    }

    public release(id: string): void {
        this.held.get(id)?.();
        this.held.delete(id);
    }

    public entries(id: string): Promise<readonly StoredEntry[]> {
        return this.options.store.entriesOf(id);
    }

    public async keep(project: LibraryProject, changes: EntryChanges): Promise<LibraryProject> {
        const manifest = changes.written.find(entry => entry.path === PROJECT_MANIFEST_FILE)?.bytesOrNullForFolder;
        const {exportedAtMsOrNull, mayRun} = await this.project(project.id);
        const changed = {...project, exportedAtMsOrNull, mayRun, name: nameIn(manifest) ?? project.name, changedAtMs: this.options.nowMs()};
        await this.stored(() => this.options.store.change(changed, changes));
        return changed;
    }

    private async whileHeld<Result>(id: string, work: (project: LibraryProject) => Promise<Result>): Promise<Result> {
        const project = await this.project(id), heldBefore = this.held.has(id);
        await this.hold(id);
        try {
            return await work(project);
        } finally {
            if (!heldBefore) this.release(id);
        }
    }

    private async added(name: string, entries: readonly StoredEntry[], origin: ProjectOrigin, facts: Partial<Pick<LibraryProject, "mayRun" | "copiedExample">> = {}): Promise<LibraryProject> {
        const names = new Set((await this.options.store.projects()).map(project => project.name)), nowMs = this.options.nowMs();
        const wantedName = oneLineText(name, MAX_PROJECT_NAME_CHARACTERS), freeName = this.firstFree(wantedName, names);
        const named = freeName === name.trim() && nameIn(entries.find(entry => entry.path === PROJECT_MANIFEST_FILE)?.bytesOrNullForFolder) === freeName ? entries
            : entries.map(entry => entry.path === PROJECT_MANIFEST_FILE && entry.bytesOrNullForFolder !== null ? {...entry, bytesOrNullForFolder: withName(entry.bytesOrNullForFolder, freeName)} : entry);
        for (;;) {
            const project: LibraryProject = {id: newIdFor(freeName), name: freeName, createdAtMs: nowMs, changedAtMs: nowMs, exportedAtMsOrNull: null, origin, mayRun: origin === ProjectOrigin.Own, ...facts};
            try {
                await this.stored(() => this.options.store.add(project, named));
                return project;
            } catch (error) {
                if (!(error instanceof ProjectIdTakenError)) throw error;
            }
        }
    }

    private firstFree(wanted: string, taken: ReadonlySet<string>): string {
        if (!taken.has(wanted)) return wanted;
        for (let number = FIRST_NUMBERED_NAME; ; number++) {
            const ending = ` ${number}`, numbered = [...wanted].slice(0, MAX_PROJECT_NAME_CHARACTERS - characterCount(ending)).join("") + ending;
            if (!taken.has(numbered)) return numbered;
        }
    }

    private entriesOf(files: ProjectBytes): StoredEntry[] {
        return Object.entries(files).map(([path, bytesOrNullForFolder]) => ({path, bytesOrNullForFolder, writtenAtMs: this.options.nowMs()}));
    }

    private requireName(name: string): void {
        const problem = typedNameProblem(name, PROJECT_NAME_NEEDED);
        if (problem !== undefined) throw new HttpError(HTTP_BAD_REQUEST, problem);
    }

    private async requireRoomFor(bytes: number): Promise<void> {
        const {usedBytes, offeredBytes} = await this.options.room();
        if (offeredBytes === 0 || usedBytes + bytes * STORAGE_OVERHEAD <= offeredBytes) return;
        throw new HttpError(HTTP_STORAGE_FULL, `The project needs about ${Math.ceil(bytes / MEGABYTE)} MB, and this browser has less than that left for the editor.`);
    }

    private async stored(write: () => Promise<void>): Promise<void> {
        try {
            await write();
            this.storageWasFull = false;
        } catch (error) {
            if (!(error instanceof StorageFullError)) throw error;
            this.storageWasFull = true;
            throw new HttpError(HTTP_STORAGE_FULL, STORAGE_FULL);
        }
    }

    private async storage(): Promise<LibraryStorage> {
        const room = await this.options.room();
        return {...room, trouble: this.troubleWith(room)};
    }

    private troubleWith({usedBytes, offeredBytes}: {readonly usedBytes: number, readonly offeredBytes: number}): StorageTrouble {
        if (!this.options.keepsProjects) return StorageTrouble.Refused;
        if (this.storageWasFull) return StorageTrouble.Full;
        if (offeredBytes === 0) return StorageTrouble.None;
        return offeredBytes - usedBytes < ROOM_NEEDED_BYTES || usedBytes > offeredBytes * USED_PART_TO_WARN_AT ? StorageTrouble.NearlyFull : StorageTrouble.None;
    }
}
