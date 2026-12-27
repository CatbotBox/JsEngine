import {Color} from "@jsengine/engine/rendering";
import type {Random} from "@jsengine/engine/math";
import {blob, box, scattered, stain} from "./artKit";
import type {ArtPart} from "./artParts";
import {ArenaTheme} from "./arenaThemes";
import type {GroundArea} from "./groundParts";

type OutsideProp = (x: number, y: number, random: Random) => readonly ArtPart[];

const PROPS_ACROSS = 24;
const PROPS_ALONG = 16;

function leafyTree(rgb: Color): OutsideProp {
    return (x, y, random) => {
        const radius = random.between(1.6, 2.7);
        return [
            stain(x + 0.67, y + 1, radius * 1.2, Color.hex("#000000"), 0.7),
            blob(random, x, y, radius, 10, 0.2, {rgb, tone: 0.7}), blob(random, x - 0.33, y - 0.33, radius * 0.75, 9, 0.2, {rgb}), blob(random, x - 0.5, y - 0.67, radius * 0.38, 7, 0.2, {rgb, tone: 1.3}),
        ];
    };
}

const snowyPine: OutsideProp = (x, y, random) => {
    const radius = random.between(1.5, 2.4);
    return [stain(x + 0.67, y + 1, radius * 1.2, Color.hex("#000000"), 0.7), ...[Color.hex("#35504c"), Color.hex("#4a6b65"), Color.hex("#dbe6ee")].map((rgb, tier) => blob(random, x, y, radius * (1 - tier * 0.3), 8, 0.25, {rgb}))];
};

const boulder: OutsideProp = (x, y, random) => {
    const radius = random.between(1, 2.2);
    return [stain(x + 0.33, y + 0.67, radius * 1.2, Color.hex("#000000"), 0.7), blob(random, x, y, radius, 7, 0.25, {rgb: Color.hex("#9a7f58"), relief: 0.25}), blob(random, x - 0.33, y - 0.33, radius * 0.5, 6, 0.25, {rgb: Color.hex("#b89b6d")})];
};

const parkedContainer: OutsideProp = (x, y, random) => {
    const rgb = [Color.hex("#7a4638"), Color.hex("#3a656c"), Color.hex("#826a43"), Color.hex("#57606a")][random.indexBelow(4)];
    return [box(x, y, 3, 1.17, 0, {rgb, relief: 0.25, casts: true}), box(x, y, 2.33, 0.67, 0, {rgb, stripes: {periodUnits: 1, light: 0.72}})];
};

const rubble: OutsideProp = (x, y, random) => scattered(4, () => [blob(random, x + random.between(-1.4, 1.4), y + random.between(-1, 1), random.between(0.5, 1), 6, 0.3, {rgb: Color.hex("#5a4d41"), relief: 0.25, casts: true})]);

const OUTSIDE_PROPS: Readonly<Record<ArenaTheme, OutsideProp>> = {
    town: leafyTree(Color.hex("#56694a")),
    depot: parkedContainer,
    fortress: snowyPine,
    ruins: boulder,
    bunkers: leafyTree(Color.hex("#4c6a3a")),
    trenches: rubble,
};

export function outsideParts(theme: ArenaTheme, area: GroundArea, marginX: number, marginY: number, random: Random): readonly ArtPart[] {
    const prop = OUTSIDE_PROPS[theme];
    return [
        ...scattered(PROPS_ACROSS, () => prop((random.next() < 0.5 ? -1 : 1) * (area.halfX + random.between(3.4, marginX - 1)), random.between(-area.halfY - marginY, area.halfY + marginY), random)),
        ...scattered(PROPS_ALONG, () => prop(random.between(-area.halfX, area.halfX), (random.next() < 0.5 ? -1 : 1) * (area.halfY + random.between(3.6, marginY)), random)),
    ];
}
