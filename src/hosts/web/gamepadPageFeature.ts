import {GAMEPAD_CHANNEL_NAME} from "../../engine/input/gamepadCommands";
import {readGamepadCommand} from "../../engine/input/gamepadCommandDecoding";
import {playGamepadCommand} from "./gamepadCommandPlayer";
import {installGamepadPoller} from "./gamepadInput";
import type {GamepadPageContainer} from "./gamepadInput";
import type {GamepadWindow} from "./gamepadSource";
import {hostCommandRouterOf} from "./hostCommandRouter";
import type {PageHostContext, PageHostFeature} from "./pageHostFeature";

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
    const unhandle = hostCommandRouterOf(context.page).handle(GAMEPAD_CHANNEL_NAME, reader => playGamepadCommand(readGamepadCommand(reader), windowOf().navigator, poller));
    return () => {
        unhandle();
        poller.uninstall();
    };
}

export const GAMEPAD_PAGE_FEATURE: PageHostFeature = {install: installGamepadPageFeature};
