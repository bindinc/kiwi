import assert from 'node:assert/strict';
import test from 'node:test';
import { subscriptionPeriods } from '../../../assets/js/app/subscription-periods.js';
import { publications } from '../../../assets/js/app/customer-overview.js';

function order(id, sequelOrderId = null, changes = {}) {
    return { historyOrderId: id, orderNumber: 'order-' + id, sequelOrderId, credentialKey: 'publisher',
        titleCode: 'TKP', fullTitle: 'TrosKompas', kind: 'guide', status: 'active', ...changes };
}

test('explicit sequels form a chain in source order even across shuffled results', () => {
    const first = order('01', '02'), second = order('02', '03'), third = order('03');
    const separate = order('04');
    assert.deepEqual(subscriptionPeriods([third, second, first, separate]), [[first, second, third], [separate]]);
});

test('missing, ambiguous and circular references never hide a subscription or join unrelated orders', () => {
    const rows = [order('01', '02'), order('02', '01'), order('03', '04'), order('04', null, { credentialKey: 'other' }),
        order('05', '06'), order('06'), order('07', '06'), order('08', '08'), order('09', '10'), order('10'), order('10')];
    const groups = subscriptionPeriods(rows);
    assert.ok(groups.every(group => group.length === 1));
    assert.deepEqual(new Set(groups.flat()), new Set(rows));
});

test('a linked offer has one heading and cover, scannable payments and details opened on the applicable period', () => {
    const first = order('01', '02', { startDate: '2026-01-01', endDate: '2026-06-30', paymentMethod: 'iDEAL' });
    const second = order('02', null, { startDate: '2026-07-01', paymentMethod: 'Incasso', invoiceFrequency: 'Maandelijks' });
    const customer = { subscriptions: [second, first], canEditProfile: false };
    const summer = publications(customer, '2026-07-01');
    assert.equal((summer.match(/<article /g) || []).length, 1);
    assert.equal((summer.match(/<img /g) || []).length, 1);
    assert.match(summer, /<details class="record-period">\s*<summary><strong>Eerste periode/);
    assert.match(summer, /<details class="record-period" open>\s*<summary><strong>Vervolgperiode/);
    assert.match(summer, /Incasso · Maandelijks<\/span><\/summary>/);
    assert.match(publications(customer, '2026-06-30'), /<details class="record-period" open>\s*<summary><strong>Eerste periode/);
});

test('the four membership codes use the matching local publisher artwork', () => {
    globalThis.kiwiAssetPaths = { avrotrosLogo: '/avrotros.svg', kroncrvLogo: '/kroncrv.svg' };
    try {
        for (const [titleCode, image] of [['ATL','avrotros'], ['ATV','avrotros'], ['ATM','avrotros'], ['STKN','kroncrv']]) {
            const html = publications({ subscriptions: [order('1', null, {kind:'membership',titleCode})] });
            assert.ok(html.includes('src="/' + image + '.svg"'));
        }
    } finally { delete globalThis.kiwiAssetPaths; }
});
