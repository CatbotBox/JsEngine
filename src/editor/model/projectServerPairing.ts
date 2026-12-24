import {CollabRole} from "../project/collabProtocol";
import type {ProjectServerAccess} from "../project/projectServerAccess";
import {ProjectServerClient} from "../project/projectServerClient";
import {errorText} from "../../engine/debugging/errorText";

export type PairedConnection =
    | {readonly kind: "connected"; readonly client: ProjectServerClient}
    | {readonly kind: "needsPairing"; readonly problem: string}
    | {readonly kind: "absent"};

export const PAIRING_NEEDED = "This project is shared from another computer: type the code its owner gave you (it is in their Network panel)";

export const PAIRING_SERVER_AWAY = "The sharing editor does not answer; try again when it is back";
export const GUEST_CODE_FOR_EDITOR = "That is the guest code, and this editor was opened to edit; type the pairing code";
export const EDITOR_CODE_FOR_GUEST = "That is the pairing code for editing, and this editor was opened as a guest; type the guest code, or open the project again to edit it";

const ABSENT: PairedConnection = {kind: "absent"};

function typedCodeOrNone(pairingCodeOrNone: string | undefined): string | undefined {
    const typed = pairingCodeOrNone?.trim() ?? "";
    return typed.length === 0 ? undefined : typed;
}

export async function pairedConnection(access: ProjectServerAccess, pairingCodeOrNone: string | undefined): Promise<PairedConnection> {
    const first = await ProjectServerClient.connection(access.fetch);
    if (first.kind === "connected") return first;
    if (first.kind === "absent") return ABSENT;
    access.forget();
    const code = typedCodeOrNone(pairingCodeOrNone);
    if (code === undefined) return {kind: "needsPairing", problem: PAIRING_NEEDED};
    try {
        await access.pair(code);
    } catch (error) {
        return {kind: "needsPairing", problem: `Could not pair: ${errorText(error)}`};
    }
    const paired = await ProjectServerClient.connection(access.fetch);
    if (paired.kind === "unpaired") return {kind: "needsPairing", problem: PAIRING_NEEDED};
    return paired;
}

export async function pairAgainOrProblem(access: ProjectServerAccess, code: string, role: CollabRole): Promise<string | undefined> {
    const connection = await pairedConnection(access, code);
    if (connection.kind === "absent") return PAIRING_SERVER_AWAY;
    if (connection.kind === "needsPairing") return connection.problem;
    if (connection.client.role === role) return undefined;
    access.forget();
    return role === CollabRole.Guest ? EDITOR_CODE_FOR_GUEST : GUEST_CODE_FOR_EDITOR;
}
