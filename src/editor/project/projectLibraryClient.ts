import {responseFailure} from "./httpFetch";
import type {HttpFetch, HttpResponseLike} from "./httpFetch";
import {isLibraryProject, isProjectLibrary, LibraryAction, PROJECT_EXPORT_ROUTE, PROJECT_LIBRARY_ROUTE} from "./projectLibraryApi";
import type {LibraryProject, ProjectLibrary} from "./projectLibraryApi";
import {projectApiError, projectApiUrl} from "./projectServerApi";

const JSON_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/json"};

async function answered(response: HttpResponseLike): Promise<HttpResponseLike> {
    if (response.ok) return response;
    const failure = await responseFailure(response);
    throw projectApiError(failure.message, failure);
}

export async function exportedProject(fetch: HttpFetch, projectId: string): Promise<Uint8Array> {
    return new Uint8Array(await (await answered(await fetch(projectApiUrl(`${encodeURIComponent(projectId)}/${PROJECT_EXPORT_ROUTE}`)))).arrayBuffer());
}

export class ProjectLibraryClient {
    public constructor(private readonly fetch: HttpFetch) {
    }

    public async library(): Promise<ProjectLibrary> {
        const library = JSON.parse(await (await answered(await this.fetch(projectApiUrl(PROJECT_LIBRARY_ROUTE)))).text()) as unknown;
        if (!isProjectLibrary(library)) throw new Error("the list of projects cannot be read");
        return library;
    }

    public copyExample(name: string): Promise<LibraryProject> {
        return this.project(LibraryAction.Example, {name});
    }

    public copy(id: string): Promise<LibraryProject> {
        return this.project(LibraryAction.Copy, {id});
    }

    public rename(id: string, name: string): Promise<LibraryProject> {
        return this.project(LibraryAction.Rename, {id, name});
    }

    public allowCode(id: string): Promise<LibraryProject> {
        return this.project(LibraryAction.AllowCode, {id});
    }

    public openFolder(folderId: number): Promise<LibraryProject> {
        return this.project(LibraryAction.OpenFolder, {folderId});
    }

    public async delete(id: string): Promise<void> {
        await this.post(LibraryAction.Delete, JSON.stringify({id}));
    }

    public async import(zip: Uint8Array): Promise<LibraryProject> {
        return this.projectIn(await this.post(LibraryAction.Import, zip));
    }

    public async zipOf(id: string): Promise<Uint8Array> {
        return new Uint8Array(await (await this.post(LibraryAction.Export, JSON.stringify({id}))).arrayBuffer());
    }

    private async project(action: LibraryAction, body: Readonly<Record<string, string | number>>): Promise<LibraryProject> {
        return await this.projectIn(await this.post(action, JSON.stringify(body)));
    }

    private async projectIn(response: HttpResponseLike): Promise<LibraryProject> {
        const project = JSON.parse(await response.text()) as unknown;
        if (!isLibraryProject(project)) throw new Error("the project cannot be read");
        return project;
    }

    private async post(action: LibraryAction, body: string | Uint8Array): Promise<HttpResponseLike> {
        return await answered(await this.fetch(projectApiUrl(`${PROJECT_LIBRARY_ROUTE}/${action}`), {method: "POST", body, headers: JSON_HEADERS}));
    }
}
