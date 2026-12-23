import {GAMEPAD_CHANNEL_NAME} from "../../engine/input/gamepadCommands";
import {readGamepadCommand} from "../../engine/input/gamepadCommandDecoding";
import {playGamepadCommand} from "./gamepadCommandPlayer";
import {installGamepadPoller} from "./gamepadInput";
import type {GamepadPageContainer} from "./gamepadInput";
import type {GamepadWindow} from "./gamepadSource";
import type {GamepadPollIntervalTarget} from "./gamepadCommandPlayer";
import type {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";

const KEEPS_PAGE_INTERVAL: GamepadPollIntervalTarget = {setPollIntervalMs: changesNothing};

function changesNothing(): void {
}

function globalWindow(): GamepadWindow {
    return globalThis as unknown as GamepadWindow;
}

function containsActiveElement(container: GamepadPageContainer): boolean {
    const active = container.ownerDocument?.activeElement;
    return active !== undefined && active !== null && container.contains?.(active) === true;
}

function installGamepadPageFeature(context: PageHostContext): () => void {
    const container: GamepadPageContainer = context.container;
    const windowOf = (): GamepadWindow => container.ownerDocument?.defaultView ?? globalWindow();
    const poller = installGamepadPoller(container, {sink: context.page.input, windowOf, focused: containsActiveElement(container)});
    const play = (reader: HostCommandReader, interval: GamepadPollIntervalTarget): void => playGamepadCommand(readGamepadCommand(reader), windowOf().navigator, interval);
    const unhandle = hostCommandRouterOf(context.page).handle(GAMEPAD_CHANNEL_NAME, reader => play(reader, poller), () => ({play: reader => play(reader, KEEPS_PAGE_INTERVAL), close: changesNothing}));
    return () => {
        unhandle();
        poller.uninstall();
    };
}

export const GAMEPAD_PAGE_FEATURE: PageHostFeature = {install: installGamepadPageFeature};
