import { orderDescriptions } from './order-descriptions.js';

export const historyPageSize = 50;
const sections = ['revisions', 'complaints', 'intermissions'];
const compareText = (a, b) => a.localeCompare(b);

export function historyDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:$|T| )/.test(value) ? value.slice(0, 10) : '';
}

export function historySources(periods, customer, personsUrl) {
    return periods.filter((order) => order.historyOrderId).flatMap((order) => {
        const base = `${personsUrl}/${encodeURIComponent(customer.personId)}/orders/${encodeURIComponent(order.historyOrderId)}`;
        const credential = encodeURIComponent(order.credentialKey || customer.credentialKey);
        return sections.map((section) => ({
            order,
            section,
            url: `${base}/${section}?credentialKey=${credential}`,
            entries: [],
            nextPage: 0,
            done: false
        }));
    });
}

export async function loadHistorySource(source, api, isCurrent) {
    // The section endpoints do not guarantee chronological ordering across pages.
    while (!source.done && isCurrent()) {
        const result = await api.get(`${source.url}&page=${source.nextPage}`);
        if (!isCurrent()) return;
        source.entries.push(...result.items);
        source.nextPage++;
        source.done = !result.hasMore;
    }
}

export function historyTerms(entry, label) {
    const descriptions = orderDescriptions({ ...entry, subscriptionType: entry.subscriptionType ?? entry.type }, label);
    return {
        historyPublication: entry.label || '',
        type: descriptions.type,
        price: entry.priceGroup,
        payment: descriptions.payment,
        rhythm: descriptions.rhythm,
        [descriptions.usesDefaultCommitment ? 'defaultCommitment' : 'orderCommitment']: descriptions.commitment,
        defaultStop: descriptions.defaultStop,
        terminationCalculation: descriptions.terminationCalculation
    };
}

function revisionEvents(source, currentRevision, today, label) {
    const ordered = source.entries.slice().sort((a, b) => compareText(historyDate(a.start), historyDate(b.start)));
    return ordered.flatMap((entry, index) => {
        const start = historyDate(entry.start);
        const previous = ordered[index - 1];
        const previousStart = historyDate(previous?.start);
        const terms = historyTerms(entry, label);
        const canCompare = source.done && previousStart && start > previousStart;
        const previousTerms = canCompare ? historyTerms(previous, label) : {};
        const changes = Object.entries(terms)
            .filter(([key, after]) => after && previousTerms[key] && after !== previousTerms[key])
            .map(([key, after]) => ({ key, before: previousTerms[key], after }));
        if (entry === currentRevision && !changes.length) return [];
        return [{
            order: source.order, entry, terms, changes, start,
            kind: changes.length ? 'historyChange' : 'historyPeriod',
            future: start > today
        }];
    });
}

export function subscriptionHistory(periods, activeOrder, sources, today, label) {
    const activeRevisions = sources.find((source) => source.order === activeOrder && source.section === 'revisions');
    const currentRevision = activeRevisions?.entries.filter(({ start, end }) => {
        const begins = historyDate(start);
        const ends = historyDate(end);
        return begins && begins <= today && (!ends || ends >= today);
    }).sort((a, b) => compareText(historyDate(b.start), historyDate(a.start)))[0];
    const current = currentRevision || (activeOrder && {
        ...activeOrder,
        start: activeOrder.periodStartDate ?? activeOrder.startDate,
        end: activeOrder.endDate
    });

    const events = sources.flatMap((source) => {
        if (source.section === 'revisions') return revisionEvents(source, currentRevision, today, label);
        const kind = source.section === 'complaints' ? 'historyComplaint' : 'historyIntermission';
        return source.entries.map((entry) => {
            const start = historyDate(entry.start);
            return { order: source.order, entry, kind, start, future: start > today };
        });
    });
    for (const order of periods) {
        const start = historyDate(order.terminationDate);
        if (!start) continue;
        events.push({
            order, start, future: start > today, kind: 'termination', entry: { label: order.terminationReason }
        });
    }
    events.sort((a, b) => compareText(b.start, a.start));
    return { current, events };
}
