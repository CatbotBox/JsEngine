import type {HttpFetch} from "../project/httpFetch";
import {OwnerSharingClient} from "../project/ownerSharingClient";
import type {ServerEventStream} from "../project/serverEvents";
import {PROJECT_EVENT_SHARING_CHANGED} from "../project/sharingApi";

export type SharingRights =
    | {readonly kind: "owner"; readonly ownerKey: string}
    | {readonly kind: "refused"; readonly problem: string};

export interface OwnedProjectSharing {
    readonly kind: "owner";
    readonly projectId: string;
    readonly client: Pick<OwnerSharingClient, "state" | "change">;

    onChanged(listener: () => void): () => void;
}

export type ProjectSharingAccess =
    | {readonly kind: "visitor"}
    | {readonly kind: "refused"; readonly problem: string}
    | OwnedProjectSharing;

export interface SharedServer {
    readonly fetch: HttpFetch;
    readonly events: Pick<ServerEventStream, "on" | "onConnection">;
    readonly projectId: string;
}

export const SHARE_FROM_OUTER_EDITOR = "This editor runs inside another editor's Play. Share the project from the outer editor.";
export const SHARE_FROM_LOCALHOST_PAGE = "This page was not opened as the owner's editor, so it cannot share the project. "
    + "Open the localhost address that jsengine edit printed, in a tab of its own, and share from there.";

export const VISITOR: ProjectSharingAccess = {kind: "visitor"};

const NO_RIGHTS: SharingRights = {kind: "refused", problem: SHARE_FROM_LOCALHOST_PAGE};

export function sharingRightsOf(ownerKeyOrNone: string | undefined): SharingRights {
    return ownerKeyOrNone === undefined ? NO_RIGHTS : {kind: "owner", ownerKey: ownerKeyOrNone};
}

export function projectSharingAccessOf(server: SharedServer, rights: SharingRights = NO_RIGHTS): ProjectSharingAccess {
    if (rights.kind === "refused") return rights;
    const {fetch, events, projectId} = server;
    return {
        kind: "owner",
        projectId,
        client: new OwnerSharingClient(fetch, rights.ownerKey),
        onChanged: listener => {
            const stopFollowingChanges = events.on(PROJECT_EVENT_SHARING_CHANGED, () => listener());
            const stopFollowingConnection = events.onConnection(connection => {
                if (connection.kind === "open") listener();
            });
            return () => {
                stopFollowingChanges();
                stopFollowingConnection();
            };
        },
    };
}
