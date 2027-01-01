import {lerpPackedRgb} from "@jsengine/engine/animation";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {Color} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalPosition} from "@jsengine/engine/translation";
import {switchChannelOf} from "../gates";
import {FloorSwitch, SwitchGate} from "../pieceComponents";
import {switchLitColor} from "../switchLooks";
import {GateSlotPart} from "./lookComponents";
import {PieceLookSystem} from "./pieceLookSystem";
import {MarbleConfig} from "../../generated/resources";
import {FloorSwitchSystem} from "../switches";

const COVERED_UNITS = 0.01;
const SLOT_ROWS = {write: {part: GateSlotPart, mesh: RenderMesh}};
const SWITCH_ROWS = {read: {floorSwitch: FloorSwitch}};

export class GateLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([GateSlotPart, RenderMesh]);
    private readonly switches = this.createEntityQuery([FloorSwitch]);
    private readonly openColors = new Map<number, Color>();

    protected animate(): void {
        const config = this.world.resources.get(MarbleConfig);
        this.openColors.clear();
        this.switches.stream(SWITCH_ROWS).consume(({floorSwitch}) => {
            if (floorSwitch.pressed) this.openColors.set(floorSwitch.channel, switchLitColor(config, floorSwitch));
        });
        this.parts.stream(SLOT_ROWS).consume(this.light);
    }

    private readonly light = ({part, mesh}: {part: GateSlotPart; mesh: RenderMesh}): void => {
        const entities = this.world.entityManager, gate = entities.getComponent<SwitchGate>(part.owner, SwitchGate), position = entities.getComponent<LocalPosition>(part.owner, LocalPosition);
        if (gate === undefined || position === undefined) return;
        mesh.mesh = position.y < gate.closedYUnits - COVERED_UNITS ? part.slotMesh : undefined;
        const lit = this.openColors.get(gate.channel) ?? switchChannelOf(this.world.resources.get(MarbleConfig), gate.channel)?.color ?? Color.BLACK;
        mesh.color = lerpPackedRgb(Color.BLACK, lit, this.looks.gateSlotShade);
    };

    override updateBefore(): readonly SystemCtor<System>[] {
        return [...super.updateBefore(), FloorSwitchSystem];
    }
}
