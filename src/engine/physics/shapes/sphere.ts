export function sphereOverlapsSphere(ax: number, ay: number, az: number, aRadius: number, bx: number, by: number, bz: number, bRadius: number): boolean {
    const dx = ax - bx, dy = ay - by, dz = az - bz;
    const reach = aRadius + bRadius;
    return dx * dx + dy * dy + dz * dz <= reach * reach;
}
