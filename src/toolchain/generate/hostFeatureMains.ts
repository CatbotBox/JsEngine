import {AUDIO_SYSTEMS} from "../../engine/audio";
import {GAMEPAD_SYSTEMS} from "../../engine/input";
import {NETWORK_SYSTEMS} from "../../engine/network";
import type {System, SystemCtor} from "../../engine/core/system";
import {engineSystemListOf} from "./engineCatalog";
import type {CatalogSystemList} from "./engineCatalog";
import type {ModuleExport} from "./generatedModule";

export interface HostFeatureMain {
    readonly name: string;
    readonly systemList: readonly SystemCtor<System>[];
    readonly page?: ModuleExport;
    readonly worker?: ModuleExport;
    readonly terminal?: ModuleExport;
}

export const HOST_FEATURE_MAINS: readonly HostFeatureMain[] = [
    {
        name: "audio",
        systemList: AUDIO_SYSTEMS,
        page: {entryPoint: "hosts/web/audio", name: "webAudioPageFeature"},
        worker: {entryPoint: "hosts/web/worker/hostCommands", name: "installPageHostCommands"},
    },
    {
        name: "gamepad",
        systemList: GAMEPAD_SYSTEMS,
        page: {entryPoint: "hosts/web/gamepad", name: "GAMEPAD_PAGE_FEATURE"},
        worker: {entryPoint: "hosts/web/worker/hostCommands", name: "installPageHostCommands"},
    },
    {
        name: "network",
        systemList: NETWORK_SYSTEMS,
        worker: {entryPoint: "hosts/web/worker/network", name: "installNetworkClient"},
        terminal: {entryPoint: "hosts/terminal", name: "installNetworkClient"},
    },
];

export function reachableHostFeatureMains(table: readonly HostFeatureMain[], reachableSystemLists: readonly CatalogSystemList[]): HostFeatureMain[] {
    return table.filter(entry => {
        const list = engineSystemListOf(entry.systemList);
        return list !== undefined && reachableSystemLists.includes(list);
    });
}
