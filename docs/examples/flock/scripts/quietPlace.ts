import {Component} from "@jsengine/engine/core";
import type {EntityQuery} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";

export class QuietPlace extends Component {
    public widthUnits = 1;
    public heightUnits = 1;
}

interface QuietPlaces {
    readonly stream: EntityQuery<(typeof QuietPlace | typeof LocalPosition)[]>["stream"];
}

export function isInQuietPlace(places: QuietPlaces, x: number, y: number): boolean {
    let isQuiet = false;
    places.stream({read: {place: QuietPlace, position: LocalPosition}}).forEach(({place: {widthUnits, heightUnits}, position}) => {
        isQuiet ||= Math.abs(x - position.x) < widthUnits * HALF && Math.abs(y - position.y) < heightUnits * HALF;
    });
    return isQuiet;
}
