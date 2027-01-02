import type {RandomSource} from "@jsengine/engine/math";
import type {UnderworksConfig} from "../../generated/resources";
import type {Digger} from "./diggerComponents";

const MOST_TRIES = 200;
const NAME_SEPARATOR = " ";

export type DiggerName = Pick<Digger, "firstName" | "secondName">;

function indexBelow(random: RandomSource, length: number): number {
    return Math.floor(random.next() * length);
}

export function nameTextOf({names: {first, second}}: UnderworksConfig, {firstName, secondName}: Readonly<DiggerName>): string {
    return [first[firstName], second[secondName]].join(NAME_SEPARATOR);
}

export function unusedName({names: {first, second}}: UnderworksConfig, random: RandomSource, isUsed: (name: DiggerName) => boolean): DiggerName {
    let name: DiggerName = {firstName: indexBelow(random, first.length), secondName: indexBelow(random, second.length)};
    for (let attempt = 0; attempt < MOST_TRIES && isUsed(name); attempt++) name = {firstName: indexBelow(random, first.length), secondName: indexBelow(random, second.length)};
    return name;
}
