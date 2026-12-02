import {Resource} from "@jsengine/engine/core";
import type {EditorEvent, EditorRequest, EditorResultOf} from "../../editorProtocol";
import {noPreviewAudioContext} from "../../model/audioClipPreview";
import type {EntityRemap} from "../../model/editorSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {errorText} from "../../model/errorText";
import {MemoryEditorStorage} from "../../model/memoryEditorStorage";
import type {ProjectPanel} from "../../model/projectPanel";
import {ProjectPlay} from "../../model/projectPlay";
import {PROJECT_WORLD_NOT_RUNNING} from "../../model/projectPlayWorld";
import type {ProjectPlayWorld, ProjectWorldChange} from "../../model/projectPlayWorld";
import {ProjectWorldConsole} from "../../model/projectWorldConsole";
import {ProjectWorldInput} from "../../model/projectWorldInput";
import type {ProjectWorldSession} from "../../model/projectWorldSession";
import {ProjectWorldWorkspace} from "../../model/projectWorldWorkspace";
import type {StackMapper} from "../../model/stackMapper";
import {EditorAppCommands} from "./editorAppCommands";
import {EditorAppPrompts} from "./editorAppPrompts";

export type EditorAppProjectSession = Pick<ProjectWorldSession, "running" | "request" | "frames" | "sendInput" | "dispose" | "editorSessionOver">;

const NO_REMAP: EntityRemap = new Map();

export class EditorAppProject extends Resource implements ProjectPlayWorld {
    public readonly console = new ProjectWorldConsole(Date.now);
    public readonly play = new ProjectPlay(this, (level, text) => this.console.notice(level, text));
    public readonly gameInput = new ProjectWorldInput();
    public readonly prompts = new EditorAppPrompts();
    public readonly workspaceHost = new ProjectWorldWorkspace({
        storage: new MemoryEditorStorage(),
        prompts: this.prompts,
        createPreviewAudioContext: noPreviewAudioContext,
        consoleLog: this.console.log,
    });
    public readonly commands = new EditorAppCommands(() => this.workspace, () => this.projectPanel);
    public session: EditorAppProjectSession | undefined = undefined;
    public projectPanel: ProjectPanel | undefined = undefined;
    public stackMapper: StackMapper | undefined = undefined;

    public get running(): boolean {
        return this.session?.running === true;
    }

    public get workspace(): EditorWorkspace | undefined {
        return this.workspaceHost.workspace;
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        const session = this.session;
        return session === undefined ? Promise.reject(new Error(PROJECT_WORLD_NOT_RUNNING)) : session.request(request);
    }

    public receive(event: EditorEvent): void {
        if (this.workspace === undefined) this.console.receive(event);
        this.play.receive(event);
        this.workspaceHost.receive(event);
    }

    public worldChanged(change: ProjectWorldChange, remap: EntityRemap = NO_REMAP): void {
        this.play.worldChanged(change);
        this.gameInput.worldChanged();
        const session = this.session?.editorSessionOver(this.workspaceHost.events);
        this.workspaceHost.sessionChanged(change, session, remap).catch(error => this.console.notice("error", errorText(error)));
    }

    public dispose(): void {
        this.session?.dispose();
        this.session = undefined;
        this.projectPanel?.dispose();
        this.projectPanel = undefined;
        this.workspaceHost.dispose();
    }
}
