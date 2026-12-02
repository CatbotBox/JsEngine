import {Resource} from "@jsengine/engine/core";
import type {EditorEvent, EditorRequest, EditorResultOf} from "../../editorProtocol";
import {ProjectPlay} from "../../model/projectPlay";
import {PROJECT_WORLD_NOT_RUNNING} from "../../model/projectPlayWorld";
import type {ProjectPlayWorld, ProjectWorldChange} from "../../model/projectPlayWorld";
import {ProjectWorldConsole} from "../../model/projectWorldConsole";
import {ProjectWorldInput} from "../../model/projectWorldInput";
import type {ProjectWorldSession} from "../../model/projectWorldSession";
import type {StackMapper} from "../../model/stackMapper";

export type EditorAppProjectSession = Pick<ProjectWorldSession, "running" | "request" | "frames" | "sendInput" | "dispose">;

export class EditorAppProject extends Resource implements ProjectPlayWorld {
    public readonly console = new ProjectWorldConsole(Date.now);
    public readonly play = new ProjectPlay(this, (level, text) => this.console.notice(level, text));
    public readonly gameInput = new ProjectWorldInput();
    public session: EditorAppProjectSession | undefined = undefined;
    public stackMapper: StackMapper | undefined = undefined;

    public get running(): boolean {
        return this.session?.running === true;
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        const session = this.session;
        return session === undefined ? Promise.reject(new Error(PROJECT_WORLD_NOT_RUNNING)) : session.request(request);
    }

    public receive(event: EditorEvent): void {
        this.console.receive(event);
        this.play.receive(event);
    }

    public worldChanged(change: ProjectWorldChange): void {
        this.play.worldChanged(change);
        this.gameInput.worldChanged();
    }
}
