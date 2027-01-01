import {lerpPackedRgb} from "@jsengine/engine/animation";
import {Color} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {switchChannelOf} from "../gates";
import {FloorSwitch} from "../pieceComponents";
import {switchLitColor} from "../switchLooks";
import {CountdownPart} from "./lookComponents";
import {PartAssembler, UNIT} from "./partAssembler";
import type {Placement} from "./partAssembler";
import {QUARTER_TURN_RAD, SizedMeshes} from "./partLayouts";
import {ahead} from "./piece";
import {PieceLookSystem} from "./pieceLookSystem";
import {MarbleConfig} from "../../generated/resources";

const PIPS_PER_SIDE = 3;
const PIP_COUNT = 12;
const PIP_REACH_UNITS = 0.4725;
const PIP_PITCH_UNITS = 0.29;
const MIDDLE_PIP = 1;
const HALF_TURN_RAD = Math.PI;
const COUNTDOWN_ROWS = {read: {part: CountdownPart}, write: {mesh: RenderMesh}};

export function litPipsOf({pressed, remainingMs, openMs}: Readonly<Pick<FloorSwitch, "pressed" | "remainingMs" | "openMs">>): number {
    return pressed ? Math.ceil(PIP_COUNT * remainingMs / openMs) : PIP_COUNT;
}

export function pipPlacements(count: number): readonly Placement[] {
    return Array.from({length: count}, (_, index): Placement => {
        const fromEnd = PIP_COUNT - 1 - index, turnRad = HALF_TURN_RAD - Math.floor(fromEnd / PIPS_PER_SIDE) * QUARTER_TURN_RAD - HALF_TURN_RAD;
        return {at: ahead([0, 0, 0], turnRad, PIP_REACH_UNITS, (fromEnd % PIPS_PER_SIDE - MIDDLE_PIP) * PIP_PITCH_UNITS), turnRad};
    });
}

export class CountdownLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([CountdownPart, RenderMesh]);
    private readonly rings = new SizedMeshes();

    protected animate(): void {
        this.parts.stream(COUNTDOWN_ROWS).consume(this.count);
    }

    private readonly count = ({part, mesh}: {part: Readonly<Pick<CountdownPart, "owner">>; mesh: RenderMesh}): void => {
        const floorSwitch = this.world.entityManager.getComponent<FloorSwitch>(part.owner, FloorSwitch), config = this.world.resources.get(MarbleConfig);
        if (floorSwitch === undefined) return;
        const pips = litPipsOf(floorSwitch), color = switchChannelOf(config, floorSwitch.channel)?.color ?? Color.BLACK;
        mesh.mesh = pips === 0 ? undefined : this.rings.of(`pips${pips}`, UNIT, () => new PartAssembler().add(this.looks.meshes.countdownPip, ...pipPlacements(pips)));
        mesh.color = floorSwitch.pressed ? switchLitColor(config, floorSwitch) : lerpPackedRgb(Color.BLACK, color, this.looks.idleCountdownShade);
    };
}
