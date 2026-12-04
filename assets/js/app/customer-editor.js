import { interfaceIcon } from './interface-icons.js';
import { renderAddressFields, sourceAddressValues, sourceAddressChanges, sourceAddressInputName } from './address-fields.js';
import { endAddressSessions } from './address-completion.js';
import { registerDraftCleanup } from './lightbox-drafts.js';
import { t } from '../i18n/index.js';

const sectionSensitivity = { person: 'name', address: 'address', email: 'email', phone: 'phone', mobile: 'phone', bank: 'iban' };
const editorsByDocument = new WeakMap();
const marketingChannels = { email: 'emailContact', phone: 'phoneContact', post: 'directMarketing' };
const preferenceOptions = { yes: 'ja_6bf15b34', no: 'nee_992443bb', '': 'optin_unknown' };
const genderLabels = { M: 'genderMale', V: 'genderFemale', O: 'genderOther' };

function preferenceValue(preference) {
    if (preference === true) return 'yes';
    if (preference === false) return 'no';
    return '';
}

function confirmsPreference(model, channel, value) {
    const expected = value === '' ? null : value === 'yes';
    return model?.marketingPreferences?.[channel] === expected;
}
let nextEditorId = 0;

const sections = {
    person: { title: 'Persoonsgegevens', path: 'profile', fields: { firstName: 'Voornaam', initials: 'Initialen', surName: 'Tussenvoegsel', lastName: 'Achternaam', gender: 'Geslacht', birthDay: 'Geboortedatum' } },
    address: { title: 'Adres', path: 'addresses' },
    email: { title: 'E-mail', path: 'emails', fields: { emailAddress: 'E-mailadres' } },
    phone: { title: 'Vaste telefoon', path: 'phones', fields: { areaCode: 'Netnummer', number: 'Telefoonnummer' } },
    mobile: { title: 'Mobiel', path: 'mobiles', fields: { areaCode: 'Netnummer', number: 'Mobiel nummer' } },
    bank: { title: 'Bankrekeningen', path: 'bank-accounts', fields: { iban: 'Nieuw IBAN', bic: 'BIC (optioneel)' } }
};

function genderChoice(value) {
    return Object.hasOwn(genderLabels, value) ? value : 'O';
}

export function mutationPath(personId, section, resourceId = null) {
    const config = sections[section];
    if (!config) throw new Error('Onbekend onderdeel');
    const resource = section === 'person' || resourceId === null ? '' : `/${encodeURIComponent(resourceId)}`;
    return `/api/v1/persons/${encodeURIComponent(personId)}/${config.path}${resource}`;
}

function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
}

function recordText(tag, key, className) {
    const node = element(tag, t(`customerEditorRecords.${key}`), className);
    node.setAttribute('data-i18n', `customerEditorRecords.${key}`);
    node.setAttribute('data-feedback-public', '');
    return node;
}

function formatDate(value) {
    if (!value) return '—';
    const formatter = new Intl.DateTimeFormat(document.documentElement?.lang || 'nl-NL', { dateStyle: 'medium', timeZone: 'UTC' });
    return formatter.format(new Date(`${value}T00:00:00Z`));
}

function validityText(item) {
    return t('customerEditorRecords.validityRange', { from: formatDate(item.validFrom), until: formatDate(item.validUntil) });
}

export async function openCustomerEditor(customer, { api, refresh, isCurrent = () => true }) {
    let editors = editorsByDocument.get(document);
    if (!editors) {
        editors = new Map();
        editorsByDocument.set(document, editors);
    }
    const key = JSON.stringify([customer.credentialKey, String(customer.personId || customer.id)]);
    const retained = editors.get(key);
    if (retained) {
        await retained();
        return;
    }
    // Retained dialogs keep these opaque IDs, including their address-completion session key.
    const editorId = ++nextEditorId;
    const addressPrefix = `customerEditorAddress${editorId}`;
    const dialog = element('dialog', '', 'form-lightbox customer-editor');
    editors.set(key, async () => {
        showEditor();
        if (requiresReload) await reloadCurrentDetails();
        else if (loadFailed) await loadWithStatus();
    });
    const card = element('div', '', 'card onepager-container');
    const header = element('div', '', 'form-header');
    const title = element('h2', 'Klantgegevens');
    title.id = `customer-editor-title-${editorId}`;
    title.setAttribute('data-feedback-public', '');
    dialog.setAttribute('aria-labelledby', title.id);
    dialog.setAttribute('aria-describedby', `customer-editor-status-${editorId}`);
    const context = element('p', '', 'customer-editor-context');
    const name = element('span', [customer.firstName || customer.initials, customer.middleName, customer.lastName].filter(Boolean).join(' '));
    name.setAttribute('data-feedback-sensitive', 'name');
    const reference = element('span', String(customer.personNumber || customer.personId || customer.id));
    reference.setAttribute('data-feedback-sensitive', 'id');
    const source = element('span', customer.mandant || '');
    source.setAttribute('data-feedback-public', '');
    context.append(name, reference, source);
    const close = element('button', '', 'btn-close');
    close.innerHTML = interfaceIcon('close');
    close.setAttribute('aria-label', 'Sluiten');
    close.type = 'button';
    function showEditor() {
        const trigger = document.body.querySelector('#contextualFeedbackButton');
        // A modal makes elements outside its top-layer subtree inert.
        if (trigger && trigger.parentElement !== dialog) dialog.append(trigger);
        dialog.showModal();
    }

    function restoreFeedbackButton() {
        const trigger = dialog.querySelector('#contextualFeedbackButton');
        if (!trigger) return;
        const remainingEditor = [...document.body.querySelectorAll('dialog.customer-editor[open]')]
            .findLast(editor => editor !== dialog);
        if (remainingEditor) remainingEditor.append(trigger);
        else document.body.prepend(trigger);
    }
    const status = element('p', 'Klantgegevens laden…', 'customer-editor-status');
    status.id = `customer-editor-status-${editorId}`;
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    status.setAttribute('data-feedback-public', '');
    const content = element('div');
    const actions = element('div', '', 'form-actions');
    const dismiss = element('button', 'Sluiten', 'btn btn-secondary');
    dismiss.type = 'button';
    actions.append(dismiss);
    header.append(title, close);
    card.append(header, context, status, content, actions);
    dialog.append(card);
    document.body.append(dialog);
    const abort = new AbortController();
    let loadFailed = false;
    let dirty = false;
    let saving = false;
    let requiresReload = false;
    let lockedControls = [];
    function unlockOtherSections() {
        for (const [control, disabled] of lockedControls) control.disabled = disabled;
        lockedControls = [];
    }
    function lockOtherSections(activeRegion) {
        if (lockedControls.length) return;
        for (const tag of ['input', 'button', 'select']) {
            for (const control of content.querySelectorAll(tag)) {
                if (activeRegion.contains(control)) continue;
                lockedControls.push([control, control.disabled]);
                control.disabled = true;
            }
        }
    }
    function canClose() {
        return !saving;
    }
    function requestClose() {
        if (canClose()) dialog.close();
    }
    close.addEventListener('click', requestClose);
    dismiss.addEventListener('click', requestClose);
    dialog.addEventListener('close', () => { if (!dialog.open) restoreFeedbackButton(); });
    dialog.addEventListener('cancel', (event) => { if (!canClose()) event.preventDefault(); });
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) requestClose();
    });
    registerDraftCleanup(document, () => {
        abort.abort();
        endAddressSessions(dialog);
        restoreFeedbackButton();
        dialog.close();
        dialog.remove();
        editors.delete(key);
    });
    showEditor();
    const personId = String(customer.personId || customer.id);
    const credentialKey = customer.credentialKey;
    const readUrl = `/api/v1/persons/${encodeURIComponent(personId)}/editing?credentialKey=${encodeURIComponent(credentialKey)}`;

    async function load(validityDate = '') {
        const url = validityDate ? `${readUrl}&validityDate=${encodeURIComponent(validityDate)}` : readUrl;
        const model = await api.get(url, { signal: abort.signal });
        if (abort.signal.aborted || !isCurrent()) return;
        unlockOtherSections();
        endAddressSessions(content);
        content.replaceChildren();
        requiresReload = false;
        status.setAttribute('data-state', '');
        if (validityDate) {
            status.removeAttribute('data-feedback-public');
            status.setAttribute('data-feedback-sensitive', 'date');
            status.textContent = t('customerEditorRecords.asOf', { date: formatDate(validityDate) });
            renderSection('address', sections.address, model, content);
            renderSection('bank', sections.bank, model, content);
            renderValidityLookup(validityDate);
            return model;
        }
        status.removeAttribute('data-feedback-sensitive');
        status.setAttribute('data-feedback-public', '');
        status.textContent = Object.values(model.capabilities.operations).some((item) => item.enabled)
            ? 'Sla wijzigingen per onderdeel op.'
            : model.capabilities.roleCanWrite
            ? 'Bewerken is tijdelijk niet beschikbaar. De gegevens hieronder zijn alleen-lezen.'
            : 'Je rol geeft alleen leestoegang tot deze klantgegevens.';
        const telephone = element('section', '', 'customer-editor-telephone');
        telephone.append(recordText('h3', 'telephony'));
        for (const [section, config] of Object.entries(sections)) {
            const isTelephone = section === 'phone' || section === 'mobile';
            renderSection(section, config, model, isTelephone ? telephone : content);
            if (section === 'person') renderMarketing(model);
            if (section === 'mobile') content.append(telephone);
        }
        renderValidityLookup();
        return model;
    }

    async function reloadCurrentDetails() {
        if (saving || !requiresReload || !isCurrent()) return;
        saving = close.disabled = dismiss.disabled = true;
        status.setAttribute('data-state', 'pending');
        status.textContent = t('customerEditorRecords.reloadingDetails');
        try {
            if (!await load()) return;
            dirty = false;
            status.focus();
        } catch {
            if (abort.signal.aborted || !isCurrent()) return;
            status.setAttribute('data-state', 'error');
            status.textContent = t('customerEditorRecords.reloadDetailsFailed');
        } finally {
            saving = close.disabled = dismiss.disabled = false;
        }
    }

    function renderValidityLookup(validityDate = '') {
        const form = element('form', '', 'customer-editor-actions');
        const label = recordText('label', 'validityDate');
        const input = element('input', '', 'form-control');
        input.type = 'date';
        input.name = 'validityDate';
        input.setAttribute('aria-describedby', status.id);
        input.required = true;
        input.value = validityDate;
        input.setAttribute('data-feedback-sensitive', 'date');
        label.append(input);
        const view = recordText('button', 'viewAsOf', 'btn btn-secondary');
        view.type = 'submit';
        form.append(label, view);
        const current = recordText('button', 'viewCurrent', 'btn btn-secondary');
        current.type = 'button';
        if (validityDate) form.append(current);
        content.append(form);

        form.addEventListener('submit', event => {
            event.preventDefault();
            if (input.value) viewAt(input.value);
        });
        current.addEventListener('click', () => viewAt(''));

        async function viewAt(date) {
            if (dirty || saving || view.disabled || date === validityDate) return;
            lockOtherSections(form);
            input.disabled = view.disabled = current.disabled = true;
            try {
                await load(date);
                content.querySelector('input[name="validityDate"]')?.focus();
            } catch {
                if (abort.signal.aborted) return;
                status.setAttribute('data-state', 'error');
                status.textContent = t('customerEditorRecords.validityLoadFailed');
            } finally {
                unlockOtherSections();
                input.disabled = view.disabled = current.disabled = false;
            }
        }
    }

    function renderMarketing(model) {
        const region = element('section');
        region.setAttribute('data-customer-section', 'marketing');
        region.append(recordText('h3', 'marketing'));
        content.append(region);
        const preferences = model.marketingPreferences;
        if (!preferences) {
            region.append(recordText('p', 'marketingUnavailable', 'customer-editor-empty'));
            return;
        }

        const editable = Boolean(model.marketingVersion && model.capabilities.operations['marketing.update']?.enabled);
        const form = element('form', '', 'customer-editor-marketing-form');
        const rows = element('div', '', 'form-consent-rows');
        for (const [channel, label] of Object.entries(marketingChannels)) {
            const group = element('div', '', 'optin-row');
            group.setAttribute('data-marketing-channel', channel);
            const title = recordText('span', label, 'optin-label');
            title.id = `customer-editor-${editorId}-marketing-${channel}`;
            const choices = element('div', '', 'optin-options');
            choices.setAttribute('role', 'radiogroup');
            choices.setAttribute('aria-labelledby', title.id);
            for (const [value, key] of Object.entries(preferenceOptions)) {
                const textLabel = element('label');
                const input = element('input');
                input.type = 'radio';
                input.name = channel;
                input.value = value;
                input.checked = value === preferenceValue(preferences[channel]);
                input.disabled = !editable;
                input.setAttribute('data-feedback-sensitive', 'marketing-preference');
                const translation = `indexHtml.text.${key}`;
                const labelText = element('span', t(translation));
                labelText.setAttribute('data-i18n', translation);
                textLabel.append(input, labelText);
                choices.append(textLabel);
            }
            group.append(title, choices);
            rows.append(group);
        }
        form.append(rows);
        region.append(form);
        if (!editable) return;

        const save = recordText('button', 'savePreferences', 'btn btn-primary');
        save.type = 'submit';
        save.disabled = true;
        const feedback = element('p', '', 'customer-editor-feedback');
        feedback.setAttribute('role', 'status');
        feedback.setAttribute('data-feedback-public', '');
        form.append(save, feedback);
        function changedPreferences() {
            const values = new FormData(form);
            return Object.keys(marketingChannels).flatMap(channel => {
                const preference = values.get(channel);
                return preference !== null && preference !== preferenceValue(preferences[channel]) ? [[channel, preference]] : [];
            });
        }
        form.addEventListener('change', () => {
            if (saving || requiresReload) return;
            dirty = changedPreferences().length > 0;
            save.disabled = !dirty;
            if (dirty) lockOtherSections(form);
            else unlockOtherSections();
        });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (saving || requiresReload || !isCurrent()) return;
            const changes = changedPreferences();
            if (!changes.length) return;
            const radios = form.querySelectorAll('input');
            const confirmed = [];
            let source = model;
            saving = save.disabled = close.disabled = dismiss.disabled = true;
            for (const radio of radios) radio.disabled = true;
            feedback.textContent = t('customerEditorRecords.savingPreferences');
            try {
                for (const [channel, preference] of changes) {
                    if (!isCurrent() || !source.marketingVersion || source.marketingPreferences?.[channel] !== preferences[channel]) {
                        throw new Error('Unconfirmed marketing preference version');
                    }
                    source = await api.request('PATCH', `/api/v1/persons/${encodeURIComponent(personId)}/marketing-preferences/${channel}`,
                        { credentialKey, expectedVersion: source.marketingVersion, changes: { preference } },
                        { headers: { 'Idempotency-Key': crypto.randomUUID() } });
                    if (!confirmsPreference(source, channel, preference)) {
                        throw new Error('Marketing preference was not confirmed');
                    }
                    confirmed.push(channel);
                }
                const updated = await load();
                if (!updated) return;
                dirty = false;
                const unconfirmed = changes
                    .filter(([channel, preference]) => !confirmsPreference(updated, channel, preference))
                    .map(([channel]) => t(`customerEditorRecords.${marketingChannels[channel]}`));
                if (unconfirmed.length) {
                    status.setAttribute('data-state', 'error');
                    status.textContent = t('customerEditorRecords.preferencesReadbackMismatch', { channels: unconfirmed.join(', ') });
                } else {
                    status.textContent = t('customerEditorRecords.savedPreferences');
                }
                content.querySelector('[data-customer-section="marketing"] input:checked')?.focus();
            } catch {
                requiresReload = true;
                const channels = confirmed.map(channel => t(`customerEditorRecords.${marketingChannels[channel]}`)).join(', ');
                const feedbackKey = confirmed.length ? 'confirmedPreferences' : 'unconfirmedPreferences';
                feedback.setAttribute('data-state', 'error');
                feedback.textContent = t(`customerEditorRecords.${feedbackKey}`, { channels });
                const reload = recordText('button', 'reloadDetails', 'btn btn-secondary');
                reload.type = 'button';
                reload.addEventListener('click', async () => {
                    reload.disabled = true;
                    await reloadCurrentDetails();
                    reload.disabled = false;
                });
                form.append(reload);
                return;
            } finally {
                for (const radio of radios) radio.disabled = requiresReload;
                saving = close.disabled = dismiss.disabled = false;
            }

            // Refresh the surrounding overview after the editor has shown the authoritative result.
            if (!isCurrent()) return;
            const savedView = content.querySelector('section');
            try {
                await refresh();
            } catch {
                if (abort.signal.aborted || !isCurrent() || saving || requiresReload || !content.contains(savedView)) return;
                status.textContent += ` ${t('customerEditorRecords.overviewRefreshFailed')}`;
            }
        });
    }

    function renderSection(section, config, model, container) {
        const region = element('section');
        region.setAttribute('data-customer-section', section);
        const heading = recordText(container === content ? 'h3' : 'h4', section);
        region.append(heading);
        const items = model.sections[section] || [];
        const list = element('ul', '', 'customer-editor-records');
        const detail = element('div', '', 'customer-editor-record-detail');
        detail.id = `customer-editor-${editorId}-${section}-detail`;
        detail.hidden = true;
        const selectedTitle = element('h4', '', 'customer-editor-selected-title');
        selectedTitle.id = `customer-editor-${editorId}-${section}-selected-title`;
        selectedTitle.setAttribute('data-feedback-public', '');
        const selectedSummary = element('p', '', 'customer-editor-record-summary');
        selectedSummary.setAttribute('data-feedback-sensitive', sectionSensitivity[section]);
        const form = element('form');
        form.setAttribute('aria-labelledby', selectedTitle.id);
        const feedback = element('p', '', 'customer-editor-feedback');
        feedback.id = `customer-editor-${editorId}-${section}-feedback`;
        feedback.setAttribute('role', 'status');
        feedback.setAttribute('data-feedback-public', '');
        detail.append(selectedTitle, selectedSummary, form, feedback);
        region.append(list, detail);
        container.append(region);
        const recordButtons = [];
        let selectedIndex = '';
        let moving = false;
        let submitListener = null;

        function isEditable(item, create = false) {
            const operation = `${section}.${create ? 'create' : 'update'}`;
            const permitted = model.capabilities.operations[operation]?.enabled === true;
            const hasIdentity = create || item.id !== null;
            const domesticAddress = section !== 'address' || item.fields.isoCountryCode === 'NL';
            return permitted && hasIdentity && Boolean(model.version) && !requiresReload && domesticAddress;
        }
        function summaryFor(item) {
            if (section === 'person') {
                const values = Object.keys(config.fields).map(field => field === 'gender'
                    ? t(`customerEditorRecords.${genderLabels[genderChoice(item.fields.gender)]}`)
                    : item.fields[field]);
                return values.filter(Boolean).join(' · ');
            }
            return item.maskedIban || Object.values(item.fields).filter(Boolean).join(' · ');
        }
        function appendRecordTitle(target, index) {
            target.append(recordText('span', section), element('span', ` ${index + 1}`));
        }
        function focusDetail() {
            form.querySelector('input')?.focus();
        }
        function selectRecord(index, reportMove = false) {
            if (saving) return;
            if (selectedIndex === index && moving === reportMove) { focusDetail(); return; }
            if (dirty && !window.confirm(t('customerEditorRecords.discardChanges'))) {
                recordButtons.find(button => button.getAttribute('data-customer-record-index') === selectedIndex)?.focus();
                return;
            }
            selectedIndex = index;
            moving = reportMove;
            dirty = false;
            unlockOtherSections();
            choose();
            focusDetail();
        }
        items.forEach((item, index) => {
            const row = element('li', '', 'customer-editor-record');
            const identity = element('div', '', 'customer-editor-record-identity');
            const title = element('h4', '', 'customer-editor-record-title');
            title.id = `customer-editor-${editorId}-${section}-record-${index}-title`;
            title.setAttribute('data-feedback-public', '');
            appendRecordTitle(title, index);
            const summary = element('p', summaryFor(item), 'customer-editor-record-summary');
            if (summary.textContent) summary.setAttribute('data-feedback-sensitive', sectionSensitivity[section]);
            else summary.append(recordText('span', 'noValue'));
            const hasValidity = item.validFrom || item.validUntil;
            const validity = hasValidity
                ? element('p', validityText(item), 'customer-editor-record-validity')
                : recordText('p', 'validityUnavailable', 'customer-editor-record-validity');
            if (hasValidity) validity.setAttribute('data-feedback-sensitive', sectionSensitivity[section]);
            const action = recordText('button', isEditable(item) ? 'edit' : 'view', 'btn btn-secondary customer-editor-record-action');
            action.type = 'button';
            action.id = `customer-editor-${editorId}-${section}-record-${index}-action`;
            action.setAttribute('aria-labelledby', `${title.id} ${action.id}`);
            action.setAttribute('aria-controls', detail.id);
            action.setAttribute('aria-expanded', 'false');
            action.setAttribute('data-customer-record-index', String(index));
            action.addEventListener('click', () => selectRecord(String(index)));
            recordButtons.push(action);
            identity.append(title, summary);
            if (['address', 'bank'].includes(section)) identity.append(validity);
            const rowActions = element('div', '', 'customer-editor-row-actions');
            rowActions.append(action);
            if (section === 'address' && isEditable(item)) {
                const move = recordText('button', 'reportMove', 'btn btn-secondary');
                move.type = 'button';
                move.setAttribute('aria-controls', detail.id);
                move.setAttribute('aria-expanded', 'false');
                move.setAttribute('data-customer-move-index', String(index));
                move.addEventListener('click', () => selectRecord(String(index), true));
                recordButtons.push(move);
                rowActions.append(move);
            }
            row.append(identity, rowActions);
            list.append(row);
        });
        if (!items.length) region.append(recordText('p', 'empty', 'customer-editor-empty'));
        const createLabel = { bank: 'newBank', phone: 'newPhone', mobile: 'newMobile' }[section];
        if (createLabel && model.capabilities.operations[`${section}.create`]?.enabled) {
            const create = recordText('button', createLabel, 'btn btn-secondary customer-editor-record-action');
            create.type = 'button';
            create.setAttribute('aria-controls', detail.id);
            create.setAttribute('aria-expanded', 'false');
            create.setAttribute('data-customer-record-index', 'new');
            create.addEventListener('click', () => selectRecord('new'));
            recordButtons.push(create);
            region.append(create);
        }
        function choose() {
            endAddressSessions(form);
            form.replaceChildren();
            selectedTitle.replaceChildren();
            feedback.textContent = '';
            feedback.setAttribute('data-state', '');
            detail.hidden = selectedIndex === '';
            for (const button of recordButtons) {
                const indexAttribute = moving ? 'data-customer-move-index' : 'data-customer-record-index';
                button.setAttribute('aria-expanded', String(button.getAttribute(indexAttribute) === selectedIndex));
            }
            if (selectedIndex === '') return;
            const create = selectedIndex === 'new';
            const item = create ? { id: null, fields: {} } : items[Number(selectedIndex)];
            const sourceFields = section === 'person'
                ? { ...item.fields, gender: genderChoice(item.fields.gender) }
                : item.fields;
            const operation = `${section}.${create ? 'create' : 'update'}`;
            const hasIdentity = create || item.id !== null;
            const editable = isEditable(item, create);
            if (moving) selectedTitle.append(recordText('span', 'reportMove'));
            else if (create) selectedTitle.append(recordText('span', createLabel));
            else appendRecordTitle(selectedTitle, Number(selectedIndex));
            selectedSummary.textContent = create ? '' : summaryFor(item);
            const controls = {};
            const initialAddress = section === 'address' ? sourceAddressValues(item.fields) : null;
            if (initialAddress) {
                const address = element('div');
                address.innerHTML = renderAddressFields(addressPrefix, { source: true });
                form.append(address);
                const shownAddress = moving ? sourceAddressValues({ isoCountryCode: 'NL' }) : initialAddress;
                for (const [suffix, value] of Object.entries(shownAddress)) {
                    const input = address.querySelector(`#${addressPrefix}${suffix}`);
                    input.setAttribute('aria-describedby', feedback.id);
                    input.name = sourceAddressInputName(suffix);
                    input.value = value;
                    input.readOnly = !editable || ['HouseExt', 'CountryCode'].includes(suffix);
                    if (moving && ['PostalCode', 'HouseNumber', 'Address', 'City'].includes(suffix)) input.required = true;
                    controls[suffix] = input;
                }
                const markDirty = () => { if (editable) { dirty = true; lockOtherSections(region); } };
                address.addEventListener('input', markDirty);
                address.addEventListener('change', markDirty);
                if (editable) {
                    for (const [field, label] of [['changeStartDate', 'changeFrom'], ['changeEndDate', 'changeUntil']]) {
                        const row = recordText('label', label);
                        const input = element('input', '', 'form-control');
                        input.type = 'date';
                        input.name = field;
                        input.required = moving && field === 'changeStartDate';
                        input.setAttribute('aria-describedby', feedback.id);
                        input.setAttribute('data-feedback-sensitive', 'date');
                        input.addEventListener('input', markDirty);
                        controls[field] = input;
                        row.append(input);
                        form.append(row);
                    }
                }
            } else {
                for (const [field, label] of Object.entries(config.fields)) {
                    const isGender = field === 'gender';
                    const row = element('label', isGender ? '' : label);
                    if (isGender) row.append(recordText('span', 'gender'));
                    const input = element(isGender ? 'select' : 'input', '', 'form-control');
                    input.setAttribute('aria-describedby', feedback.id);
                    input.name = field;
                    input.id = `customer-editor-${editorId}-${section}-${field}`;
                    row.setAttribute('for', input.id);
                    if (isGender) {
                        for (const [value, key] of Object.entries(genderLabels)) {
                            const option = recordText('option', key);
                            option.value = value;
                            input.append(option);
                        }
                        input.disabled = !editable;
                    } else {
                        input.type = field === 'birthDay' ? 'date' : field === 'emailAddress' ? 'email' : 'text';
                        input.readOnly = !editable;
                    }
                    input.value = sourceFields[field] || '';
                    input.autocomplete = 'off';
                    input.setAttribute('data-feedback-sensitive', isGender ? 'opaque-text' : field);
                    input.addEventListener(isGender ? 'change' : 'input', () => { dirty = true; lockOtherSections(region); });
                    controls[field] = input;
                    row.append(input);
                    form.append(row);
                }
            }
            if (section === 'bank' && !create) {
                const currentBank = element('p', model.validityDate ? 'Rekening: ' : 'Huidige rekening: ');
                const bankValue = element('span', item.maskedIban);
                bankValue.setAttribute('data-feedback-sensitive', 'iban');
                currentBank.append(bankValue);
                form.prepend(currentBank);
            }
            const fieldActions = element('div', '', 'customer-editor-actions');
            form.append(fieldActions);
            const save = moving ? recordText('button', 'saveMove', 'btn btn-primary')
                : create ? recordText('button', section === 'bank' ? 'addBank' : createLabel, 'btn btn-primary')
                    : element('button', `${config.title} opslaan`, 'btn btn-primary');
            save.type = 'submit';
            save.disabled = !editable;
            fieldActions.append(save);
            const reset = element('button', 'Wijzigingen herstellen', 'btn btn-secondary');
            reset.type = 'button';
            reset.disabled = !editable;
            reset.addEventListener('click', () => {
                if (saving || !editable) return;
                endAddressSessions(form);
                const original = moving ? sourceAddressValues({ isoCountryCode: 'NL' }) : initialAddress || sourceFields;
                for (const [field, input] of Object.entries(controls)) input.value = original[field] || '';
                dirty = false;
                unlockOtherSections();
            });
            fieldActions.append(reset);
            if (!editable) feedback.textContent = !hasIdentity ? 'Dit onderdeel kan op dit moment niet veilig worden gewijzigd.' : 'Opslaan is voor dit onderdeel niet beschikbaar.';
            if (section === 'bank' && !create) {
                const remove = element('button', 'Bankrekening verwijderen', 'btn btn-secondary');
                remove.type = 'button';
                const canDelete = model.capabilities.operations['bank.delete']?.enabled === true
                    && item.deletionAllowed && hasIdentity && Boolean(model.version);
                remove.disabled = !canDelete;
                remove.addEventListener('click', () => {
                    if (canDelete) submit('bank.delete', 'DELETE', {}, item);
                });
                fieldActions.append(remove);
                form.append(element('p', 'Verwijderen is alleen mogelijk nadat is vastgesteld dat de rekening niet meer gekoppeld is.'));
            }
            if (submitListener) form.removeEventListener('submit', submitListener);
            submitListener = (event) => {
                event.preventDefault();
                if (!editable || saving) return;
                const values = Object.fromEntries(Object.entries(controls).map(([field, input]) => [field, input.value]));
                const addressBaseline = moving ? sourceAddressValues({}) : initialAddress;
                const changes = addressBaseline ? sourceAddressChanges(addressBaseline, values) : {};
                if (moving) {
                    Object.assign(changes, {
                        isoCountryCode: values.CountryCode,
                        extension: values.AddressExtension,
                        additionalExtension: values.AdditionalExtension,
                    });
                }
                if (initialAddress && Object.keys(changes).length) {
                    for (const field of ['changeStartDate', 'changeEndDate']) {
                        if (values[field]) changes[field] = values[field];
                    }
                }
                if (!initialAddress) {
                    for (const [field, value] of Object.entries(values)) {
                        if (value !== (sourceFields[field] || '')) changes[field] = value;
                    }
                }
                if (!Object.keys(changes).length) { feedback.textContent = 'Er zijn geen wijzigingen.'; return; }
                if (section === 'bank' && !changes.iban) { feedback.textContent = 'Vul het volledige nieuwe IBAN in.'; controls.iban.focus(); return; }
                submit(operation, create ? 'POST' : 'PATCH', changes, item);
            };
            form.addEventListener('submit', submitListener);
            async function submit(action, method, changes, selected) {
                if (saving || requiresReload || !isCurrent()) return;
                if (section === 'bank' && !window.confirm(method === 'DELETE'
                    ? `Bankrekening ${selected.maskedIban} verwijderen?`
                    : `Bankgegevens voor ${customer.lastName || 'deze klant'} opslaan? Controleer het ingevoerde IBAN.`)) return;
                saving = true;
                close.disabled = true;
                dismiss.disabled = true;
                lockOtherSections(region);
                for (const button of recordButtons) button.disabled = true;
                for (const button of form.querySelectorAll('button')) button.disabled = true;
                if (controls.gender) controls.gender.disabled = true;
                feedback.setAttribute('data-state', 'pending');
                feedback.textContent = 'Bezig met opslaan…';
                try {
                    await api.request(method, mutationPath(personId, section, create ? null : selected.id),
                        { credentialKey, expectedVersion: model.version, changes },
                        { headers: { 'Idempotency-Key': crypto.randomUUID() } });
                    // Readback is mandatory. Never patch a local customer to simulate success.
                    const updated = await load();
                    dirty = false;
                    if (changes.gender && updated?.sections.person?.[0]?.fields.gender !== changes.gender) {
                        status.setAttribute('data-state', 'error');
                        status.textContent = t('customerEditorRecords.genderUnconfirmed');
                        return;
                    }
                    if (isCurrent()) await refresh();
                    status.textContent = 'Opgeslagen en opnieuw uit de bron geladen.';
                    if (changes.changeStartDate) {
                        const dateInput = content.querySelector('input[name="validityDate"]');
                        if (dateInput) dateInput.value = changes.changeStartDate;
                        status.textContent = t('customerEditorRecords.datedAddressSaved');
                    }
                } catch (error) {
                    requiresReload = true;
                    for (const button of content.querySelectorAll('button')) {
                        if (button.getAttribute('data-i18n') !== 'customerEditorRecords.edit') continue;
                        button.setAttribute('data-i18n', 'customerEditorRecords.view');
                        button.textContent = t('customerEditorRecords.view');
                    }
                    feedback.setAttribute('data-state', 'error');
                    const code = error.payload?.error?.code;
                    feedback.textContent = ['duplicate_mutation', 'mutation_outcome_unknown'].includes(code)
                        ? 'De uitkomst is onzeker. Sluit dit venster en laad de klant opnieuw voordat je verdergaat.'
                        : error.status === 409 || error.status === 428
                            ? 'Opslaan is geblokkeerd. Laad de klant opnieuw; er wordt niets automatisch overschreven.'
                            : 'Opslaan is niet bevestigd. Controleer de invoer of laad de klant opnieuw.';
                    const invalidField = error.payload?.error?.details?.field;
                    Object.values(controls).find(input => input.name === invalidField)?.focus();
                    // No automatic retry after an error; reloading starts a fresh version.
                } finally {
                    saving = false;
                    close.disabled = false;
                    dismiss.disabled = false;
                    for (const button of recordButtons) button.disabled = false;
                    if (controls.gender) controls.gender.disabled = requiresReload;
                }
            }
        }
        // The person singleton opens immediately; collections require a direct record action.
        if (section === 'person' && items.length === 1) { selectedIndex = '0'; choose(); }

    }
    async function loadWithStatus() {
        try {
            await load();
            loadFailed = false;
        } catch (error) {
            loadFailed = true;
            if (!abort.signal.aborted) {
                status.setAttribute('data-state', 'error');
                status.textContent = 'Klantgegevens konden niet worden geladen. Sluit dit venster en probeer opnieuw.';
            }
        }
    }
    await loadWithStatus();
}
