import {describe, expect, test} from "../../engine/testing/harness";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {padAxis, padConnected, padDown, padUp} from "../../engine/testing/inputEvents";
import {HostCommands} from "../../engine/hostCommands/hostCommands";
import {GamepadAxis} from "../../engine/input/gamepadAxis";
import {GamepadButton} from "../../engine/input/gamepadButton";
import {GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES} from "../../engine/input/gamepadCommands";
import {ANY_PAD, Gamepads} from "../../engine/input/gamepads";
import {GamepadSettings} from "../../engine/input/gamepadSettings";
import {CHROMIUM_GAMEPAD_AXIS_LIMIT, CHROMIUM_GAMEPAD_BUTTON_LIMIT, GAMEPAD_SLOT_LIMIT} from "../../engine/input/inputEvent";
import {isInputEvent} from "../../engine/input/inputEventValidation";
import type {InputEvent} from "../../engine/input/inputEvent";
import {CHROMIUM_MAX_RUMBLE_DURATION_MS, DUAL_RUMBLE_EFFECT} from "./gamepadCommandPlayer";
import type {GamepadHapticActuator, GamepadRumbleEffect} from "./gamepadCommandPlayer";
import {DEFAULT_GAMEPAD_POLL_INTERVAL_MS, installGamepadInput} from "./gamepadInput";
import {GAMEPAD_PAGE_FEATURE} from "./gamepadPageFeature";
import type {GamepadPageDocument} from "./gamepadInput";
import type {GamepadSource, GamepadWindow} from "./gamepadSource";
import {FakeDomTarget} from "./testing/fakeDomTarget";
import {connectedPage} from "./testing/fakeWorldWorker";
import type {FakeWorldWorker} from "./testing/fakeWorldWorker";
import {nextTask} from "./worldWorkerTestFixtures";

const STANDARD_BUTTON_COUNT = 17;
const STANDARD_AXIS_COUNT = 4;
const FIRST_PAD = 0;
const SECOND_PAD = 1;
const PAD_ID = "Xbox Wireless Controller (STANDARD GAMEPAD)";
const OTHER_PAD_ID = "DualSense Wireless Controller (STANDARD GAMEPAD)";
const STANDARD_MAPPING = "standard";
const NO_MAPPING = "";
const FOCUSED = true;
const UNFOCUSED = false;
const PAST_EPSILON = 0.05;
const WITHIN_EPSILON = 0.005;
const HTML_NESTED_TIMER_MINIMUM_DELAY_MS = 4;
const CUSTOM_POLL_INTERVAL_MS = 16;
const {South, East, West, LeftTrigger, RightTrigger} = GamepadButton;
const {LeftX, LeftY, RightX, RightY} = GamepadAxis;

interface FakePad extends GamepadSource {
    connected: boolean;
    readonly buttons: {pressed: boolean, value: number}[];
    readonly axes: number[];
    readonly vibrationActuator?: GamepadHapticActuator | null;
}

function fakePad(id = PAD_ID, mapping = STANDARD_MAPPING, buttonCount = STANDARD_BUTTON_COUNT, axisCount = STANDARD_AXIS_COUNT): FakePad {
    return {index: 0, id, mapping, connected: true, buttons: Array.from({length: buttonCount}, () => ({pressed: false, value: 0})), axes: new Array<number>(axisCount).fill(0)};
}

function press(pad: FakePad, button: number, value = 1): void {
    pad.buttons[button] = {pressed: true, value};
}

function release(pad: FakePad, button: number, value = 0): void {
    pad.buttons[button] = {pressed: false, value};
}

class FakeWindow implements GamepadWindow {
    public gamepads: readonly (GamepadSource | null)[] = [];
    public polls = 0;
    public readonly delaysMs: number[] = [];
    public readonly navigator = {
        getGamepads: (): readonly (GamepadSource | null)[] => {
            this.polls++;
            return this.gamepads;
        },
    };
    private readonly timers = new Map<number, () => void>();

    public get waiting(): number {
        return this.timers.size;
    }

    public setTimeout(callback: () => void, delayMs: number): number {
        const handle = this.delaysMs.push(delayMs);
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
}

interface Polled {
    readonly target: FakeDomTarget;
    readonly gamepadWindow: FakeWindow;
    poll(...gamepads: (GamepadSource | null)[]): InputEvent[];
}

function installed(focused = FOCUSED): Polled {
    const target = new FakeDomTarget(), gamepadWindow = new FakeWindow(), events: InputEvent[] = [];
    const enqueue = (event: InputEvent): void => {
        if (!isInputEvent(event)) throw new Error(`invalid input event ${JSON.stringify(event)}`);
        events.push(event);
    };
    installGamepadInput(target, {sink: {enqueue}, windowOf: () => gamepadWindow, focused});
    return {
        target,
        gamepadWindow,
        poll: (...gamepads) => {
            gamepadWindow.gamepads = gamepads;
            gamepadWindow.runTimers();
            return events.splice(0);
        },
    };
}

describe("installGamepadInput polling", () => {
    test("polls once per timer, only while the target has focus; focus moves within the target change nothing", () => {
        const {target, gamepadWindow, poll} = installed(UNFOCUSED);
        const child = {};
        target.descendants.add(child);
        expect([poll(fakePad()), gamepadWindow.polls]).toEqual([[], 0]);
        target.dispatch("focusin");
        target.dispatch("focusin");
        expect(gamepadWindow.waiting).toBe(1);
        target.dispatch("focusout", {relatedTarget: child});
        expect(gamepadWindow.waiting).toBe(1);
        target.dispatch("focusin", {relatedTarget: target});
        expect([poll(fakePad()), poll(fakePad()), gamepadWindow.polls, gamepadWindow.waiting]).toEqual([[padConnected(FIRST_PAD, PAD_ID)], [], 2, 1]);
        target.dispatch("focusout");
        expect([poll(), gamepadWindow.polls, gamepadWindow.waiting]).toEqual([[], 2, 0]);
    });

    test("polls are scheduled on the window windowOf names at the time, and uninstall cancels the pending one there and removes the listeners", () => {
        const target = new FakeDomTarget(), first = new FakeWindow(), second = new FakeWindow();
        let current = first;
        const uninstall = installGamepadInput(target, {sink: {enqueue: () => undefined}, windowOf: () => current, focused: FOCUSED});
        current = second;
        first.runTimers();
        expect([first.polls, first.waiting, second.waiting]).toEqual([1, 0, 1]);
        current = first;
        uninstall();
        expect([second.waiting, target.registrations]).toEqual([0, []]);
    });

    test("the poll interval is HTML's 4 ms nested timer minimum, or a longer finite one that is asked for", () => {
        const delaysWith = (pollIntervalMs: number | undefined): number[] => {
            const gamepadWindow = new FakeWindow();
            installGamepadInput(new FakeDomTarget(), {sink: {enqueue: () => undefined}, windowOf: () => gamepadWindow, focused: FOCUSED, pollIntervalMs});
            gamepadWindow.runTimers();
            return gamepadWindow.delaysMs;
        };
        expect(delaysWith(CUSTOM_POLL_INTERVAL_MS)).toEqual([CUSTOM_POLL_INTERVAL_MS, CUSTOM_POLL_INTERVAL_MS]);
        for (const invalid of [undefined, Number.NaN, Number.POSITIVE_INFINITY, 0, -1, HTML_NESTED_TIMER_MINIMUM_DELAY_MS - 1]) {
            expect([invalid, ...delaysWith(invalid)]).toEqual([invalid, HTML_NESTED_TIMER_MINIMUM_DELAY_MS, HTML_NESTED_TIMER_MINIMUM_DELAY_MS]);
        }
    });
});

describe("installGamepadInput pads", () => {
    const CASES: [proves: string, polls: ((pad: FakePad) => void)[], events: InputEvent[]][] = [
        ["a press and a release seen by two consecutive polls are both sent", [pad => press(pad, South), pad => release(pad, South)], [padDown(South), padUp(South)]],
        ["what is held unchanged is sent once", [pad => {
            press(pad, South);
            pad.axes[LeftX] = 0.5;
        }, () => undefined], [padDown(South), padAxis(LeftX, 0.5)]],
        ["an analog value is sent again only past the epsilon", [pad => release(pad, LeftTrigger, 0.3), pad => release(pad, LeftTrigger, 0.3 + WITHIN_EPSILON), pad => release(pad, LeftTrigger, 0.3 + PAST_EPSILON)],
            [padUp(LeftTrigger, FIRST_PAD, 0.3), padUp(LeftTrigger, FIRST_PAD, 0.3 + PAST_EPSILON)]],
        ["a pressed change is sent even when the value barely moved", [pad => release(pad, RightTrigger, 0.5), pad => press(pad, RightTrigger, 0.5 + WITHIN_EPSILON)],
            [padUp(RightTrigger, FIRST_PAD, 0.5), padDown(RightTrigger, FIRST_PAD, 0.5 + WITHIN_EPSILON)]],
        ["axis noise within the epsilon is not sent; a move past it is", [WITHIN_EPSILON, -WITHIN_EPSILON, PAST_EPSILON].map(value => pad => pad.axes[RightX] = value), [padAxis(RightX, PAST_EPSILON)]],
        ["an axis back at exactly 0 sends 0 even within the epsilon", [0.5, WITHIN_EPSILON, 0, 0].map(value => pad => pad.axes[LeftX] = value), [padAxis(LeftX, 0.5), padAxis(LeftX, WITHIN_EPSILON), padAxis(LeftX, 0)]],
    ];
    for (const [proves, polls, events] of CASES) {
        test(proves, () => {
            const {poll} = installed(), pad = fakePad();
            poll(pad);
            expect(polls.flatMap(change => {
                change(pad);
                return poll(pad);
            })).toEqual(events);
        });
    }

    test("a new pad is named by its slot, then its pressed buttons and deflected axes follow in the same poll", () => {
        const {poll} = installed(), pad = fakePad();
        press(pad, East);
        press(pad, RightTrigger, 0.25);
        pad.axes[LeftY] = -0.75;
        expect(poll(null, pad)).toEqual([padConnected(SECOND_PAD, PAD_ID), padDown(East, SECOND_PAD), padDown(RightTrigger, SECOND_PAD, 0.25), padAxis(LeftY, -0.75, SECOND_PAD)]);
    });

    test("a pad that is gone disconnects once without releases, and one that comes back or takes the slot connects from released state", () => {
        const pad = fakePad(), other = fakePad(OTHER_PAD_ID);
        press(pad, South);
        press(other, South);
        for (const gone of [[null], [], [{...pad, connected: false}]]) {
            const {poll} = installed();
            poll(pad);
            expect([poll(...gone), poll(...gone), poll(pad)]).toEqual([[{type: "gamepadDisconnected", pad: FIRST_PAD}], [], [padConnected(FIRST_PAD, PAD_ID), padDown(South)]]);
            expect(poll(other)).toEqual([padConnected(FIRST_PAD, OTHER_PAD_ID), padDown(South)]);
        }
    });

    test("on focus gain a still-held button and a deflected axis are sent again", () => {
        const {target, poll} = installed(), pad = fakePad();
        press(pad, South);
        pad.axes[LeftX] = -0.5;
        poll(pad);
        target.dispatch("focusout");
        target.dispatch("focusin");
        expect(poll(pad)).toEqual([padDown(South), padAxis(LeftX, -0.5)]);
    });

    test("values past the validator ranges are clamped and those that are not finite become 0", () => {
        const pad = fakePad();
        press(pad, South, 1.0000001);
        press(pad, East, -0.2);
        press(pad, West, Number.NaN);
        Object.assign(pad.axes, {[LeftX]: 1.2, [LeftY]: -1.5, [RightX]: Number.NaN, [RightY]: Number.POSITIVE_INFINITY});
        expect(installed().poll(pad).slice(1)).toEqual([padDown(South), padDown(East, FIRST_PAD, 0), padDown(West, FIRST_PAD, 0), padAxis(LeftX, 1), padAxis(LeftY, -1)]);
    });

    test("slots, buttons and axes past the limits are ignored, and a pad without the standard mapping says so", () => {
        const pad = fakePad(PAD_ID, NO_MAPPING, CHROMIUM_GAMEPAD_BUTTON_LIMIT + 1, CHROMIUM_GAMEPAD_AXIS_LIMIT + 1);
        const lastPad = GAMEPAD_SLOT_LIMIT - 1, lastButton: GamepadButton = CHROMIUM_GAMEPAD_BUTTON_LIMIT - 1, lastAxis: GamepadAxis = CHROMIUM_GAMEPAD_AXIS_LIMIT - 1;
        for (const button of [lastButton, lastButton + 1]) press(pad, button);
        for (const axis of [lastAxis, lastAxis + 1]) pad.axes[axis] = 0.5;
        expect(installed().poll(...new Array<null>(lastPad).fill(null), pad, fakePad(OTHER_PAD_ID)))
            .toEqual([padConnected(lastPad, PAD_ID, false), padDown(lastButton, lastPad), padAxis(lastAxis, 0.5, lastPad)]);
    });
});

class FakeActuator implements GamepadHapticActuator {
    public readonly effects: GamepadRumbleEffect[] = [];
    public resets = 0;
    public rejectionsHandled = 0;

    public playEffect(type: typeof DUAL_RUMBLE_EFFECT, effect: GamepadRumbleEffect): Promise<unknown> {
        expect(type).toBe(DUAL_RUMBLE_EFFECT);
        this.effects.push(effect);
        return this.answer();
    }

    public reset(): Promise<unknown> {
        this.resets++;
        return this.answer();
    }

    private answer(): Promise<unknown> {
        return Object.assign(Promise.resolve(), {catch: async () => this.rejectionsHandled++});
    }
}

const RUMBLE_MS = 250;
const STOP_MS = 0;
const STRONG = 0.8;
const WEAK = 0.3;

interface GamepadSender {
    rumble(pad: number, durationMs: number): void;
    setPollInterval(ms: number): void;
}

interface FeaturePage extends GamepadSender {
    readonly container: FakeDomTarget;
    readonly gamepadWindow: FakeWindow;
    readonly worker: FakeWorldWorker;
    readonly hostedGame: GamepadSender;
    install(): () => void;
}

function gamepadSender(commands: HostCommands, gamepads: readonly (FakePad | null)[], sent: () => void): GamepadSender {
    const pads = new Gamepads();
    pads.useHostCommands(commands);
    pads.beginFrame(gamepads.flatMap((pad, slot) => pad?.connected ? [padConnected(slot, pad.id)] : []), new GamepadSettings(), undefined);
    return {
        rumble: (pad, durationMs) => {
            pads.rumble(pad, durationMs, STRONG, WEAK);
            sent();
        },
        setPollInterval: ms => {
            commands.beginRecord(commands.channel(GAMEPAD_CHANNEL_NAME), GAMEPAD_OPCODES.setPollInterval);
            commands.pushField(ms);
            sent();
        },
    };
}

function featurePage(gamepads: readonly (FakePad | null)[] = [], focused = FOCUSED): FeaturePage {
    const {worker, page} = connectedPage(), gamepadWindow = new FakeWindow(), activeElement = {};
    gamepadWindow.gamepads = gamepads;
    const container = Object.assign(new FakeDomTarget(), {ownerDocument: {defaultView: gamepadWindow, activeElement} satisfies GamepadPageDocument});
    if (focused) container.descendants.add(activeElement);
    const commands = new HostCommands(), hosted = new HostCommands();
    commands.player = {play: ({channels, records, payloads}) => worker.emit({type: "hostCommands", channels: [...channels], records: records.slice(), payloads: [...payloads]})};
    hosted.player = commands.openScope();
    return {
        ...gamepadSender(commands, gamepads, () => commands.playBack()),
        hostedGame: gamepadSender(hosted, gamepads, () => {
            hosted.playBack();
            commands.playBack();
        }),
        container,
        gamepadWindow,
        worker,
        install: () => GAMEPAD_PAGE_FEATURE.install({container: container as unknown as HTMLElement, page}),
    };
}

function rumblingPad(vibrationActuator: GamepadHapticActuator | null | undefined, connected = true): FakePad {
    return {...fakePad(), vibrationActuator, connected};
}

describe("GAMEPAD_PAGE_FEATURE", () => {
    test("polls the container's window while the container holds focus, and one poll reaches the world worker as one input batch", async () => {
        const pad = fakePad(), {container, gamepadWindow, worker, install} = featurePage([pad]);
        press(pad, South);
        const uninstall = install();
        gamepadWindow.runTimers();
        await nextTask();
        expect(worker.postedOf("inputEvents")).toEqual([{type: "inputEvents", events: [padConnected(FIRST_PAD, PAD_ID), padDown(South)]}]);
        uninstall();
        expect([gamepadWindow.waiting, container.registrations]).toEqual([0, []]);
    });

    test("waits for focus when the document's active element is outside the container", () => {
        const {container, gamepadWindow, install} = featurePage([], UNFOCUSED);
        install();
        expect(gamepadWindow.waiting).toBe(0);
        container.dispatch("focusin");
        expect(gamepadWindow.waiting).toBe(1);
    });

    test("a rumble reaches the addressed pad, or every connected one for ANY_PAD, for at most Chromium's maximum; a duration of 0 resets", () => {
        const first = new FakeActuator(), second = new FakeActuator(), gone = new FakeActuator();
        const {install, rumble} = featurePage([rumblingPad(first), null, rumblingPad(second), rumblingPad(gone, false)]);
        install();
        const played = {duration: RUMBLE_MS, strongMagnitude: STRONG, weakMagnitude: WEAK}, clamped = {...played, duration: CHROMIUM_MAX_RUMBLE_DURATION_MS};
        rumble(2, RUMBLE_MS);
        rumble(ANY_PAD, CHROMIUM_MAX_RUMBLE_DURATION_MS * 2);
        rumble(FIRST_PAD, STOP_MS);
        expect([first.effects, second.effects, gone.effects]).toEqual([[clamped], [played, clamped], []]);
        expect([first.resets, second.resets]).toEqual([1, 0]);
        expect([first.rejectionsHandled, second.rejectionsHandled]).toEqual([2, 2]);
    });

    test("a pad without an actuator, with a null one, or with one missing its methods is left alone without an error", async () => {
        const {install, rumble} = featurePage([undefined, null, {}].map(actuator => rumblingPad(actuator)));
        install();
        const {errors} = await capturedConsole(() => {
            rumble(ANY_PAD, RUMBLE_MS);
            rumble(ANY_PAD, STOP_MS);
        });
        expect(errors).toEqual([]);
    });

    test("setPollInterval changes the interval from the next scheduled poll, with the option's validation", () => {
        const {gamepadWindow, install, setPollInterval} = featurePage();
        install();
        setPollInterval(CUSTOM_POLL_INTERVAL_MS);
        gamepadWindow.runTimers();
        setPollInterval(DEFAULT_GAMEPAD_POLL_INTERVAL_MS - 1);
        gamepadWindow.runTimers();
        expect(gamepadWindow.delaysMs).toEqual([DEFAULT_GAMEPAD_POLL_INTERVAL_MS, CUSTOM_POLL_INTERVAL_MS, DEFAULT_GAMEPAD_POLL_INTERVAL_MS]);
    });

    test("a hosted game's rumble reaches the pad, and its poll interval leaves the page's own alone", () => {
        const actuator = new FakeActuator(), {gamepadWindow, install, hostedGame} = featurePage([rumblingPad(actuator)]);
        install();
        hostedGame.rumble(FIRST_PAD, RUMBLE_MS);
        hostedGame.setPollInterval(CUSTOM_POLL_INTERVAL_MS);
        gamepadWindow.runTimers();
        expect(actuator.effects.length).toBe(1);
        expect(new Set(gamepadWindow.delaysMs)).toEqual(new Set([DEFAULT_GAMEPAD_POLL_INTERVAL_MS]));
    });

    test("uninstall stops handling the gamepad channel, so the feature installs on the same page again", () => {
        const actuator = new FakeActuator(), {install, rumble} = featurePage([rumblingPad(actuator)]);
        install()();
        rumble(FIRST_PAD, RUMBLE_MS);
        expect(actuator.effects).toEqual([]);
        install();
        rumble(FIRST_PAD, RUMBLE_MS);
        expect(actuator.effects.length).toBe(1);
    });
});
