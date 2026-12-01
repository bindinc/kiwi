import assert from 'node:assert/strict';
import test from 'node:test';
import {
    historyPageSize, historySources, loadHistorySource, subscriptionHistory
} from '../../../assets/js/app/subscription-history.js';

const label = (key) => key;
const today = '2026-11-30';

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

    await Promise.all(sources.map((source) => loadHistorySource(source, { get: pageFor }, () => true)));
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
    await assert.rejects(loadHistorySource(source, api, () => true), /Supplier unavailable/);
    fail = false;
    await loadHistorySource(source, api, () => true);
    await loadHistorySource(source, api, () => true);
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
    await loadHistorySource(source, api, () => isCurrent);
    assert.deepEqual(source.entries, []);
    assert.equal(source.nextPage, 0);
});
