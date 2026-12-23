import type {ProjectServerAccess} from "../project/projectServerAccess";
import {ProjectServerClient} from "../project/projectServerClient";
import {errorText} from "../../engine/debugging/errorText";

export type PairedConnection =
    | {readonly kind: "connected"; readonly client: ProjectServerClient}
    | {readonly kind: "needsPairing"; readonly problem: string}
    | {readonly kind: "absent"};

export const PAIRING_NEEDED = "This project server is shared from another machine: type the pairing code its jsengine edit --share printed";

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
