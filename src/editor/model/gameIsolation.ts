import {scriptAddress} from "../project/namedScripts";
import type {ScriptWorkerSpawner} from "./fetchedBundleWorkers";

export enum GameIsolation {
    ImportedScripts,
    WholeScripts,
    Missing,
}

export const NOT_ISOLATED_TEXT = "A game could reach your other projects or other websites here, so the editor runs no games. Use a current version of Chrome, Edge, Firefox or Safari. If this is one, the website does not send the protection the editor needs.";

export const NO_GAMES_OPENED_TEXT = "The project was not opened, because the editor runs no games here.";

export const ISOLATION_ANSWER_DEADLINE_MS = 10_000;

const ISOLATION_PROBE = `
async function refuses(attempt) {
    try {
        await attempt();
        return false;
    } catch {
        return true;
    }
}
const opensDatabase = () => new Promise((opened, refused) => {
    const request = indexedDB.open("jsengine-isolation-probe");
    request.onsuccess = opened;
    request.onerror = refused;
});
async function importsObjectUrls() {
    const url = URL.createObjectURL(new Blob(["export {};"], {type: "text/javascript"}));
    try {
        await import(url);
        return true;
    } catch {
        return false;
    } finally {
        URL.revokeObjectURL(url);
    }
}
const isolated = globalThis.origin === "null" && await refuses(opensDatabase) && await refuses(() => fetch("data:,")) && await refuses(() => import("data:text/javascript,export%20default%201"));
postMessage({isolated, importsObjectUrls: await importsObjectUrls()});
`;

export const ISOLATION_PROBE_URL = scriptAddress(ISOLATION_PROBE);

interface IsolationAnswer {
    readonly isolated: boolean;
    readonly importsObjectUrls: boolean;
}

function isolationOf({isolated, importsObjectUrls}: IsolationAnswer): GameIsolation {
    if (!isolated) return GameIsolation.Missing;
    return importsObjectUrls ? GameIsolation.ImportedScripts : GameIsolation.WholeScripts;
}

export async function probedGameIsolation(spawnScript: ScriptWorkerSpawner, deadlineMs: number = ISOLATION_ANSWER_DEADLINE_MS): Promise<GameIsolation> {
    return await new Promise(found => {
        try {
            const worker = spawnScript(ISOLATION_PROBE_URL);
            const settle = (isolation: GameIsolation): void => {
                clearTimeout(giveUp);
                worker.terminate();
                found(isolation);
            };
            const giveUp = setTimeout(() => settle(GameIsolation.Missing), deadlineMs);
            worker.addEventListener("message", ({data}) => settle(isolationOf(data as IsolationAnswer)));
            worker.addEventListener("error", () => settle(GameIsolation.Missing));
        } catch {
            found(GameIsolation.Missing);
        }
    });
}
