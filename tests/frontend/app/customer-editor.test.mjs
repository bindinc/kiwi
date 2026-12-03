import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openCustomerEditor, mutationPath } from '../../../assets/js/app/customer-editor.js';
import { createEditorDocument } from '../support/editor-dom.mjs';
import i18n from '../../../assets/js/i18n/index.js';
i18n.setLocale('nl');

const sectionRegion = (dialog, section) => dialog.querySelectorAll('section').find(node => node.getAttribute('data-customer-section') === section);
const recordActions = (region) => region.querySelectorAll('button').filter(node => node.getAttribute('data-customer-record-index') !== null);
const recordSummary = (region) => region.querySelectorAll('p').find(node => node.className === 'customer-editor-record-summary');
const settle = async () => { for (let index = 0; index < 16; index++) await Promise.resolve(); };


test('readonly profiles show the structured gender in a disabled dropdown', async () => {
    const previousDocument = globalThis.document;
    try {
        for (const [sourceCode, expectedCode, expectedLabel] of [
            ['M', 'M', 'M – Man'], ['V', 'V', 'V – Vrouw'], ['O', 'O', 'O – Anders/onbekend'],
            ['', 'O', 'O – Anders/onbekend'],
        ]) {
            globalThis.document = createEditorDocument();
            const model = { capabilities: { roleCanWrite: false, operations: {} }, version: 'read-version',
                sections: { person: [{ id: 'synthetic-person', fields: { firstName: 'Synthetic', salutation: 'Beste heer', gender: sourceCode } }] } };
            const original = structuredClone(model);
            let writes = 0;
            await openCustomerEditor({ id: 'synthetic-person', credentialKey: 'fixture' }, {
                api: { async get() { return model; }, async request() { writes++; } }, refresh() {}
            });
            const dialog = document.body.children[0];
            const region = sectionRegion(dialog, 'person');
            const select = region.querySelector('select');
            assert.equal(select.name, 'gender');
            assert.equal(select.value, expectedCode);
            assert.equal(select.disabled, true);
            assert.equal(select.getAttribute('data-feedback-sensitive'), 'opaque-text');
            assert.equal(recordSummary(region).textContent, `Synthetic · ${expectedLabel}`);
            assert.equal(region.querySelectorAll('input').some(control => control.name === 'salutation'), false);
            region.querySelector('form').emit('submit');
            assert.equal(writes, 0);
            assert.deepEqual(model, original);
        }
    } finally { globalThis.document = previousDocument; }
});

test('the gender dropdown preserves drafts, skips unchanged values, and submits only the selected code', async () => {
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    const model = { capabilities: { roleCanWrite: true, operations: { 'person.update': { enabled: true } } },
        version: 'original-version', sections: { person: [{ id: 'synthetic-person', fields: {
            firstName: 'Synthetic', salutation: 'Beste heer', gender: '',
        } }] } };
    const original = structuredClone(model);
    const writes = [];
    const customer = { id: 'synthetic-person', credentialKey: 'fixture' };
    const options = { api: { async get() { return model; }, async request(...args) { writes.push(args); } }, refresh() {} };
    try {
        await openCustomerEditor(customer, options);
        const dialog = document.body.children[0];
        const personForm = () => sectionRegion(dialog, 'person').querySelector('form');
        const gender = () => personForm().querySelector('select');
        const label = personForm().querySelectorAll('label').find(row => row.children.includes(gender()));
        assert.equal(label.querySelector('span').textContent, 'Geslacht');
        assert.equal(label.getAttribute('for'), gender().id);
        assert.equal(gender().value, 'O');
        assert.equal(gender().disabled, false);
        assert.deepEqual(gender().querySelectorAll('option').map(option => [option.value, option.textContent]), [
            ['M', 'M – Man'], ['V', 'V – Vrouw'], ['O', 'O – Anders/onbekend'],
        ]);
        personForm().emit('submit');
        await settle();
        assert.equal(writes.length, 0, 'an unchanged unknown value must not be written');
        gender().value = 'V';
        gender().emit('change');
        personForm().querySelectorAll('button')[1].emit('click');
        assert.equal(gender().value, 'O');
        gender().value = 'M';
        gender().emit('change');
        dialog.querySelectorAll('button').find(button => button.getAttribute('aria-label') === 'Sluiten').emit('click');
        await openCustomerEditor(customer, options);
        assert.equal(gender().value, 'M');
        personForm().querySelectorAll('button')[1].emit('click');
        const firstName = personForm().querySelectorAll('input').find(input => input.name === 'firstName');
        firstName.value = 'Changed synthetic';
        firstName.emit('input');
        personForm().emit('submit');
        await settle();
        assert.deepEqual(writes[0][2], { credentialKey: 'fixture', expectedVersion: 'original-version', changes: { firstName: 'Changed synthetic' } });
        gender().value = 'V';
        gender().emit('change');
        personForm().emit('submit');
        assert.equal(gender().disabled, true, 'the dropdown is locked while saving');
        await settle();
        assert.equal(gender().disabled, false);
        assert.equal(writes[1][0], 'PATCH');
        assert.deepEqual(writes[1][2], { credentialKey: 'fixture', expectedVersion: 'original-version', changes: { gender: 'V' } });
        assert.ok(writes[1][3].headers['Idempotency-Key']);
        assert.match(dialog.textContent, /Het gekozen geslacht kon na het opslaan niet in Abel worden bevestigd/);
        assert.deepEqual(model, original);
    } finally { globalThis.document = previousDocument; }
});

test('source viewer uses explicit contact selection, masks banks and cannot submit disabled operations', async () => {
    const oldDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    let writes = 0;
    try {
        await openCustomerEditor({ id: '123', credentialKey: 'test', lastName: 'Test' }, {
            api: { async get() { return {
                capabilities: { roleCanWrite: true, operations: {} }, version: null,
                sections: { person: [{ id: '123', fields: { firstName: 'Alex', initials: 'A.B.' } }],
                    email: [{ id: 'e1', fields: { emailAddress: 'first@example.org' } }, { id: 'e2', fields: { emailAddress: 'second@example.org' } }],
                    bank: [{ id: null, fields: { bic: 'ABNANL2A' }, maskedIban: 'NL •••• 4300', deletionAllowed: false }] }
            }; }, async request() { writes++; } }, refresh() { throw new Error('No writes expected'); }
        });
        const dialog = document.body.children[0];
        const forms = dialog.querySelectorAll('form');
        assert.equal(forms[0].querySelectorAll('input')[0].value, 'Alex');
        assert.equal(forms[0].querySelectorAll('input')[1].value, 'A.B.');
        assert.deepEqual(dialog.querySelectorAll('select').map(input => [input.name, input.disabled]), [['gender', true]]);
        assert.equal(forms[2].children.length, 0);
        assert.ok(sectionRegion(dialog, 'email').textContent.includes('first@example.org'));
        assert.ok(sectionRegion(dialog, 'email').textContent.includes('second@example.org'));
        recordActions(sectionRegion(dialog, 'bank'))[0].emit('click');
        assert.ok(forms[5].children.some((child) => child.textContent.includes('NL •••• 4300')));
        assert.ok(forms[5].querySelectorAll('button').every((button) => button.disabled));
        forms[5].emit('submit');
        assert.equal(writes, 0);
    } finally { globalThis.document = oldDocument; }
});

test('source resource paths preserve opaque identifiers', () => {
    assert.equal(mutationPath('A/B', 'email', 'e?1'), '/api/v1/persons/A%2FB/emails/e%3F1');
    assert.equal(mutationPath('123', 'bank'), '/api/v1/persons/123/bank-accounts');
});

test('dismissed source edits retain input and version until a workspace reset', async () => {
    const { resetLightboxDrafts } = await import('../../../assets/js/app/lightbox-drafts.js');
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    let reads = 0;
    const customer = { id: '123', credentialKey: 'test', lastName: 'Test' };
    const options = {
        api: { async get() {
            reads++;
            return {
                capabilities: { roleCanWrite: true, operations: { 'person.update': { enabled: true } } },
                version: 'original-version',
                sections: { person: [{ id: '123', fields: { firstName: 'Alex' } }] }
            };
        } },
        refresh() {}
    };
    try {
        await openCustomerEditor(customer, options);
        const dialog = document.body.children[0];
        const input = dialog.querySelectorAll('input')[0];
        input.value = 'Unsubmitted draft';
        input.emit('input');
        dialog.querySelectorAll('button').find(button => button.getAttribute('aria-label') === 'Sluiten').emit('click');
        assert.equal(dialog.open, false);
        await openCustomerEditor(customer, options);
        assert.equal(dialog.open, true);
        assert.equal(input.value, 'Unsubmitted draft');
        assert.equal(reads, 1, 'Reopening must not replace the model or its concurrency version');
        resetLightboxDrafts(document);
        await openCustomerEditor(customer, options);
        assert.equal(reads, 2);
        assert.equal(document.body.children.at(-1).querySelectorAll('input')[0].value, 'Alex');
    } finally { globalThis.document = previousDocument; }
});


test('retained customer editors keep record actions and named details bound to their own document IDs', async () => {
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    const options = {
        api: { async get() { return { capabilities: { operations: {} }, version: null, sections: {
            email: [{ id: null, fields: { emailAddress: 'synthetic@example.org' } }]
        } }; } }, refresh() {}
    };
    try {
        await openCustomerEditor({ id: 'first', credentialKey: 'test' }, options);
        document.body.children[0].close();
        await openCustomerEditor({ id: 'second', credentialKey: 'test' }, options);
        const ids = [];
        for (const dialog of document.body.children) {
            for (const button of recordActions(dialog)) {
                const detail = dialog.querySelector(`#${button.getAttribute('aria-controls')}`);
                assert.ok(detail, 'every record action controls a detail slot in its own retained dialog');
                ids.push(detail.id);
                button.emit('click');
                assert.equal(button.getAttribute('aria-expanded'), 'true');
                const form = detail.querySelector('form');
                assert.ok(detail.querySelector(`#${form.getAttribute('aria-labelledby')}`));
            }
        }
        assert.equal(new Set(ids).size, ids.length);
    } finally { globalThis.document = previousDocument; }
});

test('retained editors isolate heading, feedback and address IDs across credentials without losing drafts', async () => {
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    let reads = 0;
    const customer = { personId: 'private/person', credentialKey: 'private-source-one', lastName: 'Sentinel Name' };
    const options = {
        api: { async get() {
            reads++;
            return {
                version: 'retained-version',
                capabilities: { roleCanWrite: true, operations: { 'address.update': { enabled: true } } },
                sections: { address: [{ id: 'opaque-address', fields: { postCode: '1234AB', housenumber: '7', street: 'First street', city: 'City', isoCountryCode: 'NL' } }] }
            };
        } }, refresh() {}
    };
    function selectAddress(dialog) { recordActions(sectionRegion(dialog, 'address'))[0].emit('click'); }
    function ids(dialog) {
        return ['h2', 'p', 'input'].flatMap(tag => dialog.querySelectorAll(tag).map(node => node.id).filter(Boolean));
    }
    try {
        await openCustomerEditor(customer, options);
        const first = document.body.children[0];
        selectAddress(first);
        const firstIds = ids(first);
        const address = first.querySelector('[data-address-prefix]');
        const firstPrefix = address.getAttribute('data-address-prefix');
        assert.match(firstPrefix, /^[A-Za-z][A-Za-z0-9]*$/);
        const postalCode = first.querySelector(`#${firstPrefix}PostalCode`);
        assert.equal(postalCode.value, '1234AB', 'the editor queries its own rendered address prefix');
        postalCode.value = '9876ZY';
        first.close();
        await openCustomerEditor({ ...customer, credentialKey: 'private-source-two' }, options);
        const second = document.body.children[1];
        selectAddress(second);
        const secondIds = ids(second);
        assert.equal(new Set([...firstIds, ...secondIds]).size, firstIds.length + secondIds.length);
        for (const dialog of [first, second]) {
            assert.equal(dialog.querySelector(`#${dialog.getAttribute('aria-labelledby')}`).tag, 'h2');
            for (const label of dialog.querySelectorAll('label')) {
                const target = label.getAttribute('for');
                if (target) assert.equal(dialog.querySelector(`#${target}`).tag, 'input', 'address labels resolve inside their own dialog');
            }
            for (const input of dialog.querySelectorAll('input')) {
                const feedbackId = input.getAttribute('aria-describedby');
                assert.ok(dialog.querySelector(`#${feedbackId}`), 'feedback resolves in the same dialog');
            }
            assert.ok(ids(dialog).every(id => !id.includes('private')));
        }
        second.close();
        await openCustomerEditor(customer, options);
        assert.equal(first.open, true);
        assert.deepEqual(ids(first), firstIds);
        assert.equal(postalCode.value, '9876ZY');
        assert.equal(reads, 2, 'reopening a retained editor must not issue another read');
        assert.equal(first.querySelector('[data-address-prefix]').getAttribute('data-address-prefix'), firstPrefix);
        selectAddress(first);
        assert.equal(first.querySelector('[data-address-prefix]').getAttribute('data-address-prefix'), firstPrefix, 'section changes retain address session ownership');
        const { resetLightboxDrafts } = await import('../../../assets/js/app/lightbox-drafts.js');
        resetLightboxDrafts(document);
        await openCustomerEditor(customer, options);
        const fresh = document.body.children[0];
        selectAddress(fresh);
        assert.notEqual(fresh.querySelector('[data-address-prefix]').getAttribute('data-address-prefix'), firstPrefix);
        assert.equal(reads, 3, 'reset starts a fresh model with a new address ownership key');
    } finally { globalThis.document = previousDocument; }
});

test('editor marks every record summary sensitive while retaining public source, actions and validity copy', async () => {
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    try {
        await openCustomerEditor({ id: 'private-reference', credentialKey: 'test', lastName: 'Sentinel Name', mandant: 'Public source' }, {
            api: { async get() { return { capabilities: { operations: {} }, version: null, sections: {
                phone: [{ id: 'phone', fields: { areaCode: '020', number: '1234567' } }],
                person: [{ id: 'person', fields: { firstName: 'Sentinel Name' } }],
                address: [{ id: 'a1', fields: { street: 'Example' } }],
                bank: [{ id: 'b1', maskedIban: 'NL •••• 1234', fields: {} }]
            } }; } }, refresh() {}
        });
        const dialog = document.body.children[0];
        assert.equal(dialog.querySelectorAll('h2')[0].getAttribute('data-feedback-public'), '');
        const spans = dialog.querySelectorAll('span');
        assert.equal(spans.find(node => node.textContent === 'Sentinel Name').getAttribute('data-feedback-sensitive'), 'name');
        assert.equal(spans.find(node => node.textContent === 'private-reference').getAttribute('data-feedback-sensitive'), 'id');
        assert.equal(spans.find(node => node.textContent === 'Public source').getAttribute('data-feedback-public'), '');
        assert.equal(recordSummary(sectionRegion(dialog, 'phone')).getAttribute('data-feedback-sensitive'), 'phone');
        const validity = dialog.querySelectorAll('p').filter(node => node.className === 'customer-editor-record-validity');
        assert.equal(validity.length, 2);
        assert.ok(validity.every(node => node.textContent === 'Geldigheid niet beschikbaar' && node.getAttribute('data-feedback-public') === ''));
        assert.ok(recordActions(dialog).every(node => node.getAttribute('data-feedback-public') === ''));
        assert.ok(dialog.querySelectorAll('p').filter(node => node.getAttribute('role') === 'status').every(node => node.getAttribute('data-feedback-public') === ''), 'fixed status copy remains public during pseudonymization');
    } finally { globalThis.document = previousDocument; }
});


test('every collection record is visible before selection and each direct action reveals its own source fields', async () => {
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    const sections = {
        address: Array.from({ length: 12 }, (_, index) => ({ id: index ? null : 'address-a', fields: { street: `Synthetic street ${index + 1}`, city: 'Fixture city', isoCountryCode: 'NL' } })),
        email: [{ id: 'email-a', fields: { emailAddress: 'one@example.org' } }, { id: null, fields: { emailAddress: 'two@example.org' } }],
        phone: [{ id: 'phone-a', fields: { number: '111' } }, { id: null, fields: { number: '222' } }],
        mobile: [{ id: 'mobile-a', fields: { number: '333' } }, { id: null, fields: { number: '444' } }],
        bank: [{ id: 'bank-a', maskedIban: 'NL •••• 1111', fields: { bic: 'FIRST' } }, { id: null, maskedIban: 'NL •••• 2222', fields: { bic: 'SECOND' } }]
    };
    const original = structuredClone(sections);
    let writes = 0;
    try {
        await openCustomerEditor({ id: 'fixture', credentialKey: 'fixture' }, {
            api: { async get() { return { capabilities: { operations: {} }, version: null, sections }; }, async request() { writes++; } }, refresh() {}
        });
        const dialog = document.body.children[0];
        for (const [section, items] of Object.entries(sections)) {
            const region = sectionRegion(dialog, section);
            const rows = region.querySelectorAll('li');
            assert.equal(rows.length, items.length);
            assert.equal(region.querySelector('form').children.length, 0);
            for (const [index, item] of items.entries()) {
                const expectedSummary = item.maskedIban || Object.values(item.fields).filter(Boolean).join(' · ');
                assert.ok(rows[index].textContent.includes(expectedSummary));
                assert.equal(rows[index].textContent.includes('Geldigheid niet beschikbaar'), ['address', 'bank'].includes(section));
                assert.equal(recordActions(region)[index].textContent, 'Bekijken');
                recordActions(region)[index].emit('click');
                const form = region.querySelector('form');
                for (const input of form.querySelectorAll('input')) assert.equal(input.readOnly, true);
                if (section === 'email') assert.equal(form.querySelector('input').value, item.fields.emailAddress);
                if (section === 'bank') assert.ok(form.textContent.includes(item.maskedIban));
                form.emit('submit');
                assert.equal(rows.length, region.querySelectorAll('li').length, 'selection never hides sibling records');
                const detail = region.children.find(node => node.className === 'customer-editor-record-detail');
                assert.equal(detail.querySelector('h4').textContent, `${i18n.t(`customerEditorRecords.${section}`)} ${index + 1}`);
                assert.ok(detail.textContent.includes(expectedSummary), 'selected detail retains exact visible source context');
            }
        }
        assert.equal(writes, 0);
        assert.deepEqual(sections, original);
    } finally { globalThis.document = previousDocument; }
});

test('dirty direct-record switches can be cancelled, same-record actions preserve drafts, and reset restores source', async () => {
    const previousDocument = globalThis.document;
    const previousWindow = globalThis.window;
    globalThis.document = createEditorDocument();
    let confirmResult = false;
    let confirmations = 0;
    globalThis.window = { confirm() { confirmations++; return confirmResult; } };
    try {
        await openCustomerEditor({ id: 'fixture', credentialKey: 'fixture' }, {
            api: { async get() { return { capabilities: { operations: { 'email.update': { enabled: true } } }, version: 'source-version', sections: {
                email: [{ id: 'first', fields: { emailAddress: 'first@example.org' } }, { id: 'second', fields: { emailAddress: 'second@example.org' } }]
            } }; } }, refresh() {}
        });
        const region = sectionRegion(document.body.children[0], 'email');
        const buttons = recordActions(region);
        buttons[0].emit('click');
        const originalInput = region.querySelector('input');
        originalInput.value = 'draft@example.org'; originalInput.emit('input');
        buttons[0].emit('click');
        assert.equal(region.querySelector('input'), originalInput);
        assert.equal(confirmations, 0);
        buttons[1].emit('click');
        assert.equal(confirmations, 1);
        assert.equal(region.querySelector('input').value, 'draft@example.org');
        assert.equal(buttons[0].getAttribute('aria-expanded'), 'true');
        assert.equal(buttons[1].getAttribute('aria-expanded'), 'false');
        region.querySelector('form').querySelectorAll('button')[1].emit('click');
        assert.equal(originalInput.value, 'first@example.org');
        originalInput.value = 'second draft'; originalInput.emit('input');
        confirmResult = true;
        buttons[1].emit('click');
        assert.equal(region.querySelector('input').value, 'second@example.org');
        assert.equal(buttons[1].getAttribute('aria-expanded'), 'true');
    } finally { globalThis.document = previousDocument; globalThis.window = previousWindow; }
});

test('the explicitly selected resource owns versioned mutations and all record actions lock during pending readback', async () => {
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    let finishWrite;
    const pending = new Promise(resolve => { finishWrite = resolve; });
    const writes = [];
    let reads = 0;
    let refreshes = 0;
    const model = { version: 'source-version', capabilities: { operations: { 'email.update': { enabled: true }, 'bank.create': { enabled: true } } }, sections: {
        email: [{ id: 'first', fields: { emailAddress: 'first@example.org' } }, { id: 'resource/?second', fields: { emailAddress: 'second@example.org' } }],
        bank: [{ id: null, maskedIban: 'NL •••• 0000', fields: {} }]
    } };
    try {
        await openCustomerEditor({ id: 'person/private', credentialKey: 'own-credential' }, {
            api: { async get() { reads++; return model; }, async request(...args) { writes.push(args); await pending; } }, refresh() { refreshes++; }
        });
        const dialog = document.body.children[0];
        const region = sectionRegion(dialog, 'email');
        const actions = recordActions(region);
        actions[1].emit('click');
        region.querySelector('input').value = 'changed@example.org';
        region.querySelector('input').emit('input');
        const form = region.querySelector('form');
        form.emit('submit');
        assert.ok(recordActions(dialog).every(button => button.disabled), 'including the new-bank and sibling-section buttons');
        actions[0].emit('click'); form.emit('submit');
        assert.equal(writes.length, 1, 'synthetic repeat actions cannot switch or duplicate a pending mutation');
        assert.equal(region.querySelector('input').value, 'changed@example.org');
        assert.equal(writes[0][0], 'PATCH');
        assert.equal(writes[0][1], '/api/v1/persons/person%2Fprivate/emails/resource%2F%3Fsecond');
        assert.deepEqual(writes[0][2], { credentialKey: 'own-credential', expectedVersion: 'source-version', changes: { emailAddress: 'changed@example.org' } });
        assert.ok(writes[0][3].headers['Idempotency-Key']);
        finishWrite(); await settle();
        assert.equal(reads, 2, 'successful mutations require source readback');
        assert.equal(refreshes, 1);
        assert.ok(recordActions(dialog).every(button => !button.disabled));
    } finally { finishWrite(); globalThis.document = previousDocument; }
});

test('identity, capability, source version and foreign-address restrictions cannot be bypassed by direct actions', async () => {
    const previousDocument = globalThis.document;
    let writes = 0;
    try {
        for (const gate of ['identity', 'capability', 'version', 'foreignAddress']) {
            globalThis.document = createEditorDocument();
            const address = gate === 'foreignAddress';
            const section = address ? 'address' : 'email';
            await openCustomerEditor({ id: 'fixture', credentialKey: 'fixture' }, {
                api: { async get() { return { version: gate === 'version' ? null : 'version', capabilities: { operations: gate === 'capability' ? {} : { [`${section}.update`]: { enabled: true } } }, sections: {
                    [section]: [{ id: gate === 'identity' ? null : 'original-id', fields: address ? { isoCountryCode: 'BE', street: 'Fixture street' } : { emailAddress: 'fixture@example.org' } }]
                } }; }, async request() { writes++; } }, refresh() {}
            });
            const region = sectionRegion(document.body.children[0], section);
            assert.equal(recordActions(region)[0].textContent, 'Bekijken');
            recordActions(region)[0].emit('click');
            const form = region.querySelector('form');
            assert.ok(form.querySelectorAll('input').every(input => input.readOnly));
            form.querySelectorAll('input')[0].value = 'synthetic bypass';
            form.emit('submit');
            assert.ok(form.querySelectorAll('button').every(button => button.disabled));
        }
        assert.equal(writes, 0);
    } finally { globalThis.document = previousDocument; }
});

test('new record copy uses existing NL and EN keys and annotations without changing raw source values', async () => {
    const previousDocument = globalThis.document;
    try {
        for (const locale of ['nl', 'en']) {
            i18n.setLocale(locale);
            globalThis.document = createEditorDocument();
            await openCustomerEditor({ id: 'fixture', credentialKey: 'fixture' }, {
                api: { async get() { return { version: null, capabilities: { operations: {} }, sections: {
                    email: [{ id: null, fields: { emailAddress: 'raw@example.org' } }]
                } }; } }, refresh() {}
            });
            const dialog = document.body.children[0];
            const region = sectionRegion(dialog, 'email');
            const button = recordActions(region)[0];
            assert.equal(button.textContent, locale === 'en' ? 'View' : 'Bekijken');
            assert.equal(button.getAttribute('data-i18n'), 'customerEditorRecords.view');
            assert.ok(!region.textContent.includes(locale === 'en' ? 'Validity unavailable' : 'Geldigheid niet beschikbaar'));
            assert.ok(sectionRegion(dialog, 'address').textContent.includes(locale === 'en' ? 'No data available' : 'Geen gegevens beschikbaar'));
            button.emit('click');
            assert.equal(region.querySelector('input').value, 'raw@example.org');
            for (const id of button.getAttribute('aria-labelledby').split(' ')) assert.ok(dialog.querySelector(`#${id}`));
        }
    } finally { i18n.setLocale('nl'); globalThis.document = previousDocument; }
});


test('uncertain mutation errors retain entered values and cannot be retried or redirected to another source record', async () => {
    const previousDocument = globalThis.document;
    const previousWindow = globalThis.window;
    globalThis.document = createEditorDocument();
    globalThis.window = { confirm() { return true; } };
    let writes = 0;
    let reads = 0;
    try {
        await openCustomerEditor({ id: 'fixture', credentialKey: 'fixture' }, {
            api: { async get() { reads++; return { version: 'original-version', capabilities: { operations: { 'email.update': { enabled: true } } }, sections: {
                email: [{ id: 'first', fields: { emailAddress: 'first@example.org' } }, { id: 'second', fields: { emailAddress: 'second@example.org' } }]
            } }; }, async request() { writes++; throw { payload: { error: { code: 'mutation_outcome_unknown' } } }; } }, refresh() { throw new Error('unconfirmed mutations must not refresh'); }
        });
        const region = sectionRegion(document.body.children[0], 'email');
        recordActions(region)[0].emit('click');
        region.querySelector('input').value = 'uncertain@example.org'; region.querySelector('input').emit('input');
        region.querySelector('form').emit('submit'); await settle();
        assert.equal(region.querySelector('input').value, 'uncertain@example.org');
        assert.ok(region.textContent.includes('De uitkomst is onzeker'));
        assert.ok(recordActions(region).every(button => button.textContent === 'Bekijken'), 'reload gating is reflected in each direct action');
        region.querySelector('form').emit('submit'); await settle();
        assert.equal(writes, 1);
        recordActions(region)[1].emit('click');
        assert.equal(region.querySelector('input').readOnly, true, 'requiresReload also guards newly selected records');
        region.querySelector('input').value = 'bypass@example.org'; region.querySelector('form').emit('submit'); await settle();
        assert.equal(writes, 1);
        assert.equal(reads, 1, 'an uncertain outcome never triggers automatic readback or retry');
    } finally { globalThis.document = previousDocument; globalThis.window = previousWindow; }
});

test('a null-identity masked bank record cannot delete through a synthetic disabled-button event', async () => {
    const previousDocument = globalThis.document;
    const previousWindow = globalThis.window;
    globalThis.document = createEditorDocument();
    globalThis.window = { confirm() { return true; } };
    let writes = 0;
    try {
        await openCustomerEditor({ id: 'fixture', credentialKey: 'fixture' }, {
            api: { async get() { return { version: 'source-version', capabilities: { operations: { 'bank.delete': { enabled: true } } }, sections: {
                bank: [{ id: null, fields: { bic: 'FIXTURE' }, maskedIban: 'NL •••• 1234', deletionAllowed: true }]
            } }; }, async request() { writes++; } }, refresh() {}
        });
        const region = sectionRegion(document.body.children[0], 'bank');
        recordActions(region)[0].emit('click');
        const remove = region.querySelector('form').querySelectorAll('button').find(button => button.textContent === 'Bankrekening verwijderen');
        assert.equal(remove.disabled, true); remove.emit('click'); await settle();
        assert.equal(writes, 0);
        assert.ok(region.textContent.includes('NL •••• 1234'));
        assert.ok(!region.textContent.includes('NL00FULLPRIVATEIBAN'));
    } finally { globalThis.document = previousDocument; globalThis.window = previousWindow; }
});

test('source marketing preferences distinguish consent, refusal, unknown and a failed lookup', async () => {
    const previousDocument = globalThis.document;
    try {
        for (const marketingPreferences of [{ email: true, phone: false, post: null }, null]) {
            globalThis.document = createEditorDocument();
            const model = { sections: {}, capabilities: { operations: {} }, marketingPreferences };
            await openCustomerEditor({ id: 'fixture', credentialKey: 'fixture' }, {
                api: { async get() { return model; } }, refresh() {}
            });
            const region = sectionRegion(document.body.children[0], 'marketing');
            assert.equal(region.querySelectorAll('button').length, 0);
            if (marketingPreferences === null) {
                assert.equal(region.querySelectorAll('input').length, 0);
                assert.equal(region.querySelectorAll('p')[0].getAttribute('data-i18n'), 'customerEditorRecords.marketingUnavailable');
                continue;
            }
            const values = region.querySelectorAll('input');
            assert.equal(values.length, 9);
            assert.deepEqual(values.filter(node => node.checked).map(node => node.value), ['yes', 'no', '']);
            assert.ok(values.every(node => node.disabled && node.getAttribute('data-feedback-sensitive')));
        }
    } finally { globalThis.document = previousDocument; }
});

test('one form and one submit button cover all editable marketing channels', async () => {
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    try {
        await openCustomerEditor({ id: 'fixture', credentialKey: 'fixture' }, {
            api: { async get() {
                return {
                    sections: {}, marketingVersion: 'source-version',
                    capabilities: { operations: { 'marketing.update': { enabled: true } } },
                    marketingPreferences: { email: true, phone: false, post: null }
                };
            } }, refresh() {}
        });
        const region = sectionRegion(document.body.children[0], 'marketing');
        assert.equal(region.querySelectorAll('form').length, 1);
        const rows = region.querySelectorAll('div').filter(node => node.className === 'optin-row');
        assert.deepEqual(rows.map(row => row.getAttribute('data-marketing-channel')), ['email', 'phone', 'post']);
        for (const row of rows) {
            const [label, group] = row.children;
            assert.equal(group.getAttribute('role'), 'radiogroup');
            assert.equal(group.getAttribute('aria-labelledby'), label.id);
        }
        assert.equal(region.querySelectorAll('button').length, 1);
        assert.deepEqual(region.querySelectorAll('input').filter(input => input.checked).map(input => [input.name, input.value]),
            [['email', 'yes'], ['phone', 'no'], ['post', '']]);
    } finally { globalThis.document = previousDocument; }
});

class CheckedFormData {
    constructor(form) {
        this.selected = new Map(form.querySelectorAll('input')
            .filter(input => input.checked && !input.disabled)
            .map(input => [input.name, input.value]));
    }
    get(name) { return this.selected.get(name) ?? null; }
}

test('marketing radios lock during save and an inconsistent final readback is reported', async () => {
    const previousDocument = globalThis.document;
    const previousFormData = globalThis.FormData;
    globalThis.document = createEditorDocument();
    globalThis.FormData = CheckedFormData;
    const model = (marketingVersion, marketingPreferences) => ({
        sections: {},
        capabilities: { operations: { 'marketing.update': { enabled: true } } },
        marketingVersion,
        marketingPreferences,
    });
    const initial = model('v1', { email: true, phone: true, post: null });
    const firstWrite = model('v2', { email: false, phone: true, post: null });
    const secondWrite = model('v3', { email: false, phone: null, post: null });
    const finalRead = model('v4', { email: true, post: null });
    const firstResponse = Promise.withResolvers();
    const overviewResponse = Promise.withResolvers();
    const writes = [];
    let reads = 0;
    let readCountAtRefresh;
    try {
        await openCustomerEditor({ personId: 'fixture', credentialKey: 'fixture' }, {
            api: {
                async get() { return reads++ === 0 ? initial : finalRead; },
                async request(method, url, data) {
                    writes.push(data);
                    return writes.length === 1 ? firstResponse.promise : secondWrite;
                },
            },
            refresh() {
                readCountAtRefresh = reads;
                return overviewResponse.promise;
            },
        });
        const dialog = document.body.querySelector('dialog');
        const marketing = sectionRegion(dialog, 'marketing');
        const form = marketing.querySelector('form');
        const radios = form.querySelectorAll('input');
        for (const input of radios) {
            if (input.name === 'email') input.checked = input.value === 'no';
            if (input.name === 'phone') input.checked = input.value === '';
        }
        form.emit('change');
        form.emit('submit');
        form.emit('submit');
        assert.equal(writes.length, 1);
        assert.equal(radios.length, 9);
        assert.ok(radios.every(input => input.disabled));
        assert.equal(form.querySelector('button').disabled, true);
        firstResponse.resolve(firstWrite);
        await settle();
        assert.deepEqual(writes.map(({ expectedVersion, changes }) => [expectedVersion, changes.preference]), [
            ['v1', 'no'], ['v2', ''],
        ]);
        const status = dialog.querySelectorAll('p').find(node => node.className === 'customer-editor-status');
        assert.equal(status.textContent, i18n.t('customerEditorRecords.preferencesReadbackMismatch', { channels: 'E-mailcontact, Telefonisch contact' }));
        assert.equal(status.getAttribute('data-state'), 'error');
        const currentRadios = sectionRegion(dialog, 'marketing').querySelectorAll('input');
        assert.ok(currentRadios.every(input => !input.disabled));
        assert.equal(currentRadios.find(input => input.name === 'email' && input.checked).value, 'yes');
        assert.equal(readCountAtRefresh, 2, 'the independent readback is complete before the overview refresh');
        overviewResponse.reject(new Error('Customer overview unavailable'));
        await settle();
        assert.equal(status.textContent, [
            i18n.t('customerEditorRecords.preferencesReadbackMismatch', { channels: 'E-mailcontact, Telefonisch contact' }),
            i18n.t('customerEditorRecords.overviewRefreshFailed'),
        ].join(' '));
        assert.ok(currentRadios.every(input => !input.disabled));
    } finally {
        globalThis.document = previousDocument;
        globalThis.FormData = previousFormData;
    }
});

test('recovering after a partial marketing save reads the source and never resends writes', async () => {
    const previousDocument = globalThis.document;
    const previousFormData = globalThis.FormData;
    globalThis.FormData = CheckedFormData;
    const customer = { personId: 'fixture', credentialKey: 'fixture' };
    const source = (marketingVersion, email, phone) => ({
        sections: {},
        capabilities: { operations: { 'marketing.update': { enabled: true } } },
        marketingVersion,
        marketingPreferences: { email, phone, post: null },
    });
    try {
        for (const recovery of ['button', 'reopen']) {
            globalThis.document = createEditorDocument();
            let reads = 0;
            const writes = [];
            const options = {
                api: {
                    async get() {
                        reads++;
                        if (reads === 1) return source('v1', false, false);
                        if (reads === 2) throw new Error('Temporary read failure');
                        if (reads === 3) return source('v2', true, false);
                        return source('v3', true, true);
                    },
                    async request(method, url, data) {
                        writes.push([url.split('/').at(-1), data.expectedVersion]);
                        if (writes.length === 2) throw new Error('Phone change declined');
                        return writes.length === 1 ? source('v2', true, false) : source('v3', true, true);
                    },
                },
                refresh() {},
            };
            await openCustomerEditor(customer, options);
            const dialog = document.body.querySelector('dialog');
            const marketingForm = () => sectionRegion(dialog, 'marketing').querySelector('form');
            const form = marketingForm();
            for (const input of form.querySelectorAll('input')) {
                if (['email', 'phone'].includes(input.name)) input.checked = input.value === 'yes';
            }
            form.emit('change');
            form.emit('submit');
            await settle();
            assert.deepEqual(writes, [['email', 'v1'], ['phone', 'v2']]);
            assert.ok(form.querySelectorAll('input').every(input => input.disabled));
            assert.match(form.textContent, /In Abel bevestigd voor E-mailcontact/);
            const reload = form.querySelectorAll('button').find(button => button.getAttribute('data-i18n') === 'customerEditorRecords.reloadDetails');
            assert.equal(reload.type, 'button');
            reload.emit('click');
            await settle();
            assert.equal(reads, 2);
            assert.equal(writes.length, 2);
            assert.equal(reload.disabled, false);
            assert.equal(marketingForm(), form);
            assert.match(dialog.textContent, /De actuele klantgegevens konden niet worden geladen/);

            if (recovery === 'button') {
                reload.emit('click');
                await settle();
            } else {
                dialog.close();
                await openCustomerEditor(customer, options);
            }
            assert.equal(reads, 3);
            assert.equal(writes.length, 2);
            const reloaded = marketingForm();
            assert.notEqual(reloaded, form);
            assert.ok(reloaded.querySelectorAll('input').every(input => !input.disabled));
            assert.deepEqual(reloaded.querySelectorAll('input').filter(input => input.checked).map(input => input.value), ['yes', 'no', '']);
            for (const input of reloaded.querySelectorAll('input')) {
                if (input.name === 'phone') input.checked = input.value === 'yes';
            }
            reloaded.emit('change');
            reloaded.emit('submit');
            await settle();
            assert.deepEqual(writes, [['email', 'v1'], ['phone', 'v2'], ['phone', 'v2']]);
            assert.match(dialog.textContent, /Voorkeuren opgeslagen en opnieuw uit Abel geladen/);
        }
    } finally {
        globalThis.document = previousDocument;
        globalThis.FormData = previousFormData;
    }
});

test('customer details move the original feedback control into the dialog and return it on close and reset', async () => {
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    const button = document.createElement('button');
    button.id = 'contextualFeedbackButton';
    document.body.append(button);
    const customer = { id: 'fixture', credentialKey: 'fixture' };
    const options = { api: { async get() {
        return { sections: {}, capabilities: { operations: {} } };
    } }, refresh() {} };
    try {
        await openCustomerEditor(customer, options);
        const dialog = document.body.querySelector('dialog');
        assert.equal(button.parentElement, dialog);
        assert.deepEqual(document.body.querySelectorAll('#contextualFeedbackButton'), [button]);
        dialog.close();
        assert.equal(button.parentElement, document.body);

        await openCustomerEditor(customer, options);
        assert.equal(button.parentElement, dialog);
        const { resetLightboxDrafts } = await import('../../../assets/js/app/lightbox-drafts.js');
        resetLightboxDrafts(document);
        assert.equal(button.parentElement, document.body);
        assert.deepEqual(document.body.querySelectorAll('#contextualFeedbackButton'), [button]);
        assert.equal(document.body.querySelector('dialog'), null);
    } finally { globalThis.document = previousDocument; }
});

test('the validity date loads a read-only address and bank snapshot and can return to the current editor', async () => {
    const previousDocument = globalThis.document;
    globalThis.document = createEditorDocument();
    const urls = [];
    const currentModel = {
        capabilities: { roleCanWrite: true, operations: { 'address.update': { enabled: true } } },
        version: 'current-version',
        sections: { address: [{ id: 'current', fields: { street: 'Oude straat', isoCountryCode: 'NL' } }] },
    };
    const datedModel = {
        capabilities: { roleCanWrite: false, operations: {} },
        validityDate: '2030-01-04',
        version: null,
        sections: {
            address: [{ id: 'scheduled', fields: { street: 'Nieuwe straat' }, validFrom: '2030-01-04' }],
            bank: [{ id: 'bank', fields: {}, maskedIban: 'NL •••• 1000', validUntil: '2030-02-04' }],
        },
    };
    try {
        await openCustomerEditor({ id: '123', credentialKey: 'fixture' }, {
            api: { async get(url) { urls.push(url); return url.includes('validityDate=') ? datedModel : currentModel; } },
        });
        const dialog = document.body.children[0];
        const dateForm = dialog.querySelectorAll('form').at(-1);
        const status = dialog.querySelectorAll('p').find(node => node.className === 'customer-editor-status');
        assert.equal(status.getAttribute('data-feedback-public'), '');
        dateForm.querySelector('input').value = '2030-01-04';
        dateForm.emit('submit');
        await settle();
        assert.match(urls.at(-1), /&validityDate=2030-01-04$/);
        assert.match(status.textContent, /2030/);
        assert.equal(status.getAttribute('data-feedback-public'), null);
        assert.equal(status.getAttribute('data-feedback-sensitive'), 'date');
        assert.match(sectionRegion(dialog, 'address').textContent, /Nieuwe straat/);
        assert.match(sectionRegion(dialog, 'bank').textContent, /NL •••• 1000/);
        assert.equal(sectionRegion(dialog, 'marketing'), undefined);
        assert.equal(recordActions(sectionRegion(dialog, 'address'))[0].getAttribute('data-i18n'), 'customerEditorRecords.view');
        dialog.querySelectorAll('form').at(-1).querySelectorAll('button')[1].emit('click');
        await settle();
        assert.equal(urls.at(-1), urls[0]);
        assert.equal(status.getAttribute('data-feedback-public'), '');
        assert.equal(status.getAttribute('data-feedback-sensitive'), null);
        assert.match(sectionRegion(dialog, 'address').textContent, /Oude straat/);
    } finally { globalThis.document = previousDocument; }
});
