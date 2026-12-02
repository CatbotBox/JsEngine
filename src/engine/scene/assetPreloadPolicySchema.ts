import {AssetPreloadPolicy} from "./assetPreloadPolicy";

export function assetPreloadPolicySchemaMembers(): Readonly<Record<string, AssetPreloadPolicy>> {
    return {AssetDefault: AssetPreloadPolicy.AssetDefault, Always: AssetPreloadPolicy.Always, Never: AssetPreloadPolicy.Never};
}
