import type {HttpFetch} from "../project/httpFetch";
import {NO_OWNER_RIGHTS} from "../project/ownerRights";
import type {OwnerRights} from "../project/ownerRights";
import {OwnerSharingClient} from "../project/ownerSharingClient";
import type {ServerEventStream} from "../project/serverEvents";
import {PROJECT_EVENT_SHARING_CHANGED} from "../project/sharingApi";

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

export const VISITOR: ProjectSharingAccess = {kind: "visitor"};

export function projectSharingAccessOf(server: SharedServer, rights: OwnerRights = NO_OWNER_RIGHTS): ProjectSharingAccess {
    if (rights.kind === "refused") return {kind: "refused", problem: rights.sharingProblem};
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
