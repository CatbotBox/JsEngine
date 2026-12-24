import type {Command, CommandRegistry} from "./commandRegistry";
import {PLAY_CATEGORY} from "./playCommands";

export interface WorldHang {
    readonly kind: "hangs";
    readonly silentMs: number;
    readonly restartsItself: boolean;
    readonly systemOrNone: string | undefined;
    readonly newCodeWaits: boolean;
    readonly noticeIsDue: boolean;
}

export type WorldTrouble = WorldHang | {readonly kind: "stopped"};

export interface WorldTroubleControls {
    readonly trouble: WorldTrouble | undefined;

    restart(): void;

    keepWaiting(): void;
}

export interface WorldTroubleCommands {
    readonly restart: Command<void>;
    readonly keepWaiting: Command<void>;
}

export const RESTART_GAME_COMMAND_ID = "play.restart";
export const KEEP_WAITING_COMMAND_ID = "play.keepWaiting";
export const GAME_ANSWERS_REASON = "The game is running and answers";
export const NOTHING_TO_WAIT_FOR_REASON = "The game is not running";
export const ALREADY_WAITING_REASON = "The editor is waiting already";
export const NEW_CODE_WAITS_TEXT = "Its changed code starts when it answers or when you restart it.";
export const GAME_STOPPED_TEXT = "The game is not running. It starts again when its code changes.";

const MS_PER_SECOND = 1_000;

export function troubleIsNoticed(trouble: WorldTrouble | undefined): trouble is WorldTrouble {
    return trouble !== undefined && (trouble.kind === "stopped" || trouble.noticeIsDue);
}

export function worldTroubleText(trouble: WorldTrouble): string {
    if (trouble.kind === "stopped") return GAME_STOPPED_TEXT;
    const seconds = Math.floor(trouble.silentMs / MS_PER_SECOND), system = trouble.systemOrNone;
    const silent = `The game has not answered for ${seconds} s${system === undefined ? "" : `, ${system} is still running`}.`;
    if (trouble.restartsItself) return `${silent} It is started again soon, with your scene as it was.`;
    return trouble.newCodeWaits ? `${silent} ${NEW_CODE_WAITS_TEXT}` : silent;
}

export function registerWorldTroubleCommands(registry: CommandRegistry, controlsOrNone: () => WorldTroubleControls | undefined): WorldTroubleCommands {
    const troubleOrNone = (): WorldTrouble | undefined => controlsOrNone()?.trouble;
    return {
        restart: registry.add({
            id: RESTART_GAME_COMMAND_ID, category: PLAY_CATEGORY, label: "Restart Game",
            disabledReason: () => troubleOrNone() === undefined ? GAME_ANSWERS_REASON : undefined,
            run: () => controlsOrNone()?.restart(),
        }),
        keepWaiting: registry.add({
            id: KEEP_WAITING_COMMAND_ID, category: PLAY_CATEGORY, label: "Keep Waiting",
            disabledReason: () => {
                const trouble = troubleOrNone();
                if (trouble === undefined) return GAME_ANSWERS_REASON;
                if (trouble.kind === "stopped") return NOTHING_TO_WAIT_FOR_REASON;
                return trouble.noticeIsDue ? undefined : ALREADY_WAITING_REASON;
            },
            run: () => controlsOrNone()?.keepWaiting(),
        }),
    };
}
