import { orderDescriptions, terminationReasonLabel } from './order-descriptions.js';

export const historyPageSize = 50;
export const historyRequestBudget = 12;
const sections = ['revisions', 'complaints', 'intermissions'];
const compareText = (a, b) => a.localeCompare(b);

export function historyDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:$|T| )/.test(value) ? value.slice(0, 10) : '';
}

function boundedEnd(entryEnd, orderEnd) {
    const end = historyDate(entryEnd);
    return orderEnd && (!end || orderEnd < end) ? orderEnd : end;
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

export function createHistoryLoader(api, isCurrent, onUpdate) {
    const queue = [];
    let inFlight = 0;
    const concurrency = 4;

    function pump() {
        while (isCurrent() && inFlight < concurrency && queue.length) {
            void readPage(queue.shift());
        }
    }

    async function readPage({ source, batch }) {
        inFlight++;
        try {
            const result = await api.get(`${source.url}&page=${source.nextPage}`);
            if (!isCurrent()) return;
            source.entries.push(...result.items);
            source.nextPage++;
            source.done = !result.hasMore;

        } catch {
            source.failed = true;
        } finally {
            inFlight--;
            const continueSource = isCurrent() && !source.done && !source.failed && batch.remaining > 0;
            source.pending = continueSource;
            if (continueSource) {
                batch.remaining--;
                queue.push({ source, batch });
            }
            if (isCurrent()) {
                onUpdate();
                pump();
            }
        }
    }

    return {
        load(sources, { retry = false } = {}) {
            if (!isCurrent()) return;
            const selected = sources
                .filter((source) => !source.pending && !source.done && Boolean(source.failed) === retry)
                .sort((a, b) => a.nextPage - b.nextPage)
                .slice(0, historyRequestBudget);
            const batch = { remaining: historyRequestBudget - selected.length };
            for (const source of selected) {
                source.failed = false;
                source.pending = true;
                queue.push({ source, batch });
            }
            onUpdate();
            pump();
        }
    };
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

function comparableTerms(terms) {
    const { defaultCommitment, orderCommitment, ...shared } = terms;
    return { ...shared, historyCommitment: orderCommitment || defaultCommitment };
}

function revisionEvents(source, currentRevision, today, label) {
    const ordered = source.entries.slice().sort((a, b) => compareText(historyDate(a.start), historyDate(b.start)));
    return ordered.flatMap((entry, index) => {
        const start = historyDate(entry.start);
        const previous = ordered[index - 1];
        const previousStart = historyDate(previous?.start);
        const terms = historyTerms(entry, label);
        const canCompare = source.done && previousStart && start > previousStart;
        const previousTerms = canCompare ? comparableTerms(historyTerms(previous, label)) : {};
        const changes = Object.entries(comparableTerms(terms))
            .filter(([key, after]) => after && previousTerms[key] && after !== previousTerms[key])
            .map(([key, after]) => ({ key, before: previousTerms[key], after }));
        if (entry === currentRevision && !changes.length) return [];
        const orderEnd = historyDate(source.order.endDate);
        const displayEntry = start <= orderEnd ? { ...entry, end: boundedEnd(entry.end, orderEnd) } : entry;
        return [{
            key: entry, order: source.order, entry: displayEntry, terms, changes, start,
            kind: changes.length ? 'historyChange' : 'historyPeriod',
            future: start > today
        }];
    });
}

export function subscriptionHistory(periods, activeOrder, sources, today, label) {
    const activeRevisions = sources.find((source) => source.done && source.order === activeOrder && source.section === 'revisions');
    const orderStart = historyDate(activeOrder?.periodStartDate ?? activeOrder?.startDate);
    const orderEnd = historyDate(activeOrder?.endDate);
    const currentRevision = activeRevisions?.entries.filter(({ start, end }) => {
        const begins = historyDate(start);
        const ends = historyDate(end);
        return begins && begins <= today && (!ends || ends >= today);
    }).sort((a, b) => compareText(historyDate(b.start), historyDate(a.start)))[0];
    const revisionStart = historyDate(currentRevision?.start);
    const current = activeOrder && {
        ...(currentRevision || activeOrder),
        start: revisionStart > orderStart ? revisionStart : orderStart,
        end: boundedEnd(currentRevision?.end, orderEnd)
    };

    const events = sources.flatMap((source) => {
        if (source.section === 'revisions') return revisionEvents(source, currentRevision, today, label);
        const kind = source.section === 'complaints' ? 'historyComplaint' : 'historyIntermission';
        return source.entries.map((entry) => {
            const start = historyDate(entry.start);
            return { key: entry, order: source.order, entry, kind, start, future: start > today };
        });
    });
    for (const order of periods) {
        const start = historyDate(order.terminationDate);
        if (!start) continue;
        events.push({
            key: order, order, start, future: start > today, kind: 'termination', entry: { label: terminationReasonLabel(order) }
        });
    }
    events.sort((a, b) => compareText(b.start, a.start));
    return { current, events };
}
