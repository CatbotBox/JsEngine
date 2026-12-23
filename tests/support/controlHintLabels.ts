import {readFileSync} from "fs";
import {join} from "path";
import type {DeviceHint} from "../../src/engine/input";

interface LabelledEntity {
    readonly name: string;
    readonly components: {readonly ControlHintText?: DeviceHint};
}

export function controlHintOf(projectDirectory: string, file: string, label: string): DeviceHint {
    const {entities} = JSON.parse(readFileSync(join(projectDirectory, file), "utf8")) as {readonly entities: readonly LabelledEntity[]};
    const hint = entities.find(({name}) => name === label)?.components.ControlHintText;
    if (hint === undefined) throw new Error(`${file} has no control hint on "${label}"`);
    return hint;
}
