import {lerpPackedRgb} from "@jsengine/engine/animation";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {ChevronPart} from "./lookComponents";
import {CHEVRON_COUNT} from "./dressPads";
import {PieceLookSystem} from "./pieceLookSystem";

const CHEVRON_ROWS = {read: {part: ChevronPart}, write: {mesh: RenderMesh}};

export class BoostLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([ChevronPart, RenderMesh]);

    protected animate(): void {
        this.parts.stream(CHEVRON_ROWS).consume(this.chase);
    }

    private readonly chase = ({part, mesh}: {part: Readonly<Pick<ChevronPart, "slot">>; mesh: RenderMesh}): void => {
        const {baseColor, peakColor, periodMs} = this.looks.chevrons;
        mesh.color = lerpPackedRgb(baseColor, peakColor, this.pulse(periodMs, part.slot / CHEVRON_COUNT));
    };
}
