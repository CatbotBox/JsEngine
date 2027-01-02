const NAME_RISE_UNITS = 3.1;
const NAME_HALF_HEIGHT_UNITS = 0.75;
const BODY_HALF_WIDTH_UNITS = 1.3;
const BODY_HALF_HEIGHT_UNITS = 1.9;
const SHOWN_ALREADY_ALLOWANCE_UNITS = 0.4;
const NO_ALLOWANCE_UNITS = 0;

export interface NamedSpot {
    readonly x: number;
    readonly y: number;
    readonly halfWidthUnits: number;
    readonly distance: number;
    readonly isShown: boolean;
}

function nameCoversName(name: NamedSpot, nearer: NamedSpot, allowanceUnits: number): boolean {
    return Math.abs(name.x - nearer.x) < name.halfWidthUnits + nearer.halfWidthUnits - allowanceUnits && Math.abs(name.y - nearer.y) < 2 * NAME_HALF_HEIGHT_UNITS - allowanceUnits;
}

function nameCoversBody(name: NamedSpot, nearer: NamedSpot, allowanceUnits: number): boolean {
    return Math.abs(name.x - nearer.x) < name.halfWidthUnits + BODY_HALF_WIDTH_UNITS - allowanceUnits && Math.abs(name.y - NAME_RISE_UNITS - nearer.y) < NAME_HALF_HEIGHT_UNITS + BODY_HALF_HEIGHT_UNITS - allowanceUnits;
}

export function namesWithRoom<Spot extends NamedSpot>(spots: readonly Spot[], mostShown: number): ReadonlySet<Spot> {
    const nearestFirst = [...spots].sort((a, b) => a.distance - b.distance), shown = new Set<Spot>();
    for (let index = 0; index < nearestFirst.length && shown.size < mostShown; index++) {
        const spot = nearestFirst[index], allowance = spot.isShown ? SHOWN_ALREADY_ALLOWANCE_UNITS : NO_ALLOWANCE_UNITS;
        let hasRoom = true;
        for (let nearer = 0; nearer < index && hasRoom; nearer++) {
            const other = nearestFirst[nearer];
            hasRoom = !nameCoversBody(spot, other, allowance) && !(shown.has(other) && nameCoversName(spot, other, allowance));
        }
        if (hasRoom) shown.add(spot);
    }
    return shown;
}
