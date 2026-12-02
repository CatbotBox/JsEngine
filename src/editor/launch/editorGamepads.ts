import type {InputEventSink} from "../../engine/input/inputEvent";
import {GAMEPAD_CHANNEL_NAME} from "../../engine/input/gamepadCommands";
import {readGamepadCommand} from "../../engine/input/gamepadCommandDecoding";
import {DEFAULT_GAMEPAD_POLL_INTERVAL_MS} from "../../engine/input/gamepadSettings";
import {playGamepadCommand} from "../../hosts/web/gamepadCommandPlayer";
import {installGamepadPoller} from "../../hosts/web/gamepadInput";
import type {GamepadInputTarget, GamepadPoller} from "../../hosts/web/gamepadInput";
import type {GamepadWindow} from "../../hosts/web/gamepadSource";
import {hostCommandRouterOf} from "../../hosts/web/hostCommandRouter";
import type {WorldWorkerPage} from "../../hosts/web/worldWorkerPage";

export type GamepadRoutedPage = Pick<WorldWorkerPage, "onHostCommands">;

export interface EditorGamepadsInstall {
    readonly sink: InputEventSink;
    readonly focused: boolean;
}

export interface SessionGamepadRoute {
    route(page: GamepadRoutedPage): () => void;
}

interface RoutedSession {
    readonly page: GamepadRoutedPage;
}

const NO_OWNER = undefined;

export class EditorGamepads implements SessionGamepadRoute {
    private poller: GamepadPoller | undefined;
    private pollIntervalMs = DEFAULT_GAMEPAD_POLL_INTERVAL_MS;
    private intervalOwner: RoutedSession | undefined = NO_OWNER;

    public constructor(private readonly windowOf: () => GamepadWindow) {
    }

    public install(target: GamepadInputTarget, options: EditorGamepadsInstall): () => void {
        if (this.poller !== undefined) throw new Error("EditorGamepads.install: the editor polls pads through one poller, and it is already installed");
        const poller = installGamepadPoller(target, {sink: options.sink, windowOf: this.windowOf, focused: options.focused, pollIntervalMs: this.pollIntervalMs});
        this.poller = poller;
        return () => {
            poller.uninstall();
            if (this.poller === poller) this.poller = undefined;
        };
    }

    public route(page: GamepadRoutedPage): () => void {
        const session: RoutedSession = {page};
        const unhandle = hostCommandRouterOf(page).handle(GAMEPAD_CHANNEL_NAME, reader => {
            const command = readGamepadCommand(reader);
            if (command.kind === "setPollInterval") this.intervalOwner = session;
            playGamepadCommand(command, this.windowOf().navigator, this);
        });
        return () => {
            unhandle();
            if (this.intervalOwner !== session) return;
            this.intervalOwner = NO_OWNER;
            this.setPollIntervalMs(DEFAULT_GAMEPAD_POLL_INTERVAL_MS);
        };
    }

    public setPollIntervalMs(ms: number): void {
        this.pollIntervalMs = ms;
        this.poller?.setPollIntervalMs(ms);
    }
}
