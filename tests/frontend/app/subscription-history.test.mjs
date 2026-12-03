import assert from 'node:assert/strict';
import test from 'node:test';
import {
    createHistoryLoader, historyPageSize, historyRequestBudget, historySources, subscriptionHistory
} from '../../../assets/js/app/subscription-history.js';

const label = (key) => key;
const today = '2026-11-30';

function readHistory(sources, api, options) {
    return new Promise((resolve) => {
        const loader = createHistoryLoader(api, () => true, () => {
            if (sources.every((source) => !source.pending)) resolve();
        });
        loader.load(sources, options);
    });
}

test('combines unsorted pages and linked orders before choosing the newest 50', async () => {
    const first = { historyOrderId: 'old', credentialKey: 'publisher' };
    const sequel = { historyOrderId: 'new', credentialKey: 'publisher', terminationDate: '2022-01-01' };
    const periods = [first, sequel];
    const sources = historySources(periods, { personId: 'customer', credentialKey: 'fallback' }, '/api/v1/persons');
    const pageFor = (url) => {
        const match = /orders\/([^/]+)\/([^?]+)\?credentialKey=publisher&page=(\d+)$/.exec(url);
        assert.ok(match);
        const [, order, section, page] = match;
        if (order === 'new' && section === 'intermissions') {
            return { items: [{ start: '2026-11-01', end: '2026-11-14', memo: 'Resume after two weeks' }], hasMore: false };
        }
        if (order === 'old' && section === 'complaints') {
            const year = 2023 + Number(page);
            const items = Array.from({ length: 20 }, (_, index) => ({
                start: year + '-01-' + String(index + 1).padStart(2, '0')
            }));
            return { items, hasMore: page !== '2' };
        }
        return { items: [], hasMore: false };
    };

    await readHistory(sources, { get: pageFor });
    const { events } = subscriptionHistory(periods, null, sources, today, label);
    assert.equal(historyPageSize, 50);
    assert.equal(events.slice(0, historyPageSize).at(-1).start, '2023-01-12');
    assert.equal(events.slice(historyPageSize).length, 12);
    assert.equal(events[0].kind, 'historyIntermission');
    assert.equal(events[0].entry.memo, 'Resume after two weeks');
    assert.equal(events[0].order, sequel);
    assert.equal(events[1].start, '2025-01-20');
    assert.equal(events.at(-1).kind, 'termination');
});

test('summarizes the active revision, labels future changes, and keeps unknown dates at the end', () => {
    const order = { historyOrderId: 'order', paymentMethod: 'Bank' };
    const [revisions, complaints, intermissions] = historySources(
        [order], { personId: 'customer', credentialKey: 'publisher' }, '/persons'
    );
    revisions.done = true;
    revisions.entries = [
        { start: '2027-01-01', paymentMethod: 'Factuur' },
        { start: '2025-06-01', end: '2025-12-31', paymentMethod: 'Bank' },
        { start: '2026-01-01', end: '2026-12-31', paymentMethod: 'Bank' },
        { start: '2025-01-01', end: '2025-05-31', paymentMethod: 'Factuur' }
    ];
    complaints.entries = [{ label: 'No recorded date', memo: 'Replacement requested' }];
    intermissions.entries = [{ start: '2026-09-10T00:00:00Z' }];

    const result = subscriptionHistory([order], order, [revisions, complaints, intermissions], today, label);
    assert.equal(result.current.start, '2026-01-01');
    assert.deepEqual(result.events.map(({ kind, start }) => [kind, start]), [
        ['historyChange', '2027-01-01'],
        ['historyIntermission', '2026-09-10'],
        ['historyChange', '2025-06-01'],
        ['historyPeriod', '2025-01-01'],
        ['historyComplaint', '']
    ]);
    assert.equal(result.events[0].future, true);
    assert.deepEqual(result.events[2].changes, [{ key: 'payment', before: 'Factuur', after: 'Bank' }]);
    assert.equal(result.events.at(-1).entry.memo, 'Replacement requested');
});

test('retries the failed page without repeating completed pages', async () => {
    const source = { url: '/history?credentialKey=publisher', nextPage: 0, entries: [], done: false };
    const urls = [];
    let fail = true;
    const api = {
        async get(url) {
            urls.push(url);
            if (url.endsWith('page=0')) return { items: [{ label: 'First' }], hasMore: true };
            if (fail) throw new Error('Supplier unavailable');
            return { items: [{ label: 'Second' }], hasMore: false };
        }
    };
    await readHistory([source], api);
    assert.equal(source.failed, true);
    fail = false;
    await readHistory([source], api, { retry: true });
    await readHistory([source], api);
    assert.deepEqual(urls.map((url) => url.at(-1)), ['0', '1', '1']);
    assert.deepEqual(source.entries.map(({ label }) => label), ['First', 'Second']);
});

test('stops collecting when the timeline is detached while a request is pending', async () => {
    const source = { url: '/history?credentialKey=publisher', nextPage: 0, entries: [], done: false };
    let isCurrent = true;
    const api = {
        async get() {
            isCurrent = false;
            return { items: [{ label: 'Previous customer' }], hasMore: true };
        }
    };
    const loader = createHistoryLoader(api, () => isCurrent, () => {});
    loader.load([source]);
    await new Promise(setImmediate);
    assert.deepEqual(source.entries, []);
    assert.equal(source.nextPage, 0);
});

test('publishes the first page while later pages are pending and shares requests across views', async () => {
    const source = { url: '/history?credentialKey=publisher', nextPage: 0, entries: [], done: false };
    const calls = [];
    let releasePage;
    const later = new Promise((resolve) => { releasePage = resolve; });
    const loader = createHistoryLoader({
        async get(url) {
            calls.push(url);
            if (url.endsWith('page=0')) return { items: [{ label: 'First page' }], hasMore: true };
            return later;
        }
    }, () => true, () => {});
    loader.load([source]);
    loader.load([source]);
    await new Promise(setImmediate);
    assert.equal(source.pending, true);
    assert.equal(source.done, false);
    assert.deepEqual(source.entries, [{ label: 'First page' }]);
    assert.deepEqual(calls.map((url) => url.at(-1)), ['0', '1']);

    releasePage({ items: [{ label: 'Later page' }], hasMore: false });
    await new Promise(setImmediate);
    assert.equal(source.done, true);
    assert.equal(source.entries.length, 2);
});

test('bounds the current revision by the actual order validity period', () => {
    const order = { periodStartDate: '2024-01-01', endDate: '2026-12-31', paymentMethod: 'Bank' };
    const revisions = {
        order, section: 'revisions', done: true,
        entries: [{ start: '2023-12-23', end: '2999-01-01', paymentMethod: 'Bank' }]
    };
    const { current } = subscriptionHistory([order], order, [revisions], today, label);
    assert.equal(current.start, '2024-01-01');
    assert.equal(current.end, '2026-12-31');
});

test('detects an effective commitment change from a product default to an order commitment', () => {
    const order = {};
    const revisions = {
        order, section: 'revisions', done: true,
        entries: [
            { start: '2023-01-01', end: '2023-12-31', subscriptionType: 'DL6MND' },
            { start: '2024-01-01', subscriptionType: 'DL6MND', commitmentCode: '12MND' }
        ]
    };
    const { events } = subscriptionHistory([order], null, [revisions], today, label);
    assert.equal(events[0].kind, 'historyChange');
    assert.deepEqual(events[0].changes, [{ key: 'historyCommitment', before: '18 months', after: '12 months' }]);
    assert.equal(events[0].terms.orderCommitment, '12 months');
    assert.equal(events[1].terms.defaultCommitment, '18 months');
});

test('bounds the initial scan for customers with many orders and continues without repeating earlier pages', async () => {
    const orders = Array.from({ length: 100 }, (_, id) => ({ historyOrderId: String(id + 1) }));
    const sources = historySources(orders, { personId: 'customer', credentialKey: 'publisher' }, '/persons');
    const requests = [];
    const api = { async get(url) {
        requests.push(url);
        return { items: [], hasMore: false };
    } };
    await readHistory(sources, api);
    assert.equal(requests.length, historyRequestBudget);
    assert.equal(sources.filter((source) => source.done).length, historyRequestBudget);
    await readHistory(sources, api);
    assert.equal(requests.length, historyRequestBudget * 2);
    assert.equal(new Set(requests).size, requests.length);
});

test('bounds long sources and resumes from the first unread page', async () => {
    const [source] = historySources([{ historyOrderId: 'order' }], { personId: 'customer', credentialKey: 'publisher' }, '/persons');
    const pages = [];
    const api = { async get(url) {
        const page = Number(url.split('page=').at(-1));
        pages.push(page);
        return { items: [], hasMore: page < historyRequestBudget };
    } };
    await readHistory([source], api);
    assert.equal(pages.length, historyRequestBudget);
    assert.equal(source.done, false);
    await readHistory([source], api);
    assert.equal(pages.at(-1), historyRequestBudget);
    assert.equal(source.done, true);
});

test('termination events retain the reason code and prefer the order’s description', () => {
    const cases = [
        ['F', ' NULL ', 'F – Foutieve invoer / valse opgave'],
        ['H', 'H', 'H – Herroeping'],
        ['PV', undefined, 'PV – Prijsverhoging'],
        ['F', 'Omschrijving uit Abel', 'F – Omschrijving uit Abel'],
        ['NEW', 'Nieuwe reden', 'NEW – Nieuwe reden'],
        ['NEW', null, 'NEW'],
        [null, 'Alleen omschrijving', 'Alleen omschrijving'],
        ['NULL', null, '']
    ];
    for (const [terminationReason, terminationReasonDescription, expected] of cases) {
        const order = { terminationDate: today, terminationReason, terminationReasonDescription };
        const { events } = subscriptionHistory([order], null, [], today, label);
        assert.equal(events[0].entry.label, expected);
    }
});
