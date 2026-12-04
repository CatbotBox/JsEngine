import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {EditorEvent} from "../editorProtocol";
import type {NetworkPlaySettingsStore} from "../project/networkPlaySettings";
import type {NetworkPlayChannel, NetworkPlayClientStart, NetworkPlaySessions} from "./networkPlaySessions";
import {followSavedNetworkConditions, isPlayStopped, networkPlaySessionsOver} from "./networkPlayWorlds";
import type {NetworkPlayClientWorld, NetworkPlayNotice} from "./networkPlayWorlds";
import {ProjectClientViews} from "./projectClientViews";
import type {ProjectClientView} from "./projectClientViews";
import type {ProjectWorldFrame, ProjectWorldFrames} from "./projectWorldFrames";
import {PROJECT_WORLD_QUIT_TEXT} from "./projectWorldWorker";
import type {ProjectWorldNetworkJoin, ProjectWorldWorker} from "./projectWorldWorker";

export interface ProjectClientWorldEvents {
    readonly frame: (world: ProjectWorldWorker, frame: ProjectWorldFrame) => void;
    readonly failed: (world: ProjectWorldWorker, text: string) => void;
}

export type ProjectClientWorldStarter = (join: ProjectWorldNetworkJoin, frames: ProjectWorldFrames, events: ProjectClientWorldEvents) => Promise<ProjectWorldWorker>;

export interface ProjectNetworkPlayWorlds {
    readonly backend: RenderBackendKind;
    readonly server: () => ProjectWorldWorker | undefined;
    readonly startClient: ProjectClientWorldStarter;
    readonly notice: NetworkPlayNotice;
    readonly channel?: () => NetworkPlayChannel<MessagePort>;
}

function messageChannel(): NetworkPlayChannel<MessagePort> {
    return new MessageChannel();
}

function nothingToStop(): void {
}

export class ProjectNetworkPlay {
    public readonly views: ProjectClientViews;
    public readonly sessions: NetworkPlaySessions<MessagePort, ProjectClientView>;
    private store: NetworkPlaySettingsStore | undefined;
    private stopFollowingSaves: () => void = nothingToStop;

    public constructor(private readonly worlds: ProjectNetworkPlayWorlds) {
        this.views = new ProjectClientViews(worlds.backend);
        this.sessions = networkPlaySessionsOver<MessagePort, ProjectClientView>({
            settings: () => this.store,
            server: () => worlds.server(),
            channel: worlds.channel ?? messageChannel,
            views: this.views,
            startClient: start => this.startClient(start),
            notice: worlds.notice,
        });
    }

    public get settings(): NetworkPlaySettingsStore | undefined {
        return this.store;
    }

    public useSettings(store: NetworkPlaySettingsStore): void {
        this.stopFollowingSaves();
        this.store = store;
        this.stopFollowingSaves = followSavedNetworkConditions(store, this.sessions);
    }

    public serverEvent(event: EditorEvent): void {
        if (isPlayStopped(event)) this.sessions.stopped();
    }

    public dispose(): void {
        this.sessions.stopped();
        this.stopFollowingSaves();
        this.stopFollowingSaves = nothingToStop;
    }

    private async startClient(start: NetworkPlayClientStart<MessagePort, ProjectClientView>): Promise<NetworkPlayClientWorld> {
        const view = start.slot;
        const world = await this.worlds.startClient({port: start.port, conditions: start.conditions}, view.frames, {
            frame: (_from, frame) => {
                if (this.views.isOpen(view)) view.frames.receive(frame);
                else frame.release();
            },
            failed: (_from, text) => {
                if (text !== PROJECT_WORLD_QUIT_TEXT) this.worlds.notice("error", `${start.label} stopped: ${text}`);
                start.ended();
            },
        });
        view.attach(world);
        return {
            client: world.client,
            events: world.events,
            setNetworkConditions: conditions => world.setNetworkConditions(conditions),
            dispose: () => {
                view.detach(world);
                world.dispose();
            },
        };
    }
}
