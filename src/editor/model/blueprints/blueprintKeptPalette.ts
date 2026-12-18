import type {BlueprintReport, BlueprintReportRequest, BlueprintReportResponse} from "../../project/blueprintReportApi";

type KeyedPalette = Pick<BlueprintReport, "paletteKey" | "palette" | "components" | "systems">;

export class BlueprintKeptPalette {
    private kept: KeyedPalette | undefined;

    public requestWithKey(request: BlueprintReportRequest): BlueprintReportRequest {
        return this.kept === undefined ? request : {...request, paletteKey: this.kept.paletteKey};
    }

    public filledOrUndefined(response: BlueprintReportResponse): BlueprintReport | undefined {
        if (response.palette !== undefined) {
            this.kept = {paletteKey: response.paletteKey, palette: response.palette, components: response.components, systems: response.systems};
            return {...response, palette: response.palette};
        }
        const kept = this.kept?.paletteKey === response.paletteKey ? this.kept : undefined;
        this.kept = kept;
        return kept === undefined ? undefined : {...response, ...kept};
    }
}
