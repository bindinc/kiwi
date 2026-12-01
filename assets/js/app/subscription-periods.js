// PPA links a source order to its sequel by order ID. Combination orders are separate products.
export function subscriptionPeriods(orders) {
    const key = (order, id) => JSON.stringify([order.credentialKey || '', id]);
    const byId = new Map();
    for (const order of orders) {
        if (!order.historyOrderId) continue;
        const id = key(order, order.historyOrderId);
        byId.set(id, byId.has(id) ? null : order);
    }

    const next = new Map();
    const previous = new Map();
    for (const order of orders) {
        if (!order.sequelOrderId || byId.get(key(order, order.historyOrderId)) !== order) continue;
        const target = byId.get(key(order, order.sequelOrderId));
        if (!target || target === order) continue;
        // Ambiguous incoming links cannot establish a single sequence of periods.
        previous.set(target, previous.has(target) ? null : order);
        next.set(order, target);
    }
    const visited = new Set();
    const groups = [];
    for (const first of orders) {
        if (previous.get(first) || visited.has(first)) continue;
        const periods = [];
        let current = first;
        while (current && !visited.has(current)) {
            periods.push(current);
            visited.add(current);
            const target = next.get(current);
            current = previous.get(target) === current ? target : null;
        }
        groups.push(periods);
    }
    // A circular source link has no first period. Keep each affected order visible.
    for (const order of orders) {
        if (!visited.has(order)) groups.push([order]);
    }
    return groups;
}
