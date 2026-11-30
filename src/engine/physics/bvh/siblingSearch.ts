import type {BvhNodes} from "./bvhNodes";

export function bestSiblingFor(nodes: BvhNodes, root: number, leaf: number): number {
    const area = nodes.area, left = nodes.left, right = nodes.right, leafArea = area[leaf];
    let node = root, nodeArea = area[root], directCost = nodes.unionArea(root, leaf), inheritedCost = 0;
    let best = root, bestCost = directCost;
    while (!nodes.isLeaf(node)) {
        const cost = directCost + inheritedCost;
        if (cost < bestCost) {
            best = node;
            bestCost = cost;
        }
        inheritedCost += directCost - nodeArea;
        const l = left[node], r = right[node], leftIsLeaf = nodes.isLeaf(l), rightIsLeaf = nodes.isLeaf(r);
        const directLeft = nodes.unionArea(l, leaf), directRight = nodes.unionArea(r, leaf);
        let lowerLeft = Infinity, lowerRight = Infinity;
        if (leftIsLeaf) {
            if (directLeft + inheritedCost < bestCost) {
                best = l;
                bestCost = directLeft + inheritedCost;
            }
        } else lowerLeft = inheritedCost + (directLeft - area[l]) + Math.min(leafArea, area[l]);
        if (rightIsLeaf) {
            if (directRight + inheritedCost < bestCost) {
                best = r;
                bestCost = directRight + inheritedCost;
            }
        } else lowerRight = inheritedCost + (directRight - area[r]) + Math.min(leafArea, area[r]);
        if (leftIsLeaf && rightIsLeaf) break;
        if (bestCost <= lowerLeft && bestCost <= lowerRight) break;
        if (lowerLeft === lowerRight && !leftIsLeaf) {
            lowerLeft = nodes.centreDistanceSquared(l, leaf);
            lowerRight = nodes.centreDistanceSquared(r, leaf);
        }
        if (lowerLeft < lowerRight && !leftIsLeaf) {
            node = l;
            nodeArea = area[l];
            directCost = directLeft;
        } else {
            node = r;
            nodeArea = area[r];
            directCost = directRight;
        }
    }
    return best;
}
