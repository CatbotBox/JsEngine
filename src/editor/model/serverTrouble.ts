import type {Command, CommandRegistry} from "./commandRegistry";
import type {EditorNoticeLevel} from "./editorSession";
import type {EditorPrompts} from "./editorPrompts";
import type {ServerTrouble} from "./projectServerReturn";
import {FILE_CATEGORY} from "./startSceneCommand";

export interface ServerTroubleControls {
    readonly serverTrouble: ServerTrouble | undefined;

    pairAgain(code: string): Promise<string | undefined>;
}

export interface ServerTroubleCommandHost {
    readonly prompts: Pick<EditorPrompts, "askForText">;

    controlsOrNone(): ServerTroubleControls | undefined;

    notice(level: EditorNoticeLevel, text: string): void;
}

export const PAIR_AGAIN_COMMAND_ID = "file.pairAgain";
export const PAIR_AGAIN_LABEL = "Enter Pairing Code…";
export const PAIRED_REASON = "This editor needs no pairing code";
export const PAIRING_CODE_MISSING = "Type the code that the owner's Network panel shows now";

const SERVER_TROUBLE_TEXTS: Readonly<Record<ServerTrouble, string>> = {
    away: "The project server does not answer. Your changes stay in this editor, and it goes on as soon as the server is back.",
    unpaired: "The editor that shares this project was started again and has a new pairing code. Your changes stay in this editor.",
    otherProject: "This address shares another project now. Your changes stay in this editor; it goes on when the project is shared here again.",
};

const NO_CODE = "";

export function serverTroubleText(trouble: ServerTrouble): string {
    return SERVER_TROUBLE_TEXTS[trouble];
}

async function pairAgain(host: ServerTroubleCommandHost): Promise<void> {
    const code = await host.prompts.askForText({
        title: "Pair with the sharing editor", label: "Pairing code", initialValue: NO_CODE, confirmText: "Pair",
        validate: typed => typed.trim() === NO_CODE ? PAIRING_CODE_MISSING : undefined,
    });
    if (code === undefined) return;
    const problem = await host.controlsOrNone()?.pairAgain(code);
    if (problem !== undefined) host.notice("error", problem);
}

export function registerPairAgainCommand(registry: CommandRegistry, host: ServerTroubleCommandHost): Command<void> {
    return registry.add({
        id: PAIR_AGAIN_COMMAND_ID, category: FILE_CATEGORY, label: PAIR_AGAIN_LABEL,
        disabledReason: () => host.controlsOrNone()?.serverTrouble === "unpaired" ? undefined : PAIRED_REASON,
        run: () => void pairAgain(host),
    });
}
