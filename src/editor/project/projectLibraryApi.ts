import type {NewProjectTemplate} from "./newProjectTemplates";

export const ProjectOrigin = {
    Own: "own",
    SomebodyElse: "somebodyElse",
} as const;

export type ProjectOrigin = typeof ProjectOrigin[keyof typeof ProjectOrigin];

export const StorageTrouble = {
    None: "none",
    Refused: "refused",
    NearlyFull: "nearlyFull",
    Full: "full",
} as const;

export type StorageTrouble = typeof StorageTrouble[keyof typeof StorageTrouble];

export interface ProjectFolder {
    readonly id: number;
    readonly name: string;
}

export interface LibraryProject {
    readonly id: string;
    readonly name: string;
    readonly createdAtMs: number;
    readonly changedAtMs: number;
    readonly exportedAtMsOrNull: number | null;
    readonly origin: ProjectOrigin;
    readonly mayRun: boolean;
    readonly inFolder?: ProjectFolder;
}

export interface LibraryStorage {
    readonly trouble: StorageTrouble;
    readonly keptByBrowser: boolean;
    readonly usedBytes: number;
    readonly offeredBytes: number;
}

export interface ProjectLibrary {
    readonly projects: readonly LibraryProject[];
    readonly storage: LibraryStorage;
}

export interface NewLibraryProject {
    readonly name: string;
    readonly template: NewProjectTemplate;
}

export const PROJECT_LIBRARY_ROUTE = "library";
export const PROJECT_EXPORT_ROUTE = "export";
export const LibraryAction = {
    Copy: "copy",
    Example: "example",
    Rename: "rename",
    Delete: "delete",
    Import: "import",
    Export: "export",
    AllowCode: "allow-code",
    OpenFolder: "open-folder",
} as const;

export type LibraryAction = typeof LibraryAction[keyof typeof LibraryAction];

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
    return typeof value === "object" && value !== null;
}

function isOneOf(value: unknown, values: Readonly<Record<string, string>>): boolean {
    return typeof value === "string" && Object.values(values).includes(value);
}

function isProjectFolderOrNone(value: unknown): boolean {
    return value === undefined || (isRecord(value) && typeof value.id === "number" && typeof value.name === "string");
}

export function isLibraryProject(value: unknown): value is LibraryProject {
    return isRecord(value) && typeof value.id === "string" && typeof value.name === "string" && typeof value.createdAtMs === "number" && typeof value.changedAtMs === "number"
        && (value.exportedAtMsOrNull === null || typeof value.exportedAtMsOrNull === "number") && isOneOf(value.origin, ProjectOrigin) && typeof value.mayRun === "boolean" && isProjectFolderOrNone(value.inFolder);
}

export function isProjectLibrary(value: unknown): value is ProjectLibrary {
    return isRecord(value) && Array.isArray(value.projects) && value.projects.every(isLibraryProject) && isRecord(value.storage) && isOneOf(value.storage.trouble, StorageTrouble)
        && typeof value.storage.keptByBrowser === "boolean" && typeof value.storage.usedBytes === "number" && typeof value.storage.offeredBytes === "number";
}
