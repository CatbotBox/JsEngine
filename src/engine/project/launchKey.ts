import {Resource} from "../core";

export const LAUNCH_KEY_META_NAME = "jsengine-launch-key";

export class LaunchKey extends Resource {
    public constructor(public readonly valueOrNone: string | undefined = undefined) {
        super();
    }
}
