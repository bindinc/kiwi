#!/usr/bin/env node
// Use the public address fixtures and seed an active SC208365-SMOKE offer
// (product ATV, mandant HMC) in the isolated Compose catalog.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH);
const origin = process.env.KIWI_SMOKE_ORIGIN;
const evidence = process.env.KIWI_MARKETING_EVIDENCE_DIR || 'var/marketing-preferences';
const runId = Date.now().toString(36);
assert.ok(origin, 'Set KIWI_SMOKE_ORIGIN to the isolated Compose gateway');
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });

async function preferences(page, prefix = 'sub') {
    return page.evaluate(prefix => ['Email', 'Phone', 'Post'].map(channel =>
        document.querySelector(`input[name="${prefix}Optin${channel}"]:checked`)?.value ?? null), prefix);
}

async function fillPerson(page, prefix, initials) {
    const identity = `${initials}${runId}${page.url().includes('preview') ? 'Preview' : 'Active'}`;
    for (const [suffix, value] of Object.entries({ Initials: initials, LastName: `Fixture${identity}`,
        PostalCode: '1231AA', HouseNumber: '1', Address: 'Rembrandtlaan', City: 'LOOSDRECHT',
        Email: `${identity.toLowerCase()}@example.invalid` })) {
        await page.locator(`#${prefix}${suffix}`).fill(value);
    }
}

async function saveAndRead(page) {
    await page.locator('#subStartDate').evaluate(input => {
        input.value = new Date().toISOString().slice(0, 10);
    });
    const [response] = await Promise.all([
        page.waitForResponse(response =>
            response.url().includes('/workflows/subscription') && response.request().method() === 'POST'),
        page.locator('#subscriptionForm button[type="submit"]').click()
    ]);
    assert.equal(response.status(), 202, response.headers()['content-type']?.includes('application/json') ? await response.text() : response.statusText());
    const body = await response.json();
    const details = await page.evaluate(id => window.kiwiApi.get(`/api/v1/outbox-sessions/${id}`,
        { skipCustomerContext: true }), body.outbox.id);
    return { sessionId: body.outbox.id, sent: response.request().postDataJSON(),
        saved: details.changes.find(change => change.operation === 'subscription.create').arguments[0] };
}

async function openSavedChange(page, sessionId, buttonName) {
    if (!await page.locator('#subscriptionQueuePanel').isVisible()) {
        await page.locator('[data-action="toggle-subscription-queue-info"]').click();
    }
    const row = page.locator(`.session-outbox-item[data-session-id="${sessionId}"]`);
    await row.locator('[data-outbox-control="customer"]').click();
    await page.waitForFunction(() => document.getElementById('sessionOutboxStatus').textContent.includes('heropend'));
    const changes = page.locator('#customerSessionChanges');
    if (!await changes.evaluate(element => element.open)) await changes.locator('summary').click();

    const edit = changes.getByRole('button', { name: buttonName });
    await edit.locator('..').hover();
    await edit.click();
}

async function verifyDelayedSubscriptionReopen(page, sessionId, prefix) {
    const combinationUrl = '**/SC208365-SMOKE/salescodecombinations*';
    let releaseResponse;
    const pendingResponse = new Promise(resolve => { releaseResponse = resolve; });
    await page.route(combinationUrl, async route => {
        await pendingResponse;
        await route.fulfill({ json: { items: [{ key: 'OL', codes: ['OL'], label: 'Online' }] } });
    }, { times: 1 });

    try {
        await Promise.all([
            page.waitForRequest(combinationUrl),
            openSavedChange(page, sessionId, 'Nieuw abonnement bewerken')
        ]);
        assert.deepEqual(await preferences(page), ['yes', 'no', ''], 'saved choices appear while loading');
        const unknownEmail = page.locator('[name="subOptinEmail"][value=""]');
        assert.equal(await unknownEmail.isEnabled(), true, 'the saved new recipient is editable');
        await page.waitForFunction(() => document.getElementById('toast').getBoundingClientRect().top >= window.innerHeight);
        await page.locator('.subscription-consent-block').screenshot({ path: `${evidence}/${prefix}-outbox-loading.png` });
        await unknownEmail.check();
    } finally {
        releaseResponse();
    }
    await page.waitForFunction(() => window.kiwiWerfsleutelSlice.getSelection().selectedChannel === 'OL');
    assert.deepEqual(await preferences(page), ['', 'no', ''], 'finishing the restore preserves the edit');
}

async function verifyCustomerEdit(page, prefix) {
    const customer = await page.evaluate(() => window.kiwiApi.get('/api/v1/persons/1'));
    await page.locator('#searchPostalCode').fill(customer.postalCode);
    await page.locator('#searchHouseNumber').fill(String(customer.houseNumber));
    await page.locator('[data-action="search-customer"]:not(input)').click();
    await page.locator('button[data-action="select-customer"]').first().click();
    await page.locator('#editCustomerBtn').click();
    const storedChoices = [customer.optinEmail, customer.optinPhone, customer.optinPost];
    assert.deepEqual(await preferences(page, 'edit'), storedChoices.map(value => value ?? ''));
    await page.locator('#editPostalCode').fill('1231AA');
    await page.locator('#editHouseNumber').fill('1');
    await page.locator('#editAddressChoices button[value="1"]').press('Enter');

    async function save(expected) {
        const [response] = await Promise.all([
            page.waitForResponse(response =>
                response.url().endsWith('/persons/1') && response.request().method() === 'PATCH'),
            page.locator('#customerEditForm button[type="submit"]').click()
        ]);
        assert.equal(response.status(), 200, response.headers()['content-type']?.includes('application/json') ? await response.text() : response.statusText());
        const body = await response.json();
        assert.deepEqual([body.optinEmail, body.optinPhone, body.optinPost], expected);
        await page.locator('#editCustomerForm').waitFor({ state: 'hidden' });

        const saved = await page.evaluate(id => window.kiwiApi.get(`/api/v1/outbox-sessions/${id}`,
            { skipCustomerContext: true }), body.outbox.id);
        const savedCustomer = saved.customers.find(customer => Number(customer.id) === 1);
        assert.deepEqual([savedCustomer.optinEmail, savedCustomer.optinPhone, savedCustomer.optinPost], expected);

        await openSavedChange(page, saved.id, 'Klantgegevens bewerken');
        await page.locator('#editCustomerForm').waitFor({ state: 'visible' });
        assert.deepEqual(await preferences(page, 'edit'), expected.map(value => value ?? ''));
        return saved;
    }

    await page.locator('#editEmail').fill(`marketing-${runId}-${prefix}@example.invalid`);
    await page.locator('[name="editOptinEmail"][value="yes"]').check();
    await page.locator('[name="editOptinPhone"][value="no"]').check();
    await page.locator('[name="editOptinPost"][value=""]').check();
    await save(['yes', 'no', null]);
    await page.locator('[name="editOptinEmail"][value=""]').check();
    await page.locator('[name="editOptinPhone"][value=""]').check();
    const saved = await save([null, null, null]);
    const consent = page.locator('#customerEditForm .optin-row');
    assert.equal(await consent.count(), 3);
    await consent.last().scrollIntoViewIfNeeded();
    const clip = await consent.evaluateAll(elements => {
        const first = elements[0].getBoundingClientRect();
        const last = elements.at(-1).getBoundingClientRect();
        return { x: first.x, y: first.y, width: first.width, height: last.bottom - first.y };
    });
    await page.screenshot({ path: `${evidence}/${prefix}-customer-edit-unknown.png`, clip });
    await page.evaluate(async id => {
        const path = `/api/v1/outbox-sessions/${id}`;
        const details = await window.kiwiApi.get(path, { skipCustomerContext: true });
        await window.kiwiApi.post(`${path}/cancel`, {}, { skipCustomerContext: true, headers: {
            'Idempotency-Key': crypto.randomUUID(), 'X-Kiwi-Outbox-Revision': String(details.revision)
        } });
    }, saved.id);
}

try {
    for (const prefix of ['kiwi', 'kiwi-preview']) {
        const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1100 } });
        page.setDefaultTimeout(20000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
        try {
            await page.goto(`${origin}/${prefix}/`);
            await page.locator('#username').fill('kiwi-admin');
            await page.locator('#password').fill('kiwi-local-dev-password');
            await page.locator('#kc-login').click();
            await page.waitForFunction(() => window.kiwiSubscriptionRoleRuntime && window.kiwiAddressCompletion && window.kiwiApi,
                null, { timeout: 60000 });
            await page.locator('#agentProfileTrigger').click();
            await page.locator('[data-locale-option="nl"]').click();
            await page.evaluate(() => {
                // Use a synthetic offer, retaining the actual form, role runtime and backend save path.
                window.kiwiWerfsleutelSlice.getSelections = () => [{
                    selectedKey: { divisionId: 'HMC', mandant: 'HMC', salesCode: 'SC208365-SMOKE', title: 'Marketing fixture',
                        productCode: 'ATV', subscriptionKind: 'membership', variantCodes: [] },
                    selectedChannel: 'OL', selectedChannelMeta: { label: 'Online' }
                }];
                window.showNewSubscription();
            });
            assert.deepEqual(await preferences(page), ['', '', '']);
            await page.locator('[name="subOptinPost"][value="no"]').scrollIntoViewIfNeeded();
            const clip = await page.locator('#subscriptionForm .optin-row, #subscriptionForm h3[data-i18n*="marketing_voorkeuren"]')
                .evaluateAll(elements => {
                    const boxes = elements.map(element => element.getBoundingClientRect());
                    const x = Math.min(...boxes.map(box => box.x));
                    const y = Math.min(...boxes.map(box => box.y));
                    return { x, y, width: Math.max(...boxes.map(box => box.right)) - x,
                        height: Math.max(...boxes.map(box => box.bottom)) - y };
                });
            await page.screenshot({ path: `${evidence}/${prefix}-unknown.png`, clip });
            await page.locator('[name="subOptinEmail"][value="yes"]').check();
            await page.locator('[name="subOptinPhone"][value="no"]').check();
            await page.evaluate(() => {
                document.getElementById('newSubscriptionForm').style.display = 'none';
                window.showNewSubscription();
            });
            assert.deepEqual(await preferences(page), ['yes', 'no', ''], 'reopen preserves the current draft');
            await page.evaluate(() => document.getElementById('subscriptionForm').reset());
            assert.deepEqual(await preferences(page), ['', '', ''], 'native reset selects Unknown');
            await page.evaluate(() => {
                window.kiwiSubscriptionRoleRuntime.setSubscriptionRoleMode('recipient', 'create');
            });

            await fillPerson(page, 'subRecipient', 'A');
            await page.locator('[name="subOptinEmail"][value="yes"]').check();
            await page.locator('[name="subOptinPhone"][value="no"]').check();
            await page.locator('[name="subOptinEmail"][value=""]').press('Space');
            await page.locator('[name="subOptinPhone"][value=""]').check();
            assert.deepEqual(await preferences(page), ['', '', '']);
            await page.locator('label[for="subPaymentInstruction"]').click();
            let result = await saveAndRead(page);
            for (const role of ['recipient', 'requester']) {
                assert.equal(result.saved[role].person.optinEmail, null);
                assert.equal(result.saved[role].person.optinPhone, null);
                assert.equal(result.saved[role].person.optinPost, null);
            }
            assert.equal(result.sent.recipient.person.optinEmail, null);

            await page.evaluate(async () => {
                await window.kiwiCustomerWorkSession.endCustomerWorkSession();
                window.showNewSubscription();
            });
            assert.deepEqual(await preferences(page), ['', '', '']);
            await fillPerson(page, 'subRecipient', 'B');
            await page.locator('[name="subOptinEmail"][value="yes"]').check();
            await page.locator('[name="subOptinPhone"][value="no"]').check();
            await page.locator('#requesterSameAsRecipient').uncheck();
            await page.evaluate(() => window.kiwiSubscriptionRoleRuntime.setSubscriptionRoleMode('requester', 'create'));
            await fillPerson(page, 'subRequester', 'P');
            assert.deepEqual(await preferences(page), ['yes', 'no', ''], 'payer edits do not affect recipient choices');
            await page.locator('label[for="subPaymentInstruction"]').click();
            result = await saveAndRead(page);
            assert.equal(result.saved.recipient.person.optinEmail, 'yes');
            assert.equal(result.saved.recipient.person.optinPhone, 'no');
            assert.equal(result.saved.recipient.person.optinPost, null);
            assert.equal(result.saved.requester.person.optinEmail, null);
            assert.equal(result.saved.requester.person.optinPhone, null);
            assert.equal(result.saved.requester.person.optinPost, null);
            await verifyDelayedSubscriptionReopen(page, result.sessionId, prefix);

            await page.evaluate(async () => {
                await window.kiwiCustomerWorkSession.endCustomerWorkSession();
                window.showNewSubscription();
                const person = { id: 1, firstName: 'E.', lastName: 'Fixture', address: 'Rembrandtlaan 1',
                    postalCode: '1231AA', houseNumber: '1', city: 'LOOSDRECHT', email: 'existing@example.invalid',
                    sourceSystem: 'kiwi', mandant: 'HMC', optinEmail: 'no', optinPhone: 'yes', optinPost: null };
                window.kiwiSubscriptionRoleRuntime.setSubscriptionRoleMode('recipient', 'existing');
                subscriptionRoleState.recipient.searchResults = [person];
                window.kiwiSubscriptionRoleRuntime.selectSubscriptionRolePerson('recipient', 1);
            });
            assert.deepEqual(await preferences(page), ['no', 'yes', '']);
            assert.equal(await page.locator('[name="subOptinEmail"][value="yes"]').isDisabled(), true);
            await page.evaluate(() => window.kiwiSubscriptionRoleRuntime.setSubscriptionRoleMode('recipient', 'create'));
            assert.deepEqual(await preferences(page), ['', '', ''], 'new recipient does not inherit existing preferences');
            assert.equal(await page.locator('[name="subOptinEmail"][value="yes"]').isEnabled(), true);
            await page.setViewportSize({ width: 390, height: 844 });
            const consent = page.locator('.subscription-consent-block');
            assert.equal(await consent.evaluate(element => element.scrollWidth > element.clientWidth), false);
            await consent.screenshot({ path: `${evidence}/${prefix}-unknown-narrow.png` });

            await page.evaluate(() => window.kiwiCustomerWorkSession.endCustomerWorkSession());
            await page.setViewportSize({ width: 1440, height: 1100 });
            await verifyCustomerEdit(page, prefix);
            assert.deepEqual(errors, []);
            console.log(`${prefix}: unknown defaults, explicit yes/no, reset, reopen, recipient/payer isolation and persisted signup/customer edits passed`);
        } catch (error) {
            await page.screenshot({ path: `${evidence}/${prefix}-failure.png` });
            console.error(await page.locator('#toast').textContent().catch(() => ''));
            console.error('Browser errors:', errors);
            console.error('Runtime readiness:', await page.evaluate(() => ({
                roles: !!window.kiwiSubscriptionRoleRuntime, address: !!window.kiwiAddressCompletion, api: !!window.kiwiApi
            })));
            throw error;
        } finally {
            await page.close();
        }
    }
} finally {
    await browser.close();
}
