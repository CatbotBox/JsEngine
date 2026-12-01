import {describe, expect, test} from "../../engine/testing/harness";
import {HostCommands} from "../../engine/hostCommands/hostCommands";
import type {HostCommandBatch} from "../../engine/hostCommands/hostCommandBatch";
import {GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES} from "../../engine/input/gamepadCommands";
import {ANY_PAD, Gamepads} from "../../engine/input/gamepads";
import {DEFAULT_GAMEPAD_POLL_INTERVAL_MS, GamepadSettings} from "../../engine/input/gamepadSettings";
import type {GamepadConnectedEvent, InputEvent} from "../../engine/input/inputEvent";
import type {GamepadRumbleEffect} from "../../hosts/web/gamepadCommandPlayer";
import type {GamepadInputTarget} from "../../hosts/web/gamepadInput";
import type {GamepadSource, GamepadWindow} from "../../hosts/web/gamepadSource";
import {connectWorldWorker} from "../../hosts/web/worldWorkerPage";
import type {PageTransferable, WorldWorker, WorldWorkerPage} from "../../hosts/web/worldWorkerPage";
import type {CellWorldDisplay} from "../../hosts/web/worldDisplay";
import type {CellSurfaceSize, PageToWorldMessage} from "../../hosts/web/worldWorkerProtocol";
import {EditorGamepads} from "./editorGamepads";

const SURFACE: CellSurfaceSize = {kind: "cells", columns: 80, rows: 24};
const FOCUSED = true;
const SLOW_POLL_MS = 16;
const SLOWER_POLL_MS = 32;
const RUMBLE_MS = 120;
const STRONG = 1;
const WEAK = 0.5;
const PAD_ID = "Xbox Wireless Controller (STANDARD GAMEPAD)";
const PAD = 0;
const STANDARD_MAPPING = true;
const NO_LAYOUTS_RESOURCE = undefined;
const PAD_CONNECTED: GamepadConnectedEvent = {type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING};

type Listener = (event: {readonly data: unknown}) => void;

class FakeWorker implements WorldWorker {
    private readonly listeners: Listener[] = [];

    public postMessage(_message: PageToWorldMessage, _transfer: PageTransferable[]): void {
    }

    public addEventListener(type: string, listener: (event: never) => void): void {
        if (type === "message") this.listeners.push(listener as Listener);
    }

    public terminate(): void {
    }

    public play(batch: HostCommandBatch): void {
        const data = {type: "hostCommands", channels: [...batch.channels], records: batch.records.slice(), payloads: [...batch.payloads]};
        for (const listener of [...this.listeners]) listener({data});
    }
}

class FakeWindow implements GamepadWindow {
    public gamepads: GamepadSource[] = [];
    public readonly delaysMs: number[] = [];
    public readonly navigator = {getGamepads: (): readonly GamepadSource[] => this.gamepads};
    private readonly timers = new Map<number, () => void>();
    private nextHandle = 1;

    public setTimeout(callback: () => void, delayMs: number): number {
        const handle = this.nextHandle++;
        this.delaysMs.push(delayMs);
        this.timers.set(handle, callback);
        return handle;
    }

    public clearTimeout(handle: number): void {
        this.timers.delete(handle);
    }

    public runTimers(): void {
        const callbacks = [...this.timers.values()];
        this.timers.clear();
        for (const callback of callbacks) callback();
    }

    public lastDelayMs(): number {
        return this.delaysMs[this.delaysMs.length - 1];
    }
}

const target: GamepadInputTarget = {
    addEventListener: () => {},
    removeEventListener: () => {},
};

const display: CellWorldDisplay = {
    surfaceSize: () => SURFACE,
    onResize: () => () => {},
    showStatus: () => {},
    hideStatus: () => {},
    showError: () => {},
    presentCells: () => {},
};

interface GameSession {
    readonly page: WorldWorkerPage;
    sendPollInterval(ms: number): void;
    rumble(): void;
}

function gameSession(): GameSession {
    const worker = new FakeWorker(), commands = new HostCommands(), gamepads = new Gamepads();
    commands.player = worker;
    gamepads.useHostCommands(commands);
    gamepads.beginFrame([PAD_CONNECTED], new GamepadSettings(), NO_LAYOUTS_RESOURCE);
    return {
        page: connectWorldWorker(display, worker, {name: "the pad game"}),
        sendPollInterval: ms => {
            commands.beginRecord(commands.channel(GAMEPAD_CHANNEL_NAME), GAMEPAD_OPCODES.setPollInterval);
            commands.pushField(ms);
            commands.playBack();
        },
        rumble: () => {
            gamepads.rumble(ANY_PAD, RUMBLE_MS, STRONG, WEAK);
            commands.playBack();
        },
    };
}

interface InstalledGamepads {
    readonly gamepadWindow: FakeWindow;
    readonly gamepads: EditorGamepads;
}

function installedGamepads(): InstalledGamepads {
    const gamepadWindow = new FakeWindow(), gamepads = new EditorGamepads(() => gamepadWindow);
    const events: InputEvent[] = [];
    gamepads.install(target, {sink: {enqueue: event => events.push(event)}, focused: FOCUSED});
    return {gamepadWindow, gamepads};
}

function pollOnce(gamepadWindow: FakeWindow): number {
    gamepadWindow.runTimers();
    return gamepadWindow.lastDelayMs();
}

describe("EditorGamepads", () => {
    test("a routed game session's rumble reaches the Game view's pads through the editor's one poller window", () => {
        const {gamepadWindow, gamepads} = installedGamepads();
        const effects: GamepadRumbleEffect[] = [];
        gamepadWindow.gamepads = [{
            index: 0, id: PAD_ID, mapping: "standard", connected: true, buttons: [], axes: [],
            vibrationActuator: {playEffect: (_type, params) => {
                effects.push(params);
                return Promise.resolve();
            }},
        }];
        const session = gameSession();
        gamepads.route(session.page);
        session.rumble();
        expect(effects).toEqual([{duration: RUMBLE_MS, strongMagnitude: STRONG, weakMagnitude: WEAK}]);
    });

    test("a session's poll interval drives the editor poller, and ending the session puts the default back", () => {
        const {gamepadWindow, gamepads} = installedGamepads();
        const session = gameSession();
        const end = gamepads.route(session.page);
        session.sendPollInterval(SLOW_POLL_MS);
        expect(pollOnce(gamepadWindow)).toBe(SLOW_POLL_MS);
        end();
        expect(pollOnce(gamepadWindow)).toBe(DEFAULT_GAMEPAD_POLL_INTERVAL_MS);
        session.sendPollInterval(SLOWER_POLL_MS);
        expect(pollOnce(gamepadWindow)).toBe(DEFAULT_GAMEPAD_POLL_INTERVAL_MS);
    });

    test("when a reloaded session set its own interval before the previous one ended, ending the previous one keeps it", () => {
        const {gamepadWindow, gamepads} = installedGamepads();
        const previous = gameSession(), next = gameSession();
        const endPrevious = gamepads.route(previous.page);
        previous.sendPollInterval(SLOW_POLL_MS);
        const endNext = gamepads.route(next.page);
        next.sendPollInterval(SLOWER_POLL_MS);
        endPrevious();
        expect(pollOnce(gamepadWindow)).toBe(SLOWER_POLL_MS);
        endNext();
        expect(pollOnce(gamepadWindow)).toBe(DEFAULT_GAMEPAD_POLL_INTERVAL_MS);
    });

    test("when the reloaded session stays on the default, ending the previous one resets the poller", () => {
        const {gamepadWindow, gamepads} = installedGamepads();
        const previous = gameSession(), next = gameSession();
        const endPrevious = gamepads.route(previous.page);
        previous.sendPollInterval(SLOW_POLL_MS);
        gamepads.route(next.page);
        endPrevious();
        expect(pollOnce(gamepadWindow)).toBe(DEFAULT_GAMEPAD_POLL_INTERVAL_MS);
    });

    test("closing the page ends the route through the session's close listener", () => {
        const {gamepadWindow, gamepads} = installedGamepads();
        const session = gameSession();
        const end = gamepads.route(session.page);
        session.page.onClose(end);
        session.sendPollInterval(SLOW_POLL_MS);
        session.page.close();
        expect(pollOnce(gamepadWindow)).toBe(DEFAULT_GAMEPAD_POLL_INTERVAL_MS);
    });

    test("an interval sent before the poller is installed applies when it is installed, and there is only ever one poller", () => {
        const gamepadWindow = new FakeWindow(), gamepads = new EditorGamepads(() => gamepadWindow);
        const session = gameSession();
        gamepads.route(session.page);
        session.sendPollInterval(SLOW_POLL_MS);
        const sink = {enqueue: () => {}};
        gamepads.install(target, {sink, focused: FOCUSED});
        expect(gamepadWindow.lastDelayMs()).toBe(SLOW_POLL_MS);
        expect(() => gamepads.install(target, {sink, focused: FOCUSED})).toThrow("one poller");
    });
});
