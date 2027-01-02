import {errorText} from "../../engine/debugging/errorText";
import {projectNameProblem} from "../../engine/project/projectManifest";
import type {ExampleProject} from "../project/inPageProjects";
import type {LibraryProject, LibraryStorage, ProjectLibrary} from "../project/projectLibraryApi";
import type {ProjectLibraryClient} from "../project/projectLibraryClient";
import {PROJECT_ZIP_ENDING} from "../project/projectZip";
import type {EditorPrompts} from "./editorPrompts";
import {newProjectFolderName} from "./newProjectForm";
import {CHOOSE_A_FOLDER, FORGET_FOLDER_TEXT, folderRefused, folderStays, LOOK_ONLY_TEXT, RUN_CODE_QUESTION, RUN_CODE_TEXT, RUN_CODE_TITLE} from "./projectLibraryTexts";

export interface HostFileAccess {
    readonly offered: boolean;
    pick(endings: readonly string[]): Promise<{readonly name: string, readonly bytes: Uint8Array} | undefined>;
    save(name: string, bytes: Uint8Array): Promise<void>;
    keepStorage(): Promise<boolean>;
}

export interface HostFolderAccess {
    offered(): Promise<boolean>;
    pick(): Promise<{readonly id: number, readonly name: string} | undefined>;
    allow(folderId: number): Promise<boolean>;
}

export interface ProjectLibraryPlace {
    readonly client: ProjectLibraryClient;
    readonly examples: readonly ExampleProject[];
    readonly onPhone: boolean;
    readonly files: HostFileAccess;
    readonly folders?: HostFolderAccess;
    readonly prompts: EditorPrompts;
}

export const PROJECTS_PER_PAGE = 5;
export const PROJECT_NAME_NEEDED = "Type a name for the project first";

const NO_PROJECTS: readonly LibraryProject[] = [];
const RUN = "run", LOOK = "look", DELETE = "delete", EXPORT_FIRST = "export";

export function projectZipName(name: string): string {
    return newProjectFolderName(name) + PROJECT_ZIP_ENDING;
}

export async function agreedToCode(prompts: EditorPrompts): Promise<"run" | "look" | undefined> {
    return await prompts.askForChoice<"run" | "look">({title: RUN_CODE_TITLE, message: RUN_CODE_QUESTION, choices: [{label: RUN_CODE_TEXT, value: RUN}, {label: LOOK_ONLY_TEXT, value: LOOK, primary: true}]});
}

export class ProjectLibraryModel {
    public readonly examples: readonly ExampleProject[];
    public readonly onPhone: boolean;
    private library: ProjectLibrary | undefined;
    private shownProblem: string | undefined;
    private workingOn: string | undefined;
    private firstShown = 0;
    private askedToKeep = false;
    private mayOpenFolders = false;

    public constructor(private readonly place: ProjectLibraryPlace) {
        this.examples = place.examples;
        this.onPhone = place.onPhone;
    }

    public get projects(): readonly LibraryProject[] {
        return this.library?.projects ?? NO_PROJECTS;
    }

    public get shown(): readonly LibraryProject[] {
        return this.projects.slice(this.firstShown, this.firstShown + PROJECTS_PER_PAGE);
    }

    public get storage(): LibraryStorage | undefined {
        return this.library?.storage;
    }

    public get problem(): string | undefined {
        return this.shownProblem;
    }

    public get busy(): string | undefined {
        return this.workingOn;
    }

    public get offersFolders(): boolean {
        return this.mayOpenFolders;
    }

    public get hasNewer(): boolean {
        return this.firstShown > 0;
    }

    public get hasOlder(): boolean {
        return this.firstShown + PROJECTS_PER_PAGE < this.projects.length;
    }

    public showNewer(): void {
        this.firstShown = Math.max(0, this.firstShown - PROJECTS_PER_PAGE);
    }

    public showOlder(): void {
        if (this.hasOlder) this.firstShown += PROJECTS_PER_PAGE;
    }

    public async refresh(): Promise<void> {
        [this.library, this.mayOpenFolders] = await Promise.all([this.place.client.library(), this.place.folders?.offered() ?? false]);
        if (this.firstShown >= this.projects.length) this.firstShown = 0;
    }

    public copyExample(example: ExampleProject): Promise<LibraryProject | undefined> {
        return this.working(`Copying ${example.title}…`, () => this.place.client.copyExample(example.name));
    }

    public async rename(project: LibraryProject): Promise<void> {
        const name = await this.place.prompts.askForText({title: "Rename Project", label: "Name", initialValue: project.name, confirmText: "Rename", validate: value => projectNameProblem(value) === undefined ? undefined : PROJECT_NAME_NEEDED});
        if (name !== undefined && name.trim() !== project.name) await this.working(`Renaming ${project.name}…`, () => this.place.client.rename(project.id, name.trim()));
    }

    public async duplicate(project: LibraryProject): Promise<void> {
        await this.working(`Copying ${project.name}…`, () => this.place.client.copy(project.id));
    }

    public async delete(project: LibraryProject): Promise<void> {
        if (project.inFolder !== undefined) return await this.forgetFolder(project, project.inFolder.name);
        const kept = project.exportedAtMsOrNull !== null && project.exportedAtMsOrNull >= project.changedAtMs ? "You have exported it since its last change." : "You have not exported it since its last change.";
        const answer = await this.place.prompts.askForChoice<typeof DELETE | typeof EXPORT_FIRST>({
            title: `Delete ${project.name}?`,
            message: `This deletes the project from this browser for good. ${kept}`,
            choices: [{label: "Export It First", value: EXPORT_FIRST, primary: true}, {label: "Delete", value: DELETE}],
        });
        if (answer === EXPORT_FIRST) await this.export(project);
        if (answer === DELETE) await this.working(`Deleting ${project.name}…`, () => this.place.client.delete(project.id));
    }

    public async allowCode(id: string): Promise<void> {
        await this.place.client.allowCode(id);
    }

    public async export(project: LibraryProject): Promise<void> {
        await this.working(`Exporting ${project.name}…`, async () => this.place.files.save(projectZipName(project.name), await this.place.client.zipOf(project.id)));
    }

    public async import(): Promise<LibraryProject | undefined> {
        let imported: LibraryProject | undefined;
        await this.working("Choose a zip with a project…", async () => {
            const file = await this.place.files.pick([PROJECT_ZIP_ENDING]);
            if (file === undefined) return;
            this.workingOn = `Importing ${file.name}…`;
            imported = await this.place.client.import(file.bytes);
        });
        return imported;
    }

    public async openFolder(): Promise<LibraryProject | undefined> {
        return await this.working(CHOOSE_A_FOLDER, async () => {
            const folder = await this.place.folders?.pick();
            if (folder === undefined) return undefined;
            this.workingOn = `Looking into ${folder.name}…`;
            return await this.place.client.openFolder(folder.id);
        });
    }

    public async allowed(project: LibraryProject): Promise<LibraryProject | undefined> {
        const {inFolder} = project, {folders} = this.place;
        if (inFolder === undefined || folders === undefined) return project;
        return await this.working(`Asking for the folder ${inFolder.name}…`, async () => {
            if (await folders.allow(inFolder.id)) return project;
            throw new Error(folderRefused(inFolder.name));
        });
    }

    public async askToKeepStorage(): Promise<void> {
        if (this.askedToKeep || this.storage?.keptByBrowser === true || !this.place.files.offered) return;
        this.askedToKeep = true;
        await this.place.files.keepStorage().catch(() => false);
    }

    private async forgetFolder(project: LibraryProject, folderName: string): Promise<void> {
        const answer = await this.place.prompts.askForChoice<typeof DELETE>({title: `Remove ${project.name} from the list?`, message: folderStays(folderName), choices: [{label: FORGET_FOLDER_TEXT, value: DELETE, primary: true}]});
        if (answer === DELETE) await this.working(`Removing ${project.name} from the list…`, () => this.place.client.delete(project.id));
    }

    private async working<Result>(text: string, work: () => Promise<Result>): Promise<Result | undefined> {
        if (this.workingOn !== undefined) return undefined;
        this.workingOn = text;
        this.shownProblem = undefined;
        void this.askToKeepStorage();
        try {
            return await work();
        } catch (error) {
            this.shownProblem = errorText(error);
            return undefined;
        } finally {
            await this.refresh().catch(() => undefined);
            this.workingOn = undefined;
        }
    }
}
