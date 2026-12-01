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

test('a future sequel shows its effective start in the summary and retains the original order date', () => {
    const first = order('01', '02', { startDate: '2026-01-01', endDate: '2026-12-31' });
    const sequel = order('02', null, {
        startDate: '2026-01-01',
        periodStartDate: '2027-01-01',
        endDate: '2027-12-31',
        status: 'future'
    });
    const html = publications({ subscriptions: [first, sequel] }, '2026-12-01');
    const periods = html.split('<details class="record-period"');
    assert.match(periods[1], /Eerste periode<\/strong> · Actief · 01-01-2026 – 31-12-2026/);
    assert.match(periods[2], /Vervolgperiode<\/strong> · Toekomstig · 01-01-2027 – 31-12-2027/);
    assert.match(periods[2], /Startdatum<\/dt><dd>01-01-2026/);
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

test('uses the Abel table for period summaries and details without mixing the payment and invoice tables', () => {
    const first = order('01', '02', { subscriptionType: 'PROEF13ED', paymentMethod: 'ideal', invoiceFrequency: 'KD' });
    const second = order('02', null, { subscriptionType: 'NORMAAL', paymentMethod: 'B', invoiceFrequency: 'MD' });
    const html = publications({ subscriptions: [first, second], canEditProfile: false }, '2026-07-01');
    assert.match(html, /Proef 13 edities autostop · Ideal · Kwartaal 13 edities/);
    assert.match(html, /normaal doorlopend abonnement · Bank · Maand Doorlopend/);
    assert.match(html, /Standaardbinding abosoort<\/dt><dd>13 edities/);
    assert.match(html, /Automatische stop abosoort<\/dt><dd>Einde proefperiode/);
});

test('preserves the independent commitment column, order overrides and historical codes', () => {
    const sub = order('01', null, { subscriptionType: 'DL6MND', paymentMethod: 'CC', invoiceFrequency: 'JD26' });
    const render = (fields) => publications({ subscriptions: [{ ...sub, ...fields }], canEditProfile: false });
    const html = render({});
    assert.match(html, /Doorlopend 6 maand actie lid/);
    assert.match(html, /Standaardbinding abosoort<\/dt><dd>18 maanden/);
    assert.match(html, /Creditcard/);
    assert.match(html, /Jaar 26 edities/);
    assert.doesNotMatch(html, /Automatische stop abosoort/);
    const overridden = render({ commitmentCode: '1ED', terminationCalculation: 'EINDEPROEF' });
    assert.match(overridden, /Binding order<\/dt><dd>1 editie/);
    assert.match(overridden, /Berekening opzegdatum<\/dt><dd>Einde proefperiode/);
    assert.doesNotMatch(overridden, /18 maanden/);
});

test('unmapped codes use a source description or the original value and omit absent rules', () => {
    const sub = order('01', null, { subscriptionType: 'OTHER', subscriptionTypeDescription: 'Ander <type>',
        paymentMethod: 'AC', invoiceFrequency: 'AC', commitmentCode: 'NULL', commitmentDescription: ' NULL ' });
    const html = publications({ subscriptions: [sub], canEditProfile: false });
    assert.match(html, /Abosoort<\/dt><dd>Ander &lt;type&gt;/);
    assert.match(html, /Betaalwijze<\/dt><dd>Factuur/);
    assert.match(html, /Factuurritme<\/dt><dd>AC</);
    assert.doesNotMatch(html, /NULL|Standaardbinding abosoort|Automatische stop abosoort/);
});
