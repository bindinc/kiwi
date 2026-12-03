import { createSubscriptionStartDates, localCalendarDate } from '../subscription-start-dates.js';
import { initializeSessionOutbox, refreshOutbox } from '../session-outbox.js';
import { resumeFormDraft, clearFormDraft } from '../lightbox-drafts.js';
import { getAddressSubmission } from '../address-completion.js';
import { selectCustomer as reloadSourceCustomer } from './customer-detail-slice.js';
import { openCustomerEditor } from '../customer-editor.js';
import { getGlobalScope } from '../services.js';
import { renderServiceFormContext } from '../service-form-context.js';
import { beginServiceFormRequest, finishServiceFormRequest, resetServiceFormFeedback } from '../service-form-feedback.js';
import { sameSubscriptionPerson } from '../subscription-shared-helpers.js';
import {
    buildSubscriptionPaymentDetails,
    DIRECT_DEBIT_PAYMENT_METHOD,
    syncSubscriptionIbanRequirement
} from '../subscription-payment.js';

const DEFAULT_API_ENDPOINTS = {
    personsApiUrl: '/api/v1/persons',
    subscriptionsApiUrl: '/api/v1/subscriptions',
    workflowsApiUrl: '/api/v1/workflows'
};

const SUBSCRIPTION_DURATION_DESCRIPTION_BY_KEY = {
    '1-jaar': '1 jaar - Jaarlijks betaald',
    '2-jaar': '2 jaar - Jaarlijks betaald (5% korting)',
    '3-jaar': '3 jaar - Jaarlijks betaald (10% korting)',
    '1-jaar-maandelijks': '1 jaar - Maandelijks betaald',
    '2-jaar-maandelijks': '2 jaar - Maandelijks betaald',
    '3-jaar-maandelijks': '3 jaar - Maandelijks betaald'
};

const STATUS_NAME_BY_KEY = {
    active: 'Actief',
    paused: 'Gepauzeerd',
    cancelled: 'Opgezegd'
};

const startDatesByDocument = new WeakMap();
const pendingSubscriptionPosts = new WeakMap();

function getSubscriptionStartDates() {
    const documentRef = getDocumentRef();
    if (!documentRef) return null;
    let dates = startDatesByDocument.get(documentRef);
    if (dates) return dates;
    dates = createSubscriptionStartDates({
        document: documentRef,
        getContext: () => getCustomerWorkSessionApi()?.getRequestContext?.() || null,
        fetchDate: (salesCode, variantCode) => getApiClient().get(
            `/api/v1/webabo/offers/${encodeURIComponent(salesCode)}/start-date?variantCode=${encodeURIComponent(variantCode)}`
        ),
        translate: (key) => translateKey(key)
    });
    startDatesByDocument.set(documentRef, dates);
    const refresh = () => void dates.sync(getSelectedWerfsleutelSelections());
    const globalScope = getGlobalScope();
    globalScope?.addEventListener?.('kiwi:werfsleutel-selections-updated', refresh);
    globalScope?.addEventListener?.('kiwi:customer-context-updated', refresh);
    return dates;
}

let compatibilityExportsInstalled = false;
const subscriptionQueueState = {
    items: [],
    isOpen: false
};

function getDocumentRef() {
    if (typeof document === 'undefined') {
        return null;
    }

    return document;
}

function getElementById(elementId) {
    const documentRef = getDocumentRef();
    if (!documentRef || typeof documentRef.getElementById !== 'function') {
        return null;
    }

    return documentRef.getElementById(elementId);
}

function getInputValue(elementId) {
    const element = getElementById(elementId);
    if (!element || typeof element.value !== 'string') {
        return '';
    }

    return element.value;
}

function setInputValue(elementId, value) {
    const element = getElementById(elementId);
    if (!element || !('value' in element)) {
        return;
    }

    element.value = value;
}

function showElement(elementId, displayValue) {
    const element = getElementById(elementId);
    if (!element || !element.style) {
        return;
    }

    element.style.display = displayValue;
}

function getLegacyCustomerBridge() {
    const globalScope = getGlobalScope();
    if (!globalScope) {
        return null;
    }

    const bridge = globalScope.kiwiLegacyCustomerSearchBridge;
    if (!bridge || typeof bridge !== 'object') {
        return null;
    }

    return bridge;
}

function readCurrentCustomer() {
    const bridge = getLegacyCustomerBridge();
    if (!bridge || typeof bridge.getCurrentCustomer !== 'function') {
        return null;
    }

    return bridge.getCurrentCustomer() || null;
}

function readCustomers() {
    const bridge = getLegacyCustomerBridge();
    if (!bridge || typeof bridge.getCustomers !== 'function') {
        return [];
    }

    const customers = bridge.getCustomers();
    return Array.isArray(customers) ? customers : [];
}

function getApiClient() {
    const globalScope = getGlobalScope();
    if (!globalScope || !globalScope.kiwiApi) {
        return null;
    }

    return globalScope.kiwiApi;
}

function getCustomerWorkSessionApi() {
    const globalScope = getGlobalScope();
    const customerWorkSession = globalScope ? globalScope.kiwiCustomerWorkSession : null;
    return customerWorkSession && typeof customerWorkSession === 'object'
        ? customerWorkSession
        : null;
}

function buildPersonRoleLabel(person, personId = '') {
    const source = person && typeof person === 'object' ? person : {};
    const name = [
        source.salutation,
        source.firstName || source.initials,
        source.middleName,
        source.lastName
    ]
        .map((value) => String(value || '').trim())
        .filter(Boolean)
        .join(' ');
    const reference = String(source.personId || source.personNumber || source.id || personId || '').trim();

    if (name && reference) {
        return `${name} (${reference})`;
    }
    return name || (reference ? `Klant ${reference}` : 'Onbekende persoon');
}

function buildSubscriptionRoleLabel(role, payload, recipientLabel = '') {
    if (payload && payload.sameAsRecipient === true) {
        return recipientLabel;
    }

    const globalScope = getGlobalScope();
    const selectedPerson = globalScope?.subscriptionRoleState?.[role]?.selectedPerson || null;
    const person = payload?.person || selectedPerson;
    return buildPersonRoleLabel(person, payload?.personId);
}

function mutationOutcomeIsAmbiguous(error) {
    const status = Number(error && error.status);
    return !Number.isInteger(status) || status >= 500;
}

async function reconcileSubscriptionMutation(apiClient, workflowsApiUrl, submissionId) {
    if (!apiClient || typeof apiClient.get !== 'function') {
        return 'unknown';
    }

    const encodedSubmissionId = encodeURIComponent(submissionId);
    try {
        await apiClient.get(`${workflowsApiUrl}/subscription/submission/${encodedSubmissionId}`);
        return 'queued';
    } catch (error) {
        return Number(error && error.status) === 404 ? 'not_found' : 'unknown';
    }
}

function getApiEndpoints() {
    const globalScope = getGlobalScope();
    const bootstrapSlice = globalScope ? globalScope.kiwiBootstrapSlice : null;
    if (!bootstrapSlice || typeof bootstrapSlice.getApiEndpoints !== 'function') {
        return {
            ...DEFAULT_API_ENDPOINTS
        };
    }

    return {
        ...DEFAULT_API_ENDPOINTS,
        ...(bootstrapSlice.getApiEndpoints() || {})
    };
}

function getLegacyFunction(functionName) {
    const globalScope = getGlobalScope();
    if (!globalScope) {
        return null;
    }

    const legacyFunction = globalScope[functionName];
    return typeof legacyFunction === 'function' ? legacyFunction : null;
}

function callLegacyFunction(functionName, ...args) {
    const legacyFunction = getLegacyFunction(functionName);
    if (!legacyFunction) {
        return undefined;
    }

    return legacyFunction(...args);
}

function translateKey(key, params = {}, fallback = key) {
    const globalScope = getGlobalScope();
    if (!globalScope || !globalScope.i18n || typeof globalScope.i18n.t !== 'function') {
        return fallback;
    }

    const translatedValue = globalScope.i18n.t(key, params);
    if (translatedValue === undefined || translatedValue === null || translatedValue === key) {
        return fallback;
    }

    return translatedValue;
}

function showToast(message, type = 'success') {
    const globalScope = getGlobalScope();
    if (!globalScope || typeof globalScope.showToast !== 'function') {
        if (typeof console !== 'undefined' && typeof console.error === 'function') {
            console.error(message);
        }
        return;
    }

    globalScope.showToast(message, type);
}

function getDateLocaleForApp() {
    const legacyFunction = getLegacyFunction('getDateLocaleForApp');
    if (legacyFunction) {
        return legacyFunction();
    }

    return 'nl-NL';
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString(getDateLocaleForApp(), {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
}

function getCheckedValue(inputName, fallback = '') {
    const documentRef = getDocumentRef();
    if (!documentRef || typeof documentRef.querySelector !== 'function') {
        return fallback;
    }

    const input = documentRef.querySelector(`input[name="${inputName}"]:checked`);
    if (!input || typeof input.value !== 'string') {
        return fallback;
    }

    return input.value;
}

function setCheckedValue(inputName, value) {
    const documentRef = getDocumentRef();
    if (!documentRef || typeof documentRef.querySelectorAll !== 'function') {
        return;
    }

    for (const input of documentRef.querySelectorAll(`input[name="${inputName}"]`)) {
        input.checked = input.value === value;
    }
}

function setMarketingPreference(inputName, value) {
    setCheckedValue(inputName, value === 'yes' || value === 'no' ? value : '');
}

function closeForm(formId) {
    clearFormDraft(getElementById(formId));
    const closeFormFn = getLegacyFunction('closeForm');
    if (closeFormFn) {
        closeFormFn(formId);
        return;
    }

    showElement(formId, 'none');
}

function parseNumericValue(rawValue) {
    const value = Number(rawValue);
    return Number.isFinite(value) ? value : null;
}

function isSubscriptionApiCustomer(customer) {
    return String(customer && customer.sourceSystem || '').trim() === 'subscription-api';
}

function showReadonlySubscriptionApiToast(actionLabel = 'bewerkt') {
    showToast(
        translateKey(
            'customer.subscriptionApiReadonly',
            { actionLabel },
            `Deze klant gebruikt nog subscription-api detaildata; klantgegevens kunnen daarom tijdelijk niet worden ${actionLabel}.`
        ),
        'error'
    );
}

function syncSubscriptionIbanFromCustomer(customer, options = {}) {
    const ibanInput = getElementById('subIBAN');
    if (!ibanInput || !('value' in ibanInput)) {
        return;
    }

    const primaryIban = String(customer && customer.iban || '').trim();
    if (!primaryIban) {
        return;
    }

    const shouldForce = options.force === true;
    if (!shouldForce && String(ibanInput.value || '').trim() !== '') {
        return;
    }

    ibanInput.value = primaryIban;
}

function buildExistingPersonSnapshot(person) {
    if (!person || typeof person !== 'object') {
        return null;
    }

    const snapshot = {
        salutation: String(person.salutation || '').trim(),
        firstName: String(person.firstName || '').trim(),
        middleName: String(person.middleName || '').trim(),
        lastName: String(person.lastName || '').trim(),
        birthday: String(person.birthday || '').trim(),
        personNumber: String(person.personNumber || '').trim(),
        postalCode: String(person.postalCode || '').trim(),
        houseNumber: String(person.houseNumber || '').trim(),
        address: String(person.address || '').trim(),
        city: String(person.city || '').trim(),
        email: String(person.email || '').trim(),
        phone: String(person.phone || '').trim(),
        optinEmail: String(person.optinEmail || '').trim(),
        optinPhone: String(person.optinPhone || '').trim(),
        optinPost: String(person.optinPost || '').trim(),
        iban: String(person.iban || '').trim(),
        credentialKey: String(person.credentialKey || '').trim(),
        credentialTitle: String(person.credentialTitle || '').trim(),
        mandant: String(person.mandant || '').trim(),
        sourceSystem: String(person.sourceSystem || '').trim(),
        supportsPersonLookup: Boolean(person.supportsPersonLookup)
    };

    const addressExtension = String(person.addressExtension || '').trim();
    const street = String(person.street || '').trim();
    if (addressExtension && street) {
        snapshot.addressExtension = addressExtension;
        snapshot.street = street;
    }

    return snapshot;
}

function generateSubmissionId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }

    return `sub-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function ensureSubscriptionSubmissionId(forceNew = false) {
    const input = getElementById('subscriptionSubmissionId');
    if (!input || !('value' in input)) {
        return generateSubmissionId();
    }

    if (forceNew || !input.value) {
        input.value = generateSubmissionId();
    }

    return String(input.value);
}

function getSubscriptionQueueWidgetElements() {
    return {
        panel: getElementById('subscriptionQueuePanel'),
        toggle: getElementById('subscriptionQueueToggle'),
        toggleCount: getElementById('subscriptionQueueToggleCount'),
        meta: getElementById('subscriptionQueueMeta'),
        empty: getElementById('subscriptionQueueEmpty'),
        list: getElementById('subscriptionQueueList')
    };
}

function setSubscriptionQueueExpanded(isOpen) {
    subscriptionQueueState.isOpen = Boolean(isOpen);

    const elements = getSubscriptionQueueWidgetElements();
    if (elements.panel) {
        elements.panel.hidden = !subscriptionQueueState.isOpen;
        if (elements.panel.style) {
            elements.panel.style.display = subscriptionQueueState.isOpen ? '' : 'none';
        }
    }

    if (elements.toggle) {
        elements.toggle.setAttribute('aria-expanded', subscriptionQueueState.isOpen ? 'true' : 'false');
        if (elements.toggle.classList && typeof elements.toggle.classList.toggle === 'function') {
            elements.toggle.classList.toggle('is-active', subscriptionQueueState.isOpen);
        }
    }
}

function toggleSubscriptionQueueInfo() {
    const shouldOpen = !subscriptionQueueState.isOpen;
    if (shouldOpen && subscriptionQueueState.items.length === 0) {
        void loadSubscriptionQueueItems();
    }

    setSubscriptionQueueExpanded(shouldOpen);
}

function showSubscriptionQueueCard() {
    setSubscriptionQueueExpanded(true);
}

function setSubscriptionQueueToggleCount(itemCount) {
    const { toggleCount } = getSubscriptionQueueWidgetElements();
    if (!toggleCount || !toggleCount.style) {
        return;
    }

    const normalizedCount = Number(itemCount || 0);
    if (normalizedCount > 0) {
        toggleCount.textContent = String(normalizedCount);
        toggleCount.style.display = 'inline-flex';
        return;
    }

    toggleCount.textContent = '';
    toggleCount.style.display = 'none';
}

function getQueueDisplay(order = {}) {
    const display = order.display && typeof order.display === 'object' ? order.display : {};

    return {
        agentBadge: typeof display.agentBadge === 'string' ? display.agentBadge : '',
        line: typeof display.line === 'string' ? display.line : ''
    };
}

function renderSubscriptionQueueItems(items = []) {
    const documentRef = getDocumentRef();
    const elements = getSubscriptionQueueWidgetElements();
    if (!documentRef || !elements.list || !elements.empty || !elements.meta) {
        return;
    }

    subscriptionQueueState.items = Array.isArray(items) ? items.slice() : [];
    elements.list.innerHTML = '';

    if (subscriptionQueueState.items.length === 0) {
        elements.empty.style.display = 'block';
        elements.meta.textContent = 'Nog geen aanvragen in beeld';
        setSubscriptionQueueToggleCount(0);
        return;
    }

    elements.empty.style.display = 'none';
    elements.meta.textContent = `Laatste ${subscriptionQueueState.items.length} aanvragen`;
    setSubscriptionQueueToggleCount(subscriptionQueueState.items.length);

    for (const order of subscriptionQueueState.items) {
        const display = getQueueDisplay(order);
        const item = documentRef.createElement('div');
        item.className = 'subscription-queue-item';

        const main = documentRef.createElement('div');
        main.className = 'subscription-queue-main';

        const avatar = documentRef.createElement('div');
        avatar.className = 'subscription-queue-avatar';
        avatar.textContent = display.agentBadge;
        main.appendChild(avatar);

        const content = documentRef.createElement('div');
        content.className = 'subscription-queue-content';

        const line = documentRef.createElement('div');
        line.className = 'subscription-queue-line';
        line.textContent = display.line;
        content.appendChild(line);
        main.appendChild(content);
        item.appendChild(main);

        elements.list.appendChild(item);
    }
}

async function loadSubscriptionQueueItems(options = {}) {
    initializeSessionOutbox();
    await refreshOutbox();
    return [];

}

function getWerfsleutelSliceApi() {
    const globalScope = getGlobalScope();
    if (!globalScope || !globalScope.kiwiWerfsleutelSlice || typeof globalScope.kiwiWerfsleutelSlice !== 'object') {
        return null;
    }

    return globalScope.kiwiWerfsleutelSlice;
}

function resetWerfsleutelPickerState() {
    const werfsleutelSliceApi = getWerfsleutelSliceApi();
    if (werfsleutelSliceApi && typeof werfsleutelSliceApi.resetPicker === 'function') {
        werfsleutelSliceApi.resetPicker();
        return;
    }

    callLegacyFunction('resetWerfsleutelPicker');
}

function refreshWerfsleutelCatalogIfStale() {
    const werfsleutelSliceApi = getWerfsleutelSliceApi();
    if (werfsleutelSliceApi && typeof werfsleutelSliceApi.refreshCatalogIfStale === 'function') {
        werfsleutelSliceApi.refreshCatalogIfStale();
        return;
    }

    callLegacyFunction('triggerWerfsleutelBackgroundRefreshIfStale');
}

function getSelectedWerfsleutelSelection() {
    const werfsleutelSliceApi = getWerfsleutelSliceApi();
    const canReadSelection = werfsleutelSliceApi && typeof werfsleutelSliceApi.getSelection === 'function';
    if (canReadSelection) {
        const selection = werfsleutelSliceApi.getSelection();
        return {
            selectedKey: selection?.selectedKey || null,
            selectedChannel: selection?.selectedChannel || null,
            selectedChannelMeta: selection?.selectedChannelMeta || null
        };
    }

    const legacySelector = getLegacyFunction('getSelectedWerfsleutelState');
    if (!legacySelector) {
        return {
            selectedKey: null,
            selectedChannel: null,
            selectedChannelMeta: null
        };
    }

    const selection = legacySelector();
    return {
        selectedKey: selection?.selectedKey || null,
        selectedChannel: selection?.selectedChannel || null,
        selectedChannelMeta: selection?.selectedChannelMeta || null
    };
}

function getSelectedWerfsleutelSelections() {
    const werfsleutelSliceApi = getWerfsleutelSliceApi();
    if (werfsleutelSliceApi && typeof werfsleutelSliceApi.getSelections === 'function') {
        const selections = werfsleutelSliceApi.getSelections();
        return Array.isArray(selections) ? selections : [];
    }

    const selection = getSelectedWerfsleutelSelection();
    return selection && selection.selectedKey ? [selection] : [];
}

function getWerfsleutelOfferDetails(selectionKey) {
    const werfsleutelSliceApi = getWerfsleutelSliceApi();
    const canResolveOfferDetails = werfsleutelSliceApi && typeof werfsleutelSliceApi.getOfferDetails === 'function';
    if (canResolveOfferDetails) {
        const offerDetails = werfsleutelSliceApi.getOfferDetails(selectionKey);
        return {
            magazine: offerDetails?.magazine || '',
            durationKey: offerDetails?.durationKey || '',
            durationLabel: offerDetails?.durationLabel || ''
        };
    }

    const offerResolver = getLegacyFunction('getWerfsleutelOfferDetailsFromActiveSlice');
    if (!offerResolver) {
        return {
            magazine: '',
            durationKey: '',
            durationLabel: ''
        };
    }

    const offerDetails = offerResolver(selectionKey);
    return {
        magazine: offerDetails?.magazine || '',
        durationKey: offerDetails?.durationKey || '',
        durationLabel: offerDetails?.durationLabel || ''
    };
}

function formatEuro(amount) {
    const formatter = new Intl.NumberFormat(getDateLocaleForApp(), {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2
    });
    return formatter.format(Number(amount || 0));
}

function getSubscriptionDurationDescription(durationKey, durationLabel) {
    if (!durationKey) {
        return durationLabel;
    }

    return SUBSCRIPTION_DURATION_DESCRIPTION_BY_KEY[durationKey] || durationLabel;
}

function initializeSubscriptionRolesForForm() {
    callLegacyFunction('initializeSubscriptionRolesForForm');
    callLegacyFunction('renderRequesterSameSummary');
}

async function validateDuplicateSubmitGuard() {
    const validator = getLegacyFunction('validateSubscriptionDuplicateSubmitGuard');
    if (!validator) {
        return true;
    }

    return Boolean(await validator());
}

function buildSubscriptionRolePayload(role, options = {}) {
    const payloadBuilder = getLegacyFunction('buildSubscriptionRolePayload');
    if (!payloadBuilder) {
        return null;
    }

    return payloadBuilder(role, options);
}

function normalizeRequesterSameAsRecipientSelection() {
    callLegacyFunction('normalizeRequesterSameAsRecipientSelection', { silent: true });
}

function toggleRequesterSameAsRecipient() {
    callLegacyFunction('toggleRequesterSameAsRecipient');
}

function upsertCustomerInCache(customer) {
    callLegacyFunction('upsertCustomerInCache', customer);
}

async function selectCustomer(customerId) {
    const selectCustomerFn = getLegacyFunction('selectCustomer')
        || getGlobalScope()?.kiwiCustomerDetailSlice?.selectCustomer;
    if (typeof selectCustomerFn !== 'function') {
        return;
    }

    await selectCustomerFn(customerId);
}

function showSuccessIdentificationPrompt(customerId, customerName) {
    callLegacyFunction('showSuccessIdentificationPrompt', customerId, customerName);
}

function pushContactHistory(customer, entry) {
    callLegacyFunction('pushContactHistory', customer, entry, {
        highlight: true,
        persist: false
    });
}

function saveCustomers() {
    callLegacyFunction('saveCustomers');
}

function refreshContactHistory() {
    callLegacyFunction('displayContactHistory');
}

function splitHouseNumber(value) {
    const match = String(value || '').match(/^(\d+)(.*)$/);
    if (!match) {
        return {
            houseNumber: value || '',
            houseExt: ''
        };
    }

    return {
        houseNumber: match[1] || '',
        houseExt: match[2] || ''
    };
}

function getSubscriptionChanges(previousSubscription, nextSubscription) {
    const changes = [];

    if (previousSubscription.magazine !== nextSubscription.magazine) {
        changes.push(`Magazine gewijzigd van ${previousSubscription.magazine} naar ${nextSubscription.magazine}`);
    }

    if (previousSubscription.duration !== nextSubscription.duration) {
        const previousDuration = getSubscriptionDurationDescription(previousSubscription.duration, 'onbekend');
        const nextDuration = getSubscriptionDurationDescription(nextSubscription.duration, 'onbekend');
        changes.push(`Duur gewijzigd van ${previousDuration} naar ${nextDuration}`);
    }

    if (previousSubscription.status !== nextSubscription.status) {
        const previousStatus = STATUS_NAME_BY_KEY[previousSubscription.status] || previousSubscription.status;
        const nextStatus = STATUS_NAME_BY_KEY[nextSubscription.status] || nextSubscription.status;
        changes.push(`Status gewijzigd van ${previousStatus} naar ${nextStatus}`);
    }

    return changes;
}

function startSubscriptionPost(form) {
    if (pendingSubscriptionPosts.has(form)) return null;

    const button = form.querySelector?.('button[type="submit"]');
    const status = getElementById('subscriptionSubmitStatus');
    const pending = {
        button,
        status,
        previousDisabled: button?.disabled,
        previousBusy: button?.getAttribute?.('aria-busy') ?? null
    };
    pendingSubscriptionPosts.set(form, pending);
    if (button) {
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
    }
    if (status) {
        status.textContent = translateKey('subscription.submitting', {}, 'Aanvraag wordt in de wachtrij geplaatst…');
        status.hidden = false;
    }
    return pending;
}

function finishSubscriptionPost(form, pending) {
    if (!pending || pendingSubscriptionPosts.get(form) !== pending) return;

    pendingSubscriptionPosts.delete(form);
    if (pending.button) {
        pending.button.disabled = pending.previousDisabled;
        if (pending.previousBusy === null) pending.button.removeAttribute('aria-busy');
        else pending.button.setAttribute('aria-busy', pending.previousBusy);
    }
    if (pending.status) {
        pending.status.hidden = true;
        pending.status.textContent = '';
    }
}

export function showNewSubscription() {
    if (resumeFormDraft(getElementById('newSubscriptionForm'))) return;
    const form = getElementById('subscriptionForm');
    finishSubscriptionPost(form, pendingSubscriptionPosts.get(form));
    if (form && typeof form.reset === 'function') {
        form.reset();
    }

    setInputValue('subStartDate', localCalendarDate());
    ensureSubscriptionSubmissionId(true);
    syncSubscriptionIbanRequirement(getElementById('subIBAN'), DIRECT_DEBIT_PAYMENT_METHOD);

    resetWerfsleutelPickerState();
    void getSubscriptionStartDates()?.sync([], true);
    refreshWerfsleutelCatalogIfStale();

    initializeSubscriptionRolesForForm();
    syncSubscriptionIbanFromCustomer(readCurrentCustomer(), { force: true });
    showSubscriptionQueueCard();
    void loadSubscriptionQueueItems();
    showElement('newSubscriptionForm', 'flex');
}

export async function createSubscription(event) {
    if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
    }

    const form = getElementById('subscriptionForm') || getDocumentRef();
    if (!form || pendingSubscriptionPosts.has(form)) return;

    let pending = null;
    const startPosting = () => {
        if (!pending) pending = startSubscriptionPost(form);
        return Boolean(pending);
    };
    const finishPosting = () => finishSubscriptionPost(form, pending);
    try {
        await submitSubscription(startPosting, finishPosting);
    } finally {
        finishPosting();
    }
}

async function submitSubscription(startPosting, finishPosting) {
    const werfsleutelSelections = getSelectedWerfsleutelSelections();
    if (werfsleutelSelections.length === 0) {
        showToast(translateKey('werfsleutel.selectKey', {}, 'Selecteer eerst een actieve werfsleutel.'), 'error');
        return;
    }

    if (globalThis.window?.kiwiOutbox?.isCorrectingSubscription() && werfsleutelSelections.length !== 1) {
        showToast('Bewerk één opgeslagen bestelling tegelijk. Voeg extra bestellingen daarna apart toe.', 'error');
        return;
    }

    const incompleteSelection = werfsleutelSelections.find((selection) => !selection.selectedChannel);
    if (incompleteSelection) {
        showToast(translateKey('werfsleutel.selectChannel', {}, 'Kies een kanaal voor deze werfsleutel.'), 'error');
        return;
    }
    const missingMandant = werfsleutelSelections.some((selection) => !String(selection.selectedKey?.mandant || '').trim());
    if (missingMandant) {
        showToast(translateKey('werfsleutel.mandantRequired', {}, 'Een werfsleutel heeft geen mandant. Kies een andere werfsleutel of laat de mandantkoppeling corrigeren.'), 'error');
        getElementById('werfsleutelInput')?.focus();
        return;
    }
    const startDates = getSubscriptionStartDates();
    void startDates?.sync(werfsleutelSelections);
    try {
        for (const selection of werfsleutelSelections) startDates.read(selection.selectedKey);
    } catch (error) {
        showToast(error.message, 'error');
        return;
    }
    const submissionId = ensureSubscriptionSubmissionId();
    const paymentDetails = buildSubscriptionPaymentDetails(
        getCheckedValue('subPayment'),
        getInputValue('subIBAN')
    );
    const sharedFormData = {
        optinEmail: getCheckedValue('subOptinEmail') || null,
        optinPhone: getCheckedValue('subOptinPhone') || null,
        optinPost: getCheckedValue('subOptinPost') || null
    };

    const optinData = {
        optinEmail: sharedFormData.optinEmail,
        optinPhone: sharedFormData.optinPhone,
        optinPost: sharedFormData.optinPost
    };

    const recipientPayload = buildSubscriptionRolePayload('recipient', { optinData });
    if (!recipientPayload) {
        return;
    }

    normalizeRequesterSameAsRecipientSelection();

    let requesterPayload = buildSubscriptionRolePayload('requester');
    if (!requesterPayload) {
        return;
    }

    const requesterSameAsRecipientCheckbox = getElementById('requesterSameAsRecipient');
    const requesterShouldFollowRecipient = (
        sameSubscriptionPerson(recipientPayload, requesterPayload)
        && requesterSameAsRecipientCheckbox
        && requesterSameAsRecipientCheckbox.checked === false
    );

    if (requesterShouldFollowRecipient) {
        requesterPayload = { sameAsRecipient: true };
        requesterSameAsRecipientCheckbox.checked = true;
        toggleRequesterSameAsRecipient();
    }

    const recipientLabel = buildSubscriptionRoleLabel('recipient', recipientPayload);
    const requesterLabel = buildSubscriptionRoleLabel('requester', requesterPayload, recipientLabel);

    const duplicateGuardPassed = await validateDuplicateSubmitGuard();
    if (!duplicateGuardPassed) {
        return;
    }

    const apiClient = getApiClient();
    if (!apiClient || typeof apiClient.post !== 'function') {
        showToast(translateKey('subscription.createRequiresBackend', {}, 'Abonnement aanmaken vereist backend API'), 'error');
        return;
    }

    const isExistingRecipient = recipientPayload.personId !== undefined && recipientPayload.personId !== null;
    const customerWorkSession = getCustomerWorkSessionApi();
    const customerContext = customerWorkSession && typeof customerWorkSession.getRequestContext === 'function'
        ? customerWorkSession.getRequestContext()
        : null;
    const { workflowsApiUrl } = getApiEndpoints();
    const queuedSalesCodes = [];
    const failedSelections = [];

    for (const [index, selection] of werfsleutelSelections.entries()) {
        const selectedWerfsleutelKey = selection.selectedKey;
        const selectedWerfsleutelChannel = selection.selectedChannel;
        if (!selectedWerfsleutelKey || !selectedWerfsleutelChannel) {
            continue;
        }

        let delivery;
        try {
            delivery = startDates.read(selectedWerfsleutelKey);
        } catch (error) {
            failedSelections.push({ salesCode: selectedWerfsleutelKey.salesCode, message: error.message, ambiguous: false });
            break;
        }
        const offerDetails = getWerfsleutelOfferDetails(selectedWerfsleutelKey);
        const formData = {
            magazine: offerDetails.magazine,
            duration: offerDetails.durationKey || '',
            durationLabel: offerDetails.durationLabel,
            startDate: delivery.startDate,
            werfsleutel: selectedWerfsleutelKey.salesCode,
            werfsleutelTitle: selectedWerfsleutelKey.title,
            werfsleutelPrice: selectedWerfsleutelKey.price,
            werfsleutelOfferId: selectedWerfsleutelKey.offerId,
            werfsleutelOrderChoiceKey: selectedWerfsleutelKey.orderChoiceKey,
            werfsleutelSubscriptionCode: selectedWerfsleutelKey.subscriptionCode,
            werfsleutelProductCode: selectedWerfsleutelKey.productCode,
            werfsleutelCredentialKey: selectedWerfsleutelKey.credentialKey,
            werfsleutelCredentialTitle: selectedWerfsleutelKey.credentialTitle,
            werfsleutelMandant: selectedWerfsleutelKey.mandant,
            werfsleutelSupportsPersonLookup: selectedWerfsleutelKey.supportsPersonLookup,
            werfsleutelSourceSystem: selectedWerfsleutelKey.sourceSystem,
            werfsleutelChannel: selectedWerfsleutelChannel,
            werfsleutelChannelLabel: selection.selectedChannelMeta?.label || ''
        };
        const itemSubmissionId = werfsleutelSelections.length === 1
            ? submissionId
            : `${submissionId}::${String(formData.werfsleutel || index).toLowerCase()}`;
        const werfsleutelChannelLabel = formData.werfsleutelChannelLabel
            || translateKey('werfsleutel.unknownChannel', {}, 'Onbekend kanaal');
        const werfsleutelNote = `Werfsleutel ${formData.werfsleutel} (${formData.werfsleutelTitle}, ${formatEuro(formData.werfsleutelPrice)}) via ${formData.werfsleutelChannel} (${werfsleutelChannelLabel})`;
        const durationDisplay = getSubscriptionDurationDescription(formData.duration, formData.durationLabel);

        const payload = {
            submissionId: itemSubmissionId,
            customerContext,
            recipient: recipientPayload,
            requester: requesterPayload,
            subscription: {
                magazine: formData.magazine,
                duration: formData.duration,
                durationLabel: formData.durationLabel,
                startDate: formData.startDate,
                variantCode: delivery.variantCode,
                paymentMethod: paymentDetails.paymentMethod,
                iban: paymentDetails.iban,
                status: 'active',
                lastEdition: new Date().toISOString().split('T')[0]
            },
            offer: {
                offerId: formData.werfsleutelOfferId,
                orderChoiceKey: formData.werfsleutelOrderChoiceKey,
                salesCode: formData.werfsleutel,
                title: formData.werfsleutelTitle,
                price: formData.werfsleutelPrice,
                subscriptionCode: formData.werfsleutelSubscriptionCode,
                productCode: formData.werfsleutelProductCode,
                credentialKey: formData.werfsleutelCredentialKey,
                credentialTitle: formData.werfsleutelCredentialTitle,
                mandant: formData.werfsleutelMandant,
                supportsPersonLookup: formData.werfsleutelSupportsPersonLookup,
                sourceSystem: formData.werfsleutelSourceSystem,
                channel: formData.werfsleutelChannel,
                channelLabel: werfsleutelChannelLabel
            },
            contactEntry: {
                type: isExistingRecipient ? 'Extra abonnement' : 'Nieuw abonnement',
                description: isExistingRecipient
                    ? `Extra abonnement ${formData.magazine} (${durationDisplay}) toegevoegd. ${werfsleutelNote}.`
                    : `Abonnement ${formData.magazine} (${durationDisplay}) aangemaakt via telefonische bestelling. ${werfsleutelNote}.`
            }
        };

        if (!startPosting()) return;

        if (customerWorkSession && typeof customerWorkSession.beginMutation === 'function') {
            customerWorkSession.beginMutation(itemSubmissionId);
        }

        try {
            await apiClient.post(`${workflowsApiUrl}/subscription`, payload);
            if (customerWorkSession && typeof customerWorkSession.finishMutation === 'function') {
                customerWorkSession.finishMutation(itemSubmissionId);
            }
            queuedSalesCodes.push(formData.werfsleutel);
        } catch (error) {
            const sourceError = error?.payload?.error?.code;
            const dateRejected = ['start_date_changed', 'start_date_unavailable'].includes(sourceError);
            if (dateRejected) startDates.reject(selectedWerfsleutelKey, delivery.variantCode);
            let ambiguous = !dateRejected && mutationOutcomeIsAmbiguous(error);
            if (ambiguous) {
                const reconciledStatus = await reconcileSubscriptionMutation(
                    apiClient,
                    workflowsApiUrl,
                    itemSubmissionId
                );
                if (reconciledStatus === 'queued') {
                    if (customerWorkSession && typeof customerWorkSession.finishMutation === 'function') {
                        customerWorkSession.finishMutation(itemSubmissionId);
                    }
                    queuedSalesCodes.push(formData.werfsleutel);
                    continue;
                }
                ambiguous = reconciledStatus === 'unknown';
            }
            if (customerWorkSession && typeof customerWorkSession.finishMutation === 'function') {
                customerWorkSession.finishMutation(itemSubmissionId, { ambiguous });
            }
            failedSelections.push({
                salesCode: formData.werfsleutel,
                message: error.message || translateKey('subscription.createFailed', {}, 'Abonnement aanmaken via backend mislukt'),
                ambiguous
            });
        }
    }

    finishPosting();

    if (queuedSalesCodes.length === 0) {
        showToast(
            failedSelections[0]?.message || translateKey('subscription.createFailed', {}, 'Abonnement aanmaken via backend mislukt'),
            'error'
        );
        return;
    }

    showSubscriptionQueueCard();
    await loadSubscriptionQueueItems();
    setSubscriptionQueueExpanded(true);

    if (failedSelections.length > 0) {
        const failedCodes = failedSelections.map((item) => item.salesCode).join(', ');
        showToast(
            translateKey(
                'subscription.partiallyQueued',
                { queued: queuedSalesCodes.length, failed: failedSelections.length, salesCodes: failedCodes },
                `${queuedSalesCodes.length} aanvraag(en) geplaatst, ${failedSelections.length} mislukt (${failedCodes}).`
            ),
            'warning'
        );
    } else {
        closeForm('newSubscriptionForm');
        showToast(
            werfsleutelSelections.length > 1
                ? translateKey(
                    'subscription.multipleQueued',
                    { count: werfsleutelSelections.length },
                    `${werfsleutelSelections.length} aanvragen in wachtrij geplaatst!`
                )
                : translateKey('subscription.queued', {}, 'Aanvraag in wachtrij geplaatst!'),
            'success'
        );
    }

    const globalScope = getGlobalScope();
    if (globalScope && typeof globalScope.clearPrimaryCustomerSearchFields === 'function') {
        globalScope.clearPrimaryCustomerSearchFields();
    }

    if (customerWorkSession && typeof customerWorkSession.showQueuedCustomerChoice === 'function') {
        customerWorkSession.showQueuedCustomerChoice({
            queuedCount: queuedSalesCodes.length,
            recipientLabel,
            requesterLabel
        });
    }
}

export function getSubscriptionRequesterMetaLine(subscription) {
    if (!subscription || subscription.requesterPersonId === undefined || subscription.requesterPersonId === null) {
        return '';
    }

    const currentCustomer = readCurrentCustomer();
    const isRequesterCurrentCustomer = currentCustomer
        && Number(subscription.requesterPersonId) === Number(currentCustomer.id);
    if (isRequesterCurrentCustomer) {
        return '';
    }

    return `<br>${translateKey(
        'subscription.requestedPaidByPerson',
        { personId: subscription.requesterPersonId },
        `Aangevraagd/betaald door persoon #${subscription.requesterPersonId}`
    )}`;
}

export function editCustomer() {
    const currentCustomer = readCurrentCustomer();
    if (!currentCustomer) {
        return;
    }
    if (isSubscriptionApiCustomer(currentCustomer)) {
        openCustomerEditor(currentCustomer, {
            api: getApiClient(),
            refresh: () => reloadSourceCustomer(currentCustomer.id, { sourceCustomer: currentCustomer, requireFresh: true }),
            isCurrent: () => {
                const selected = readCurrentCustomer();
                return selected && String(selected.personId || selected.id) === String(currentCustomer.personId || currentCustomer.id)
                    && selected.credentialKey === currentCustomer.credentialKey;
            }
        });
        return;
    }

    if (currentCustomer.canEditProfile === false) return;
    if (resumeFormDraft(getElementById('editCustomerForm'), String(currentCustomer.id))) return;

    setInputValue('editCustomerId', currentCustomer.id);

    const salutation = currentCustomer.salutation || 'Dhr.';
    setCheckedValue('editSalutation', salutation);

    setInputValue('editInitials', currentCustomer.firstName || '');
    setInputValue('editMiddleName', currentCustomer.middleName || '');
    setInputValue('editLastName', currentCustomer.lastName || '');

    setInputValue('editPostalCode', currentCustomer.postalCode || '');
    const houseNumberParts = currentCustomer.houseNumberAddition !== undefined
        ? { houseNumber: currentCustomer.houseNumber || '', houseExt: currentCustomer.houseNumberAddition }
        : splitHouseNumber(currentCustomer.houseNumber || '');
    setInputValue('editHouseNumber', houseNumberParts.houseNumber);
    setInputValue('editHouseExt', currentCustomer.houseNumberAddition ?? houseNumberParts.houseExt);
    setInputValue('editAddressExtension', currentCustomer.addressExtension || '');

    const streetName = String(currentCustomer.address || '').replace(/ \d+.*$/, '');
    setInputValue('editAddress', streetName);
    setInputValue('editCity', currentCustomer.city || '');

    callLegacyFunction('setBirthdayFields', 'edit', currentCustomer.birthday);

    setInputValue('editIban', currentCustomer.iban || '');
    setInputValue('editEmail', currentCustomer.email || '');
    setInputValue('editPhone', currentCustomer.phone || '');

    setMarketingPreference('editOptinEmail', currentCustomer.optinEmail);
    setMarketingPreference('editOptinPhone', currentCustomer.optinPhone);
    setMarketingPreference('editOptinPost', currentCustomer.optinPost);

    showElement('editCustomerForm', 'flex');
}

export async function saveCustomerEdit(event) {
    if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
    }

    const customerId = parseNumericValue(getInputValue('editCustomerId'));
    if (customerId === null) {
        return;
    }

    const customer = readCustomers().find((item) => item.id === customerId);
    if (!customer) {
        return;
    }
    const addressOnly = isSubscriptionApiCustomer(customer);

    const birthday = addressOnly ? '' : callLegacyFunction('ensureBirthdayValue', 'edit', false);
    if (birthday === null) {
        return;
    }

    const updates = {
        salutation: getCheckedValue('editSalutation'),
        firstName: getInputValue('editInitials'),
        middleName: getInputValue('editMiddleName'),
        lastName: getInputValue('editLastName'),
        birthday,
        postalCode: getInputValue('editPostalCode').toUpperCase(),
        city: getInputValue('editCity'),
        email: getInputValue('editEmail'),
        phone: getInputValue('editPhone'),
        optinEmail: getCheckedValue('editOptinEmail') || null,
        optinPhone: getCheckedValue('editOptinPhone') || null,
        optinPost: getCheckedValue('editOptinPost') || null
    };

    const iban = getInputValue('editIban').trim();
    if (iban !== (customer.iban || '')) updates.iban = iban;
    Object.assign(updates, getAddressSubmission('edit'));
    updates.address = `${updates.street} ${updates.houseNumber}${updates.houseNumberAddition ? ` ${updates.houseNumberAddition}` : ''}`;

    const { personsApiUrl } = getApiEndpoints();
    const apiClient = getApiClient();
    if (apiClient && typeof apiClient.patch === 'function' && typeof apiClient.post === 'function') {
        try {
            const workSession = getCustomerWorkSessionApi();
            const saveContext = workSession?.getRequestContext?.();
            const url = addressOnly
                ? `${personsApiUrl}/${customerId}/address?credentialKey=${encodeURIComponent(customer.credentialKey)}`
                : `${personsApiUrl}/${customerId}`;
            const saved = await apiClient.patch(url, addressOnly ? getAddressSubmission('edit') : updates);
            if (saveContext && !workSession.isCurrent(saveContext)) return;
            workSession?.acceptCorrectedCustomer?.(saved);
            if (!addressOnly && !saved.provisional) await apiClient.post(`${personsApiUrl}/${customerId}/contact-history`, {
                type: 'Gegevens gewijzigd',
                description: 'Klantgegevens bijgewerkt.'
            });

            closeForm('editCustomerForm');
            showToast(translateKey('customer.updated', {}, 'Klantgegevens succesvol bijgewerkt!'), 'success');
            await selectCustomer(customerId);
        } catch (error) {
            showToast(error.message || translateKey('customer.updateFailed', {}, 'Klantgegevens bijwerken via backend mislukt'), 'error');
        }
        return;
    }

    showToast('Opslaan is niet beschikbaar: de verbinding met de backend ontbreekt.', 'error');
}

export function showResendMagazine() {
    const currentCustomer = readCurrentCustomer();
    if (!currentCustomer) {
        showToast(translateKey('customer.selectFirst', {}, 'Selecteer eerst een klant'), 'error');
        return;
    }
    if (isSubscriptionApiCustomer(currentCustomer)) {
        showReadonlySubscriptionApiToast('gewijzigd');
        return;
    }

    renderServiceFormContext(getElementById('resendMagazineForm'), currentCustomer);
    if (resumeFormDraft(getElementById('resendMagazineForm'), String(currentCustomer.id))) return;
    resetServiceFormFeedback(getElementById('resendMagazineForm'));

    const subscriptionSelect = getElementById('resendSubscription');
    if (!subscriptionSelect) {
        return;
    }

    const subscriptions = Array.isArray(currentCustomer.subscriptions) ? currentCustomer.subscriptions : [];
    const defaultOption = `<option value="">${translateKey('resend.selectSubscription', {}, 'Selecteer abonnement...')}</option>`;
    const subscriptionOptions = subscriptions.map((subscription) => {
        const editionLabel = translateKey('subscription.lastEditionLabel', {}, 'Laatste editie');
        return `<option value="${subscription.id}">${subscription.magazine} - ${editionLabel}: ${formatDate(subscription.lastEdition)}</option>`;
    }).join('');

    subscriptionSelect.innerHTML = `${defaultOption}${subscriptionOptions}`;
    showElement('resendMagazineForm', 'flex');
}

export async function resendMagazine() {
    const currentCustomer = readCurrentCustomer();
    if (!currentCustomer) {
        showToast(translateKey('customer.selectFirst', {}, 'Selecteer eerst een klant'), 'error');
        return;
    }
    if (isSubscriptionApiCustomer(currentCustomer)) {
        showReadonlySubscriptionApiToast('gewijzigd');
        return;
    }

    const subscriptionId = parseNumericValue(getInputValue('resendSubscription'));
    const reason = getInputValue('resendReason');

    if (!subscriptionId) {
        showToast(translateKey('subscription.selectOne', {}, 'Selecteer een abonnement'), 'error');
        return;
    }

    const subscriptions = Array.isArray(currentCustomer.subscriptions) ? currentCustomer.subscriptions : [];
    const subscription = subscriptions.find((item) => item.id === subscriptionId);
    if (!subscription) {
        return;
    }

    const request = beginServiceFormRequest(
        getElementById('resendMagazineForm'), translateKey('serviceRequests.resending', {}, 'Editie aanvragen…')
    );
    if (!request) return;

    try {
        const { subscriptionsApiUrl } = getApiEndpoints();
        const apiClient = getApiClient();
        if (apiClient && typeof apiClient.post === 'function') {
            try {
                await apiClient.post(`${subscriptionsApiUrl}/${currentCustomer.id}/${subscriptionId}/complaint`, { reason });
                if (!request.isCurrent()) return;
                closeForm('resendMagazineForm');
                showToast(
                    translateKey('resend.editionResent', { magazine: subscription.magazine }, `Editie van ${subscription.magazine} wordt opnieuw verzonden!`),
                    'success'
                );
                await selectCustomer(currentCustomer.id);
                if (!request.isCurrent()) return;
            } catch (error) {
                if (!request.isCurrent()) return;
                showToast(error.message || translateKey('resend.failed', {}, 'Opnieuw verzenden via backend mislukt'), 'error');
            }
            return;
        }

        const reasonTextByKey = {
            not_received: 'niet ontvangen',
            damaged: 'beschadigd',
            lost: 'kwijt',
            other: 'anders'
        };

        pushContactHistory(currentCustomer, {
            type: 'Editie verzonden',
            description: `Laatste editie van ${subscription.magazine} opnieuw verzonden. Reden: ${reasonTextByKey[reason]}.`
        });

        saveCustomers();
        if (!request.isCurrent()) return;
        closeForm('resendMagazineForm');
        showToast(
            translateKey('resend.editionResent', { magazine: subscription.magazine }, `Editie van ${subscription.magazine} wordt opnieuw verzonden!`),
            'success'
        );

        refreshContactHistory();
    } finally {
        finishServiceFormRequest(request);
    }
}

export function showEditorialComplaintForm() {
    const currentCustomer = readCurrentCustomer();
    if (!currentCustomer) {
        showToast(translateKey('customer.selectFirst', {}, 'Selecteer eerst een klant'), 'error');
        return;
    }
    if (isSubscriptionApiCustomer(currentCustomer)) {
        showReadonlySubscriptionApiToast('geregistreerd');
        return;
    }

    renderServiceFormContext(getElementById('editorialComplaintForm'), currentCustomer);
    if (resumeFormDraft(getElementById('editorialComplaintForm'), String(currentCustomer.id))) return;
    resetServiceFormFeedback(getElementById('editorialComplaintForm'));

    const magazineSelect = getElementById('editorialComplaintMagazine');
    if (!magazineSelect) {
        return;
    }

    const subscriptions = Array.isArray(currentCustomer.subscriptions) ? currentCustomer.subscriptions : [];
    const uniqueMagazines = [...new Set(subscriptions.map((subscription) => subscription.magazine))];

    if (uniqueMagazines.length === 0) {
        magazineSelect.innerHTML = `<option value="">${translateKey('subscription.noneAvailable', {}, 'Geen abonnementen beschikbaar')}</option>`;
    } else {
        const defaultOption = `<option value="">${translateKey('forms.selectMagazinePlaceholder', {}, 'Selecteer magazine...')}</option>`;
        const options = uniqueMagazines.map((magazine) => `<option value="${magazine}">${magazine}</option>`).join('');
        magazineSelect.innerHTML = `${defaultOption}${options}`;
    }

    setInputValue('editorialComplaintType', 'klacht');
    setInputValue('editorialComplaintCategory', 'inhoud');
    setInputValue('editorialComplaintDescription', '');
    setInputValue('editorialComplaintEdition', '');

    const followupCheckbox = getElementById('editorialComplaintFollowup');
    if (followupCheckbox) {
        followupCheckbox.checked = false;
    }

    showElement('editorialComplaintForm', 'flex');
}

export async function submitEditorialComplaint() {
    const currentCustomer = readCurrentCustomer();
    if (!currentCustomer) {
        showToast(translateKey('customer.selectFirst', {}, 'Selecteer eerst een klant'), 'error');
        return;
    }
    if (isSubscriptionApiCustomer(currentCustomer)) {
        showReadonlySubscriptionApiToast('geregistreerd');
        return;
    }

    const magazine = getInputValue('editorialComplaintMagazine');
    const complaintType = getInputValue('editorialComplaintType');
    const complaintCategory = getInputValue('editorialComplaintCategory');
    const description = getInputValue('editorialComplaintDescription').trim();
    const edition = getInputValue('editorialComplaintEdition').trim();
    const followupCheckbox = getElementById('editorialComplaintFollowup');
    const followup = Boolean(followupCheckbox && followupCheckbox.checked);

    if (!magazine) {
        showToast(translateKey('forms.selectMagazine', {}, 'Selecteer een magazine'), 'error');
        return;
    }

    if (!description) {
        showToast(translateKey('forms.descriptionRequired', {}, 'Voer een beschrijving in'), 'error');
        return;
    }

    const request = beginServiceFormRequest(
        getElementById('editorialComplaintForm'), translateKey('serviceRequests.editorial', {}, 'Redactie-item registreren…')
    );
    if (!request) return;

    try {
        const typeLabels = {
            klacht: 'Klacht',
            opmerking: 'Opmerking',
            suggestie: 'Suggestie',
            compliment: 'Compliment'
        };

        const categoryLabels = {
            inhoud: 'Inhoud artikel',
            foto: 'Foto/afbeelding',
            fout: 'Fout in tekst',
            programma: 'TV/Radio programma',
            puzzel: 'Puzzel',
            advertentie: 'Advertentie',
            overig: 'Overig'
        };

        const { personsApiUrl } = getApiEndpoints();
        const apiClient = getApiClient();
        if (apiClient && typeof apiClient.post === 'function') {
            try {
                await apiClient.post(`${personsApiUrl}/${currentCustomer.id}/editorial-complaints`, {
                    magazine,
                    type: complaintType,
                    category: complaintCategory,
                    description,
                    edition,
                    followup
                });

                if (!request.isCurrent()) return;

                closeForm('editorialComplaintForm');
                showToast(
                    translateKey('editorial.registered', { typeLabel: typeLabels[complaintType] }, `${typeLabels[complaintType]} voor redactie geregistreerd!`),
                    'success'
                );
                await selectCustomer(currentCustomer.id);
                if (!request.isCurrent()) return;
            } catch (error) {
                if (!request.isCurrent()) return;
                showToast(error.message || translateKey('editorial.registerFailed', {}, 'Redactie-item registreren via backend mislukt'), 'error');
            }
            return;
        }

        let historyDescription = `${typeLabels[complaintType]} voor redactie ${magazine} - ${categoryLabels[complaintCategory]}. ${description}`;
        if (edition) {
            historyDescription += ` Editie: ${edition}.`;
        }
        if (followup) {
            historyDescription += ' Klant verwacht terugkoppeling.';
        }

        pushContactHistory(currentCustomer, {
            type: `Redactie ${typeLabels[complaintType]}`,
            description: historyDescription
        });

        saveCustomers();
        if (!request.isCurrent()) return;
        closeForm('editorialComplaintForm');
        showToast(
            translateKey('editorial.registered', { typeLabel: typeLabels[complaintType] }, `${typeLabels[complaintType]} voor redactie geregistreerd!`),
            'success'
        );

        refreshContactHistory();
    } finally {
        finishServiceFormRequest(request);
    }
}

export function editSubscription(subscriptionId) {
    const currentCustomer = readCurrentCustomer();
    if (!currentCustomer) {
        return;
    }

    const subscriptions = Array.isArray(currentCustomer.subscriptions) ? currentCustomer.subscriptions : [];
    const subscription = subscriptions.find((item) => item.id === subscriptionId);
    if (!subscription) {
        showToast(translateKey('subscription.notFound', {}, 'Abonnement niet gevonden'), 'error');
        return;
    }

    renderServiceFormContext(getElementById('editSubscriptionForm'), currentCustomer, subscription);
    if (resumeFormDraft(getElementById('editSubscriptionForm'), String(subscriptionId))) return;
    resetServiceFormFeedback(getElementById('editSubscriptionForm'));

    setInputValue('editSubId', subscriptionId);
    setInputValue('editSubMagazine', subscription.magazine);
    setInputValue('editSubDuration', subscription.duration || '1-jaar');
    setInputValue('editSubStartDate', subscription.startDate);
    setInputValue('editSubStatus', subscription.status || 'active');

    showElement('editSubscriptionForm', 'flex');
}

export async function saveSubscriptionEdit(event) {
    if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
    }

    const currentCustomer = readCurrentCustomer();
    if (!currentCustomer) {
        return;
    }

    const subscriptionId = parseNumericValue(getInputValue('editSubId'));
    if (subscriptionId === null) {
        return;
    }

    const subscriptions = Array.isArray(currentCustomer.subscriptions) ? currentCustomer.subscriptions : [];
    const subscription = subscriptions.find((item) => item.id === subscriptionId);
    if (!subscription) {
        showToast(translateKey('subscription.notFound', {}, 'Abonnement niet gevonden'), 'error');
        return;
    }

    const updates = {
        magazine: getInputValue('editSubMagazine'),
        duration: getInputValue('editSubDuration'),
        startDate: getInputValue('editSubStartDate'),
        status: getInputValue('editSubStatus')
    };

    const previousValues = {
        magazine: subscription.magazine,
        duration: subscription.duration,
        status: subscription.status
    };

    const changeDescriptions = getSubscriptionChanges(previousValues, updates);
    const descriptionText = changeDescriptions.length > 0 ? changeDescriptions.join('. ') : 'Geen wijzigingen gedetecteerd';

    const request = beginServiceFormRequest(
        getElementById('editSubscriptionForm'), translateKey('serviceRequests.saving', {}, 'Wijzigingen opslaan…')
    );
    if (!request) return;

    try {
        const { personsApiUrl, subscriptionsApiUrl } = getApiEndpoints();
        const apiClient = getApiClient();
        if (apiClient && typeof apiClient.patch === 'function' && typeof apiClient.post === 'function') {
            try {
                const saved = await apiClient.patch(`${subscriptionsApiUrl}/${currentCustomer.id}/${subscriptionId}`, updates);
                if (!saved.provisional) await apiClient.post(`${personsApiUrl}/${currentCustomer.id}/contact-history`, {
                    type: 'Abonnement gewijzigd',
                    description: `Abonnement bewerkt. ${descriptionText}.`
                });

                if (!request.isCurrent()) return;

                closeForm('editSubscriptionForm');
                showToast(translateKey('subscription.updated', {}, 'Abonnement succesvol bijgewerkt!'), 'success');
                await selectCustomer(currentCustomer.id);
                if (!request.isCurrent()) return;
            } catch (error) {
                if (!request.isCurrent()) return;
                showToast(error.message || translateKey('subscription.updateFailed', {}, 'Abonnement bijwerken via backend mislukt'), 'error');
            }
            return;
        }

        subscription.magazine = updates.magazine;
        subscription.duration = updates.duration;
        subscription.startDate = updates.startDate;
        subscription.status = updates.status;

        pushContactHistory(currentCustomer, {
            type: 'Abonnement gewijzigd',
            description: `Abonnement bewerkt. ${descriptionText}.`
        });

        saveCustomers();
        if (!request.isCurrent()) return;
        closeForm('editSubscriptionForm');
        showToast(translateKey('subscription.updated', {}, 'Abonnement succesvol bijgewerkt!'), 'success');
        await selectCustomer(currentCustomer.id);
        if (!request.isCurrent()) return;
    } finally {
        finishServiceFormRequest(request);
    }
}

function installLegacyCompatibilityExports() {
    if (compatibilityExportsInstalled) {
        return;
    }

    const globalScope = getGlobalScope();
    if (!globalScope) {
        return;
    }

    globalScope.kiwiSubscriptionStartDates = { restore: (offer) => getSubscriptionStartDates()?.restore(offer) };
    globalScope.showNewSubscription = showNewSubscription;
    globalScope.createSubscription = createSubscription;
    globalScope.getSubscriptionRequesterMetaLine = getSubscriptionRequesterMetaLine;
    globalScope.editCustomer = editCustomer;
    globalScope.saveCustomerEdit = saveCustomerEdit;
    globalScope.showResendMagazine = showResendMagazine;
    globalScope.resendMagazine = resendMagazine;
    globalScope.showEditorialComplaintForm = showEditorialComplaintForm;
    globalScope.submitEditorialComplaint = submitEditorialComplaint;
    globalScope.editSubscription = editSubscription;
    globalScope.saveSubscriptionEdit = saveSubscriptionEdit;

    compatibilityExportsInstalled = true;
}

export function registerSubscriptionWorkflowSlice(actionRouter) {
    initializeSessionOutbox();
    if (!actionRouter || typeof actionRouter.registerMany !== 'function') {
        return;
    }

    installLegacyCompatibilityExports();

    actionRouter.registerMany({
        'show-new-subscription': () => {
            showNewSubscription();
        },
        'create-subscription': (_payload, context) => {
            void createSubscription(context.event);
        },
        'toggle-subscription-queue-info': () => {
            toggleSubscriptionQueueInfo();
        },
        'edit-customer': () => {
            editCustomer();
        },
        'save-customer-edit': (_payload, context) => {
            void saveCustomerEdit(context.event);
        },
        'show-resend-magazine': () => {
            showResendMagazine();
        },
        'resend-magazine': () => {
            void resendMagazine();
        },
        'show-editorial-complaint-form': () => {
            showEditorialComplaintForm();
        },
        'submit-editorial-complaint': () => {
            void submitEditorialComplaint();
        },
        'edit-subscription': (payload) => {
            const subscriptionId = parseNumericValue(payload.subId);
            if (subscriptionId === null) {
                return;
            }
            editSubscription(subscriptionId);
        },
        'save-subscription-edit': (_payload, context) => {
            void saveSubscriptionEdit(context.event);
        }
    });
}

export const __subscriptionWorkflowTestUtils = {
    getSelectedWerfsleutelSelections,
    getSubscriptionChanges,
    getSubscriptionDurationDescription,
    mutationOutcomeIsAmbiguous,
    reconcileSubscriptionMutation,
    setSubscriptionQueueExpanded,
    toggleSubscriptionQueueInfo,
    renderSubscriptionQueueItems
};
