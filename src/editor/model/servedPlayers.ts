import {errorText} from "../../engine/debugging/errorText";
import {askedMessageBytesOf, framesToPlayersOf, hostedGameMessage} from "./hostedGameMessages";
import type {ProjectWorker} from "./projectWorker";

export interface ServedPlayers {
    readonly port: number;
    openPort(maxMessageBytes: number): Promise<number>;
    toPlayers(frames: readonly Uint8Array[]): void;
}

export function serveWorldToPlayers(worker: ProjectWorker, players: ServedPlayers): void {
    let asked = false;
    worker.postMessage(hostedGameMessage({kind: "serve", port: players.port}));
    worker.addEventListener("message", ({data}) => {
        const frames = framesToPlayersOf(data);
        if (frames !== undefined) players.toPlayers(frames);
        const maxMessageBytes = askedMessageBytesOf(data);
        if (maxMessageBytes === undefined || asked) return;
        asked = true;
        players.openPort(maxMessageBytes).then(
            port => worker.postMessage(hostedGameMessage({kind: "portOpened", port})),
            (error: unknown) => worker.postMessage(hostedGameMessage({kind: "portRefused", reason: errorText(error)})),
        );
    });
}

export function passFramesFromPlayers(worker: ProjectWorker, frames: Uint8Array[]): void {
    worker.postMessage(hostedGameMessage({kind: "fromPlayers", frames}), [...new Set(frames.map(({buffer}) => buffer as ArrayBuffer))]);
}
