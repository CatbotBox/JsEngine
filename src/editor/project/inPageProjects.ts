export interface ExampleProject {
    readonly name: string;
    readonly title: string;
    readonly description: string;
}

export interface ExampleProjectFile extends ExampleProject {
    readonly filesUrl: string;
}

export interface InPageProjectsManifest {
    readonly serverUrl: string;
    readonly engineUrl: string;
    readonly engineSourcesUrl: string;
    readonly websitePartsUrl: string;
    readonly examples: readonly ExampleProjectFile[];
}

export const IN_PAGE_PROJECTS_FOLDER = "inPage";
export const IN_PAGE_PROJECTS_MANIFEST_FILE = "manifest.json";
export const IN_PAGE_PROJECTS_MANIFEST = `${IN_PAGE_PROJECTS_FOLDER}/${IN_PAGE_PROJECTS_MANIFEST_FILE}`;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
    return typeof value === "object" && value !== null;
}

export function isExampleProject(value: unknown): value is ExampleProject {
    return isRecord(value) && typeof value.name === "string" && typeof value.title === "string" && typeof value.description === "string";
}

export function isInPageProjectsManifest(value: unknown): value is InPageProjectsManifest {
    return isRecord(value) && typeof value.serverUrl === "string" && typeof value.engineUrl === "string" && typeof value.engineSourcesUrl === "string" && typeof value.websitePartsUrl === "string"
        && Array.isArray(value.examples) && value.examples.every(example => isExampleProject(example) && typeof (example as Partial<ExampleProjectFile>).filesUrl === "string");
}
