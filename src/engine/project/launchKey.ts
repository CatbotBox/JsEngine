import {Resource} from "../core";

export class LaunchKey extends Resource {
    public constructor(public readonly valueOrNone: string | undefined = undefined) {
        super();
    }
}
