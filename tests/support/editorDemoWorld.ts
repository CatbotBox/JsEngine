import {App} from "../../src/engine/core";
import type {DebugWorld} from "../../src/engine/core";
import type {StartedGame} from "../../src/engine/project/startGameTypes";
import {ManualFrameScheduler} from "../../src/engine/testing/manualFrameScheduler";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {copyCellFrame} from "../../src/backends/cells";
import type {CellFrame, CellPresenter, CellPresenterSize} from "../../src/backends/cells";
import {MemoryPixelPresenter} from "../../src/backends/pixels";
import type {PixelFrame} from "../../src/backends/pixels";
import {nodePlatform} from "../../src/hosts/terminal";
import type {EditorEvent, EditorRequest, EditorResultOf} from "../../src/editor/editorProtocol";
import {isEditorEventMessage} from "../../src/editor/editorProtocolGuards";
import {EditorClient} from "../../src/editor/model/editorClient";
import {attachEditorWorldService} from "../../src/editor/world/editorWorldService";
import type {EditorWorldService} from "../../src/editor/world/editorWorldService";
import type {DemoProject} from "./demoProjects";
import {demoFrameHashFiles} from "./demoFrameHashLaunch";
import type {HashedDemo} from "./demoFrameHashLaunch";

export type DemoBackend = "pixels" | "cells";

type MessageListener = (event: {readonly data: unknown}) => void;

export interface RecordingPresenter<Frame> {
    latest(): Frame | undefined;
    forgetAllButLatest(): void;
}

export interface EditorDemoWorld {
    readonly world: DebugWorld;
    readonly service: EditorWorldService;
    readonly client: EditorClient;
    readonly errors: readonly string[];
    frames(count: number): Promise<void>;
    ask<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>>;
    close(): void;
}

const FRAME_MS = 1000 / 60;
const DELIVERY_DELAY_MS = 0;
const LATEST_ONLY = 1;
const ERROR_LEVEL = "error";
const CONSOLE_EVENT = "console";

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

class MessagePipe {
    private readonly listeners: MessageListener[] = [];

    public listen(listener: MessageListener): void {
        this.listeners.push(listener);
    }

    public deliver(message: unknown): void {
        const data = structuredClone(message);
        setTimeout(() => {
            for (const listener of this.listeners) listener({data});
        }, DELIVERY_DELAY_MS);
    }
}

export class RecordingCellPresenter implements CellPresenter, RecordingPresenter<CellFrame> {
    private readonly frames: CellFrame[] = [];

    public constructor(private readonly presenterSize: CellPresenterSize) {
    }

    public size(): CellPresenterSize {
        return this.presenterSize;
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: CellFrame): void {
        this.frames.push(copyCellFrame(frame));
    }

    public latest(): CellFrame | undefined {
        return this.frames[this.frames.length - 1];
    }

    public forgetAllButLatest(): void {
        this.frames.splice(0, this.frames.length - LATEST_ONLY);
    }
}

export class RecordingPixelPresenter extends MemoryPixelPresenter implements RecordingPresenter<PixelFrame> {
    public latest(): PixelFrame | undefined {
        return this.lastFrame;
    }

    public forgetAllButLatest(): void {
        this.frames.splice(0, this.frames.length - LATEST_ONLY);
    }
}

export async function openEditorDemoWorld(demo: HashedDemo, project: DemoProject, backend: DemoBackend, startGame: (world: DebugWorld) => Promise<StartedGame>): Promise<EditorDemoWorld> {
    const scheduler = new ManualFrameScheduler();
    const host = nodePlatform();
    const platform = new MemoryPlatform({fileSource: demoFrameHashFiles(demo, host.files), inflate: host.inflate, frameScheduler: scheduler});
    const world = new App({platform}).createDebugWorld();
    const game = await startGame(world);
    const toWorld = new MessagePipe(), toPage = new MessagePipe();
    const errors: string[] = [];
    toPage.listen(event => {
        if (!isEditorEventMessage(event.data)) return;
        const editorEvent: EditorEvent = event.data.event;
        if (editorEvent.kind === CONSOLE_EVENT && editorEvent.level === ERROR_LEVEL) errors.push(editorEvent.text);
    });
    const service = attachEditorWorldService({
        postMessage: message => toPage.deliver(message),
        addEventListener: (_type, listener) => toWorld.listen(listener),
    }, world, game.registry, {gameplaySystems: [...project[backend].systems, ...project.sharedSystems]});
    const client = new EditorClient({
        postMessage: message => toWorld.deliver(message),
        addEventListener: (_type, listener) => toPage.listen(listener),
    });
    return {
        world, service, client, errors,
        frames: async count => {
            for (let frame = 0; frame < count; frame++) {
                platform.advance(FRAME_MS);
                scheduler.frame(platform.now());
                await sleep(DELIVERY_DELAY_MS);
            }
        },
        ask: request => client.request(request),
        close: () => {
            client.close();
            service.detach();
        },
    };
}
