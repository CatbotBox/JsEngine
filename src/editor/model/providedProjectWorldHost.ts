import type {ProjectWorldHost} from "./projectWorldSession";

let providedHost: ProjectWorldHost | undefined;

export type WithdrawProjectWorldHost = () => void;

export function provideProjectWorldHost(host: ProjectWorldHost): WithdrawProjectWorldHost {
    providedHost = host;
    return () => {
        if (providedHost === host) providedHost = undefined;
    };
}

export function providedProjectWorldHost(): ProjectWorldHost | undefined {
    return providedHost;
}
