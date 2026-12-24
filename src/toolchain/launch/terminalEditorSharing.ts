import {sharingOfFlags} from "../../editor/desktop";
import type {EditorSharing} from "../../editor/desktop";
import type {LaunchParameters} from "../../engine/project/launchParameters";
import {distFileFor} from "../../hosts/desktop";

function isBuiltPage(webDist: string, page: string): boolean {
    return distFileFor(webDist, `/${page}`) !== undefined;
}

export function terminalSharingOf(parameters: LaunchParameters, webDist: string): EditorSharing | undefined {
    const sharing = sharingOfFlags(name => parameters.get(name));
    const page = sharing?.terms.pagePathOrNone;
    if (sharing === undefined || page === undefined || isBuiltPage(webDist, page)) return sharing;
    const {pagePathOrNone: _unbuilt, ...terms} = sharing.terms;
    return {...sharing, terms};
}
