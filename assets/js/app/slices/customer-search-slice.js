import { escapeText } from '../interface-icons.js';
import { interfaceIcon, iconLabel } from '../interface-icons.js';
import { getGlobalScope } from '../services.js';
import { NAME_INSERTION_PREFIXES } from '../subscription-shared-helpers.js';

const searchState = {
    results: [],
    currentPage: 1,
    itemsPerPage: 20,
    sortBy: 'name',
    queryDisplayFilters: null,
    generation: 0,
    requestVersion: 0,
    requestController: null
};

const SUBSCRIPTION_SUMMARY_BATCH_SIZE = 20;

const MANDANT_BADGE_CONFIG_BY_KEY = {
    AVROTROS: {
        brandLabel: 'AVROTROS',
        assetKey: 'avrotrosLogo',
        fallbackPath: 'assets/img/avrotros-logo.svg'
    },
    HMC: {
        brandLabel: 'AVROTROS',
        assetKey: 'avrotrosLogo',
        fallbackPath: 'assets/img/avrotros-logo.svg'
    },
    KRONCRV: {
        brandLabel: 'KRO-NCRV',
        assetKey: 'kroncrvLogo',
        fallbackPath: 'assets/img/kroncrv-logo.svg'
    }
};

const CUSTOMER_SEARCH_MANDANT_OPTIONS = [
    { value: 'KRONCRV', label: 'KRO-NCRV' },
    { value: 'AVROTROS', label: 'AVROTROS' },
    { value: 'HMC', label: 'TROS' },
    { value: 'BINDINC TITELS', label: 'BINDINC TITELS' }
];

let compatibilityExportsInstalled = false;
const searchHistoryDocument = globalThis.performance.timeOrigin;
let detailHistoryEntry = 0;
let historyCustomer = null;

function joinBasePath(basePath, relativePath) {
    const normalizedBasePath = String(basePath || '').replace(/\/+$/, '');
    const normalizedRelativePath = String(relativePath || '').replace(/^\/+/, '');

    if (!normalizedRelativePath) {
        return normalizedBasePath || '/';
    }

    if (!normalizedBasePath) {
        return `/${normalizedRelativePath}`;
    }

    return `${normalizedBasePath}/${normalizedRelativePath}`;
}

function normalizeMandantKey(value) {
    return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function resolveMandantBadgeConfig(mandant) {
    const normalizedMandantKey = normalizeMandantKey(mandant);
    if (!normalizedMandantKey) {
        return null;
    }

    const badgeConfig = MANDANT_BADGE_CONFIG_BY_KEY[normalizedMandantKey];
    if (!badgeConfig) {
        return null;
    }

    const globalScope = getGlobalScope();
    const mappedAssetPaths = globalScope && typeof globalScope.kiwiAssetPaths === 'object'
        ? globalScope.kiwiAssetPaths
        : null;
    const mappedAssetUrl = mappedAssetPaths && typeof mappedAssetPaths[badgeConfig.assetKey] === 'string'
        ? mappedAssetPaths[badgeConfig.assetKey].trim()
        : '';
    const basePath = globalScope && typeof globalScope.kiwiBasePath === 'string'
        ? globalScope.kiwiBasePath
        : '';

    return {
        brandLabel: badgeConfig.brandLabel,
        assetUrl: mappedAssetUrl || joinBasePath(basePath, badgeConfig.fallbackPath)
    };
}

function resolveCustomerBadgeMandant(customer) {
    const divisionId = normalizeMandantKey(customer.divisionId);
    if (divisionId && MANDANT_BADGE_CONFIG_BY_KEY[divisionId]) {
        return divisionId;
    }

    return normalizeMandantKey(customer.mandant);
}

function buildMandantBadgeMarkup(customer) {
    const badgeConfig = resolveMandantBadgeConfig(resolveCustomerBadgeMandant(customer));
    if (!badgeConfig) {
        return '';
    }

    return `
        <span class="mandant-logo-badge mandant-logo-badge--compact" title="${badgeConfig.brandLabel}" aria-label="${badgeConfig.brandLabel}">
            <img src="${badgeConfig.assetUrl}" alt="${badgeConfig.brandLabel}">
        </span>
    `;
}

function getLegacySearchBridge() {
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

function readLegacyCustomers() {
    const bridge = getLegacySearchBridge();
    if (!bridge || typeof bridge.getCustomers !== 'function') {
        return [];
    }

    const customers = bridge.getCustomers();
    return Array.isArray(customers) ? customers : [];
}

function readLegacyCurrentCustomer() {
    const bridge = getLegacySearchBridge();
    if (!bridge || typeof bridge.getCurrentCustomer !== 'function') {
        return null;
    }

    return bridge.getCurrentCustomer() || null;
}

function writeLegacyCurrentCustomer(customer) {
    const bridge = getLegacySearchBridge();
    if (!bridge || typeof bridge.setCurrentCustomer !== 'function') {
        return;
    }

    bridge.setCurrentCustomer(customer);
}

function readLegacyCallSession() {
    const bridge = getLegacySearchBridge();
    if (!bridge || typeof bridge.getCallSession !== 'function') {
        return null;
    }

    const callSession = bridge.getCallSession();
    return callSession && typeof callSession === 'object' ? callSession : null;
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
        console.error(message);
        return;
    }

    globalScope.showToast(message, type);
}

function normalizePhone(value = '') {
    return String(value || '').replace(/\D/g, '');
}

function getElementValueById(elementId) {
    if (typeof document === 'undefined') {
        return '';
    }

    const input = document.getElementById(elementId);
    if (!input || typeof input.value !== 'string') {
        return '';
    }

    return input.value;
}

function getSelectedValuesByName(fieldName) {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') {
        return [];
    }

    return Array.from(document.querySelectorAll(`input[name="${fieldName}"]:checked`))
        .map((input) => String(input.value || '').trim())
        .filter(Boolean);
}

function setElementDisplay(element, displayValue) {
    if (!element || !element.style) {
        return;
    }

    element.style.display = displayValue;
}

function getSearchFilters() {
    const postalCode = getElementValueById('searchPostalCode').toUpperCase().trim();
    const houseNumber = getElementValueById('searchHouseNumber').trim();
    const name = getElementValueById('searchName').toLowerCase().trim();
    const customerNumber = getElementValueById('searchCustomerNumber').trim();
    const email = getElementValueById('searchEmail').toLowerCase().trim();
    const iban = getElementValueById('searchIban').toUpperCase().replace(/\s/g, '');
    const birthDate = getElementValueById('searchBirthDate').trim();
    const phone = normalizePhone(getElementValueById('searchPhone'));
    const mandants = getSelectedValuesByName('searchMandants');

    return {
        postalCode,
        houseNumber,
        name,
        customerNumber,
        email,
        iban,
        birthDate,
        phone,
        mandants
    };
}

function matchesCustomerName(customer, nameQuery) {
    if (!nameQuery) {
        return true;
    }

    const firstName = String(customer.firstName || '').trim();
    const middleName = String(customer.middleName || '').trim();
    const lastName = String(customer.lastName || '').trim();

    const nameCandidates = [
        firstName,
        lastName,
        `${firstName} ${lastName}`,
        middleName ? `${firstName} ${middleName} ${lastName}` : ''
    ]
        .filter(Boolean)
        .map((value) => value.toLowerCase());

    return nameCandidates.some((value) => value.includes(nameQuery));
}

function matchesCustomerPhone(customer, phoneQuery) {
    if (!phoneQuery) {
        return true;
    }

    const customerPhone = normalizePhone(customer.phone || '');
    return customerPhone.includes(phoneQuery);
}

function matchesCustomerEmail(customer, emailQuery) {
    if (!emailQuery) {
        return true;
    }

    const customerEmail = String(customer.email || '').toLowerCase();
    return customerEmail.includes(emailQuery);
}

function matchesCustomerNumber(customer, customerNumberQuery) {
    if (!customerNumberQuery) {
        return true;
    }

    const reference = buildCustomerSearchReference(customer);
    return String(reference || '').toLowerCase().includes(customerNumberQuery.toLowerCase());
}

function matchesCustomerIban(customer, ibanQuery) {
    if (!ibanQuery) {
        return true;
    }

    const customerIban = String(customer.iban || '').toUpperCase().replace(/\s/g, '');
    return customerIban.includes(ibanQuery);
}

function matchesCustomerBirthDate(customer, birthDateQuery) {
    if (!birthDateQuery) {
        return true;
    }

    return String(customer.birthday || customer.birthDate || '') === birthDateQuery;
}

function matchesCustomerMandants(customer, mandants) {
    if (!Array.isArray(mandants) || mandants.length === 0) {
        return true;
    }

    const normalizedMandants = mandants.map((mandant) => normalizeMandantKey(mandant));
    const customerMandant = normalizeMandantKey(customer.mandant);
    const customerDivisionId = normalizeMandantKey(customer.divisionId);

    return normalizedMandants.includes(customerMandant) || normalizedMandants.includes(customerDivisionId);
}

function readSearchDisplayFilters() {
    const postalCode = getElementValueById('searchPostalCode').trim();
    const houseNumber = getElementValueById('searchHouseNumber').trim();
    const name = getElementValueById('searchName').trim();
    const customerNumber = getElementValueById('searchCustomerNumber').trim();
    const email = getElementValueById('searchEmail').trim();
    const iban = getElementValueById('searchIban').trim();
    const birthDate = getElementValueById('searchBirthDate').trim();
    const phone = getElementValueById('searchPhone').trim();
    const mandants = getSelectedValuesByName('searchMandants');

    return { postalCode, houseNumber, name, customerNumber, email, iban, birthDate, phone, mandants };
}

function buildSearchQueryLabel(filters = readSearchDisplayFilters()) {
    const { postalCode, houseNumber, name, customerNumber, email, iban, birthDate, phone, mandants } = filters;

    const labelParts = [];

    if (postalCode || houseNumber) {
        labelParts.push([postalCode, houseNumber].filter(Boolean).join(' '));
    }

    if (name) {
        labelParts.push(translateKey('search.nameFilterLabel', { name }, `Naam: ${name}`));
    }
    if (customerNumber) {
        labelParts.push(translateKey('search.customerNumberFilterLabel', { customerNumber }, `Klantnummer: ${customerNumber}`));
    }
    if (email) {
        labelParts.push(translateKey('search.emailFilterLabel', { email }, `E-mail: ${email}`));
    }
    if (iban) {
        labelParts.push(translateKey('search.ibanFilterLabel', { iban }, `IBAN: ${iban}`));
    }
    if (birthDate) {
        labelParts.push(translateKey('search.birthDateFilterLabel', { birthDate }, `Geboortedatum: ${birthDate}`));
    }
    if (phone) {
        labelParts.push(translateKey('search.phoneFilterLabel', { phone }, `Telefoon: ${phone}`));
    }
    if (mandants.length > 0) {
        const mandantLabels = CUSTOMER_SEARCH_MANDANT_OPTIONS
            .filter((option) => mandants.includes(option.value))
            .map((option) => option.label);

        labelParts.push(translateKey(
            'search.mandantFilterLabel',
            { mandants: mandantLabels.join(', ') },
            `Mandant: ${mandantLabels.join(', ')}`
        ));
    }

    if (labelParts.length === 0) {
        return translateKey('search.allCustomers', {}, 'alle klanten');
    }

    return labelParts.join(' • ');
}

function getWelcomeMessageMarkup() {
    return `
        <div class="empty-state">
            <span class="empty-icon">${interfaceIcon('person')}</span>
            <h2>${translateKey('welcome.title', {}, 'Welkom bij Klantenservice')}</h2>
            <p>${translateKey('welcome.description', {}, 'Zoek een klant of start een nieuwe actie')}</p>
        </div>
    `;
}

function getSearchEmptyStateMarkup() {
    return `
        <div class="empty-state">
            <span class="empty-icon">${interfaceIcon('search')}</span>
            <h2>${translateKey('search.noneFoundTitle', {}, 'Geen klanten gevonden')}</h2>
            <p>${translateKey('search.noneFoundDescription', {}, 'Pas je zoekcriteria aan en probeer opnieuw')}</p>
        </div>
    `;
}

export function setAdditionalFiltersOpen(isOpen) {
    if (typeof document === 'undefined') {
        return;
    }

    const panel = document.getElementById('additionalFiltersPanel');
    const toggle = document.getElementById('additionalFiltersToggle');

    if (!panel || !toggle) {
        return;
    }

    if (isOpen) {
        panel.classList.add('is-open');
        setElementDisplay(panel, 'grid');
    } else {
        panel.classList.remove('is-open');
        setElementDisplay(panel, 'none');
    }

    toggle.setAttribute('aria-expanded', String(isOpen));
}

export function toggleAdditionalFilters() {
    if (typeof document === 'undefined') {
        return;
    }

    const panel = document.getElementById('additionalFiltersPanel');
    if (!panel) {
        return;
    }

    const willOpen = !panel.classList.contains('is-open');
    setAdditionalFiltersOpen(willOpen);
}

function setSearchResults(results, queryDisplayFilters = readSearchDisplayFilters()) {
    historyCustomer = null;
    searchState.queryDisplayFilters = queryDisplayFilters;
    searchState.results = Array.isArray(results) ? results : [];
    searchState.currentPage = 1;
    searchState.sortBy = 'name';
    searchState.generation += 1;
}

function rememberCustomersInCache(customers) {
    const globalScope = getGlobalScope();
    if (!globalScope || typeof globalScope.upsertCustomerInCache !== 'function' || !Array.isArray(customers)) {
        return;
    }

    customers.forEach((customer) => {
        if (!customer || typeof customer !== 'object') {
            return;
        }

        globalScope.upsertCustomerInCache(customer);
    });
}

function buildSearchParams(filters) {
    const query = new URLSearchParams();

    if (filters.postalCode) {
        query.set('postalCode', filters.postalCode);
    }
    if (filters.houseNumber) {
        query.set('houseNumber', filters.houseNumber);
    }
    if (filters.name) {
        query.set('name', filters.name);
    }
    if (filters.customerNumber) {
        query.set('customerNumber', filters.customerNumber);
    }
    if (filters.email) {
        query.set('email', filters.email);
    }
    if (filters.iban) {
        query.set('iban', filters.iban);
    }
    if (filters.birthDate) {
        query.set('birthDate', filters.birthDate);
    }
    if (filters.phone) {
        query.set('phone', filters.phone);
    }
    if (Array.isArray(filters.mandants) && filters.mandants.length > 0) {
        query.set('mandants', filters.mandants.join(','));
    }

    query.set('sortBy', searchState.sortBy || 'name');
    query.set('page', '1');
    query.set('pageSize', '200');

    return query;
}

function filterCustomersLocally(customers, filters) {
    return customers.filter((customer) => {
        const matchPostal = !filters.postalCode || String(customer.postalCode || '') === filters.postalCode;
        const matchHouse = !filters.houseNumber || String(customer.houseNumber || '') === filters.houseNumber;
        const matchName = matchesCustomerName(customer, filters.name);
        const matchCustomerNumber = matchesCustomerNumber(customer, filters.customerNumber);
        const matchEmail = matchesCustomerEmail(customer, filters.email);
        const matchIban = matchesCustomerIban(customer, filters.iban);
        const matchBirthDate = matchesCustomerBirthDate(customer, filters.birthDate);
        const matchPhone = matchesCustomerPhone(customer, filters.phone);
        const matchMandants = matchesCustomerMandants(customer, filters.mandants);

        return matchPostal
            && matchHouse
            && matchName
            && matchCustomerNumber
            && matchEmail
            && matchIban
            && matchBirthDate
            && matchPhone
            && matchMandants;
    });
}

export async function searchCustomer() {
    const filters = getSearchFilters();
    const queryDisplayFilters = readSearchDisplayFilters();
    const globalScope = getGlobalScope();
    searchState.requestVersion += 1;
    const requestVersion = searchState.requestVersion;
    if (searchState.requestController && typeof searchState.requestController.abort === 'function') {
        searchState.requestController.abort();
    }
    searchState.requestController = typeof AbortController === 'function'
        ? new AbortController()
        : null;
    let results = [];

    if (globalScope && globalScope.kiwiApi && typeof globalScope.kiwiApi.get === 'function') {
        const query = buildSearchParams(filters);

        try {
            const payload = await globalScope.kiwiApi.get(`/api/v1/persons?${query.toString()}`, {
                signal: searchState.requestController ? searchState.requestController.signal : undefined
            });
            if (requestVersion !== searchState.requestVersion) {
                return;
            }
            results = Array.isArray(payload && payload.items) ? payload.items : [];
            rememberCustomersInCache(results);
        } catch (error) {
            if (error && error.name === 'AbortError') {
                return;
            }
            console.error('Kon klanten niet zoeken via API', error);
            showToast(translateKey('search.backendFailed', {}, 'Zoeken via backend mislukt'), 'error');
            return;
        }
    } else {
        const customers = readLegacyCustomers();
        results = filterCustomersLocally(customers, filters);
    }

    if (requestVersion !== searchState.requestVersion) {
        return;
    }
    searchState.requestController = null;
    setSearchResults(results, queryDisplayFilters);
    sortResultsData();
    displayPaginatedResults();
}

export function handleSearchKeyPress(event) {
    if (!event) {
        return;
    }

    const pressedEnter = event.key === 'Enter' || event.keyCode === 13;
    if (!pressedEnter) {
        return;
    }

    if (typeof event.preventDefault === 'function') {
        event.preventDefault();
    }

    void searchCustomer();
}

function getCustomerInitials(customer) {
    const providedInitials = String(customer.initials || '').trim();
    if (providedInitials) {
        return providedInitials;
    }

    const firstName = String(customer.firstName || '').replace(/\./g, ' ').trim();
    if (!firstName) {
        return '';
    }

    const initials = firstName
        .split(/[\s-]+/)
        .filter(Boolean)
        .map((part) => part[0].toUpperCase())
        .join('.');

    return initials ? `${initials}.` : '';
}

function splitLastNameComponents(customer) {
    let lastName = String(customer.lastName || '').trim();
    let insertion = String(customer.middleName || '').trim();

    if (!insertion && lastName.includes(' ')) {
        const normalizedLastName = lastName.toLowerCase();
        const matchedPrefix = NAME_INSERTION_PREFIXES.find((prefix) => normalizedLastName.startsWith(`${prefix} `));

        if (matchedPrefix) {
            insertion = lastName.substring(0, matchedPrefix.length);
            const lastNameRemainder = lastName.substring(matchedPrefix.length).trim();
            if (lastNameRemainder) {
                lastName = lastNameRemainder;
            } else {
                insertion = String(customer.middleName || '').trim();
            }
        }
    }

    return {
        lastName,
        insertion
    };
}

function formatLastNameSection(customer) {
    const { lastName, insertion } = splitLastNameComponents(customer);

    if (!lastName && !insertion) {
        return '';
    }

    if (!lastName) {
        return insertion;
    }

    return insertion
        ? `<span class="last-name">${lastName}</span>, ${insertion}`
        : `<span class="last-name">${lastName}</span>`;
}

function getCustomerSubscriptions(customer) {
    return Array.isArray(customer.subscriptions) ? customer.subscriptions : [];
}

function buildSubscriptionBadges(customer) {
    const usesSubscriptionApi = String(customer.sourceSystem || '').trim() === 'subscription-api';
    if (usesSubscriptionApi) {
        return buildSubscriptionApiBadges(customer.subscriptionSummary);
    }

    const subscriptions = getCustomerSubscriptions(customer);
    const activeSubscriptions = subscriptions.filter((subscription) => subscription.status === 'active');
    const inactiveSubscriptions = subscriptions.filter((subscription) => subscription.status !== 'active');

    if (activeSubscriptions.length > 0) {
        return activeSubscriptions
            .map((subscription) => `<span class="subscription-badge active">${subscription.magazine}</span>`)
            .join('');
    }

    if (inactiveSubscriptions.length > 0) {
        return `<span class="subscription-badge inactive">${inactiveSubscriptions[0].magazine} (beëindigd)</span>`;
    }

    return buildSubscriptionStatusText(translateKey('search.subscriptionNoneActive', {}, 'Geen actief'));
}

function buildSubscriptionApiBadges(summary) {
    if (!summary || summary.state === 'loading') {
        return buildSubscriptionStatusText(
            translateKey('search.subscriptionStatusLoading', {}, 'Abonnementstatus laden…')
        );
    }

    if (summary.state !== 'loaded') {
        return buildSubscriptionStatusText(
            translateKey('search.subscriptionStatusUnavailable', {}, 'Status niet beschikbaar')
        );
    }

    const activeSubscriptions = Array.isArray(summary.activeSubscriptions)
        ? summary.activeSubscriptions
        : [];
    if (activeSubscriptions.length > 0) {
        return activeSubscriptions
            .map((subscription) => `<span class="subscription-badge active">${subscription.magazine}</span>`)
            .join('');
    }

    const inactiveMagazine = String(summary.inactiveSubscription?.magazine || '').trim();
    if (inactiveMagazine) {
        const endedLabel = translateKey('search.subscriptionEnded', {}, 'beëindigd');
        return `<span class="subscription-badge inactive">${inactiveMagazine} (${endedLabel})</span>`;
    }

    return buildSubscriptionStatusText(translateKey('search.subscriptionNoneActive', {}, 'Geen actief'));
}

function buildSubscriptionStatusText(text) {
    return `<span class="customer-search-secondary">${text}</span>`;
}

function buildCustomerSearchReference(customer) {
    const referenceCandidates = [
        customer && customer.personId,
        customer && customer.personNumber,
        customer && customer.id
    ];

    for (const candidate of referenceCandidates) {
        const normalizedCandidate = String(candidate || '').trim();
        if (normalizedCandidate) {
            return normalizedCandidate;
        }
    }

    return '-';
}

function shouldShowIdentifyButton() {
    const callSession = readLegacyCallSession();
    return Boolean(callSession && callSession.active && callSession.callerType === 'anonymous');
}

export function selectedSearchResult(id, credentialKey) {
    return searchState.results.find(customer => String(customer.id) === String(id) && (customer.credentialKey || '') === credentialKey);
}

function renderCustomerRow(customer) {
    const sourceAttribute = 'data-arg-credential-key="' + escapeText(customer.credentialKey || '') + '"';
    const lastNameSection = formatLastNameSection(customer) || '-';
    const mandantBadgeMarkup = buildMandantBadgeMarkup(customer);
    const initials = getCustomerInitials(customer) || '-';
    const subscriptionBadges = buildSubscriptionBadges(customer);
    const customerReference = buildCustomerSearchReference(customer);
    const showIdentifyButton = shouldShowIdentifyButton();
    const currentCustomer = readLegacyCurrentCustomer();
    const sameSource = String(currentCustomer?.credentialKey || '').trim() === String(customer.credentialKey || '').trim();
    const selected = currentCustomer && String(currentCustomer.id) === String(customer.id) && sameSource;
    const viewActionLabel = translateKey('search.viewAction', {}, 'Bekijken');

    return `
        <tr class="result-row${selected ? ' is-selected' : ''}"${selected ? ' aria-current="true"' : ''} data-action="select-customer" ${sourceAttribute} data-arg-customer-id="${customer.id}">
            <td class="result-row-lastname" data-feedback-sensitive="name">${lastNameSection}${mandantBadgeMarkup}</td>
            <td class="result-row-initials">
                <div class="result-initials-content"><span class="initials-value" data-feedback-sensitive="name">${initials}</span></div>
            </td>
            <td class="result-row-address" data-feedback-sensitive="address">
                <span>${customer.address}</span><br>
                <span>${customer.postalCode} ${customer.city}</span>
            </td>
            <td class="result-row-subscriptions"><div class="result-subscriptions-content">${subscriptionBadges}</div></td>
            <td class="result-row-subscriber-number" data-feedback-sensitive="id">${customerReference}</td>
            <td class="result-row-actions">
                <div class="result-actions-content">
                    <button class="btn btn-small btn-secondary" type="button" data-action="select-customer" ${sourceAttribute} data-arg-customer-id="${customer.id}" data-action-stop-propagation="true">
                        ${viewActionLabel}
                    </button>
                    ${showIdentifyButton ? `
                        <button class="btn btn-small btn-primary btn-identify-caller"
                                type="button"
                                data-action="call-session.identify-caller"
                                data-arg-customer-id="${customer.id}"
                                data-action-stop-propagation="true">
                            ${iconLabel('person', translateKey('calls.identifyAction', {}, 'Identificeer'), 'calls.identifyAction')}
                        </button>
                    ` : ''}
                </div>
            </td>
        </tr>
    `;
}

function getPageNumbers(currentPage, totalPages) {
    const pages = [];
    const maxVisiblePages = 7;

    if (totalPages <= maxVisiblePages) {
        for (let pageIndex = 1; pageIndex <= totalPages; pageIndex += 1) {
            pages.push(pageIndex);
        }
        return pages;
    }

    pages.push(1);

    let rangeStart = Math.max(2, currentPage - 1);
    let rangeEnd = Math.min(totalPages - 1, currentPage + 1);

    if (currentPage <= 3) {
        rangeEnd = Math.min(5, totalPages - 1);
    }
    if (currentPage >= totalPages - 2) {
        rangeStart = Math.max(2, totalPages - 4);
    }

    if (rangeStart > 2) {
        pages.push('...');
    }

    for (let pageIndex = rangeStart; pageIndex <= rangeEnd; pageIndex += 1) {
        pages.push(pageIndex);
    }

    if (rangeEnd < totalPages - 1) {
        pages.push('...');
    }

    pages.push(totalPages);
    return pages;
}

function renderPagination() {
    if (typeof document === 'undefined') {
        return;
    }

    const pagination = document.getElementById('pagination');
    if (!pagination) {
        return;
    }

    const totalPages = Math.ceil(searchState.results.length / searchState.itemsPerPage);
    if (totalPages <= 1) {
        pagination.innerHTML = '';
        return;
    }

    const { currentPage } = searchState;
    let html = '';

    html += `<button class="page-btn" type="button" data-action="go-to-page" data-arg-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''}>
        ← Vorige
    </button>`;

    const pageNumbers = getPageNumbers(currentPage, totalPages);
    pageNumbers.forEach((pageNumber) => {
        if (pageNumber === '...') {
            html += '<span class="page-ellipsis">...</span>';
            return;
        }

        const activeClass = pageNumber === currentPage ? 'active' : '';
        html += `<button class="page-btn ${activeClass}"${pageNumber === currentPage ? ' aria-current="page"' : ''} type="button" data-action="go-to-page" data-arg-page="${pageNumber}">${pageNumber}</button>`;
    });

    html += `<button class="page-btn" type="button" data-action="go-to-page" data-arg-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''}>
        Volgende →
    </button>`;

    pagination.innerHTML = html;
}

export function refreshSearchResultLabels() {
    if (typeof document === 'undefined' || !searchState.queryDisplayFilters) return;
    const resultCount = document.getElementById('resultCount');
    const resultsTitle = document.getElementById('resultsTitle');
    const resultsRange = document.getElementById('resultsRange');
    const { results, currentPage, itemsPerPage } = searchState;
    const pageStartIndex = (currentPage - 1) * itemsPerPage;
    const pageEndIndex = pageStartIndex + itemsPerPage;
    if (resultCount) resultCount.textContent = String(results.length);
    const countLabel = document.getElementById('resultCountLabel');
    if (countLabel) {
        const singular = results.length === 1;
        const labelKey = singular ? 'search.resultSummaryOne' : 'search.resultSummaryMany';
        countLabel.setAttribute('data-i18n', labelKey);
        countLabel.textContent = translateKey(labelKey, {}, singular ? 'klant gevonden' : 'klanten gevonden');
    }
    const searchQueryLabel = buildSearchQueryLabel(searchState.queryDisplayFilters);
    if (resultsTitle) {
        resultsTitle.textContent = translateKey(
            'search.resultsTitle',
            { query: searchQueryLabel },
            `Zoekresultaten: "${searchQueryLabel}"`
        );
    }
    if (resultsRange) {
        const visibleStart = results.length ? pageStartIndex + 1 : 0;
        const visibleEnd = Math.min(pageEndIndex, results.length);
        resultsRange.textContent = translateKey(
            'search.resultsRange',
            { start: visibleStart, end: visibleEnd, total: results.length },
            `Toont ${visibleStart}-${visibleEnd} van ${results.length}`
        );
    }
}

export function displayPaginatedResults() {
    if (typeof document === 'undefined') {
        return;
    }

    const searchSummary = document.getElementById('searchSummary');
    const resultCount = document.getElementById('resultCount');
    const searchResultsView = document.getElementById('searchResultsView');
    const welcomeMessage = document.getElementById('welcomeMessage');
    const customerDetail = document.getElementById('customerDetail');
    const resultsTitle = document.getElementById('resultsTitle');
    const resultsRange = document.getElementById('resultsRange');
    const paginatedResults = document.getElementById('paginatedResults');

    if (
        !searchSummary
        || !resultCount
        || !searchResultsView
        || !welcomeMessage
        || !customerDetail
        || !resultsTitle
        || !resultsRange
        || !paginatedResults
    ) {
        return;
    }

    const { results, currentPage, itemsPerPage } = searchState;

    refreshSearchResultLabels();
    setElementDisplay(searchSummary, results.length > 0 ? 'block' : 'none');

    if (results.length === 0) {
        setElementDisplay(searchResultsView, 'none');
        setElementDisplay(customerDetail, 'none');
        setElementDisplay(welcomeMessage, 'flex');
        welcomeMessage.innerHTML = getSearchEmptyStateMarkup();
        return;
    }

    const pageStartIndex = (currentPage - 1) * itemsPerPage;
    const pageEndIndex = pageStartIndex + itemsPerPage;
    const pageResults = results.slice(pageStartIndex, pageEndIndex);

    paginatedResults.innerHTML = pageResults.map((customer) => renderCustomerRow(customer)).join('');

    setElementDisplay(welcomeMessage, 'none');
    setElementDisplay(customerDetail, 'none');
    setElementDisplay(searchResultsView, 'block');

    renderPagination();
    void loadVisibleSubscriptionSummaries(searchState.generation);

    const summaryHasFocus = searchSummary.contains(document.activeElement);
    if (!summaryHasFocus && typeof searchResultsView.scrollIntoView === 'function') {
        searchResultsView.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

export function goToPage(page) {
    const targetPage = Number(page);
    if (!Number.isFinite(targetPage)) {
        return;
    }

    const totalPages = Math.ceil(searchState.results.length / searchState.itemsPerPage);
    if (targetPage < 1 || targetPage > totalPages) {
        return;
    }

    searchState.currentPage = targetPage;
    displayPaginatedResults();
}

export function getSearchGeneration() {
    return searchState.generation;
}

export function recordSearchResultDetail(customer) {
    const history = getGlobalScope()?.history;
    if (!history || !searchState.results.length) {
        return;
    }

    const currentEntry = history.state?.kiwiCustomerSearch;
    const generation = searchState.generation;
    detailHistoryEntry += 1;
    historyCustomer = customer;
    const detail = { document: searchHistoryDocument, generation, detail: detailHistoryEntry };
    // A search started from a detail can reuse its existing results/detail pair.
    if (currentEntry?.document === searchHistoryDocument && currentEntry.detail) {
        history.replaceState({ ...history.state, kiwiCustomerSearch: detail }, '');
        return;
    }

    history.replaceState({ ...history.state, kiwiCustomerSearch: { document: searchHistoryDocument } }, '');
    history.pushState({ ...history.state, kiwiCustomerSearch: detail }, '');
}

function showPreservedResults() {
    if (!searchState.results.length) {
        return;
    }

    if (!searchResultsAreVisible()) {
        displayPaginatedResults();
        document.getElementById('resultsTitle')?.focus({ preventScroll: true });
    }
    document.getElementById('searchResultsView')?.scrollIntoView?.({ block: 'start' });
}

function restoreSearchHistory(event) {
    const entry = event.state?.kiwiCustomerSearch;
    if (entry?.document !== searchHistoryDocument || !searchState.results.length) {
        return;
    }

    if (entry.generation !== searchState.generation || entry.detail !== detailHistoryEntry
        || historyCustomer !== readLegacyCurrentCustomer()) {
        showPreservedResults();
        return;
    }

    setElementDisplay(document.getElementById('searchResultsView'), 'none');
    setElementDisplay(document.getElementById('customerDetail'), 'block');
    document.getElementById('customerName')?.focus({ preventScroll: true });
}

export function scrollToResults() {
    if (typeof document === 'undefined') {
        return;
    }

    const history = getGlobalScope()?.history;
    const entry = history?.state?.kiwiCustomerSearch;
    if (entry?.document === searchHistoryDocument && entry.detail && !searchResultsAreVisible()) {
        history.back();
        return;
    }

    showPreservedResults();
}

function searchResultsAreVisible() {
    return typeof document !== 'undefined'
        && document.getElementById('searchResultsView')?.style.display === 'block';
}

function clearSearchInputValue(inputId) {
    if (typeof document === 'undefined') {
        return;
    }

    const input = document.getElementById(inputId);
    if (!input || typeof input.value !== 'string') {
        return;
    }

    input.value = '';
}

function resetSearchState() {
    if (searchState.requestController && typeof searchState.requestController.abort === 'function') {
        searchState.requestController.abort();
    }
    historyCustomer = null;
    searchState.results = [];
    searchState.queryDisplayFilters = null;
    searchState.currentPage = 1;
    searchState.sortBy = 'name';
    searchState.generation += 1;
    searchState.requestVersion += 1;
    searchState.requestController = null;
}

export function clearPrimaryCustomerSearchFields() {
    clearSearchInputValue('searchPostalCode');
    clearSearchInputValue('searchHouseNumber');
}

export function clearSearchResults() {
    if (typeof document === 'undefined') {
        return;
    }

    resetSearchState();

    const searchResultsView = document.getElementById('searchResultsView');
    const searchSummary = document.getElementById('searchSummary');
    const customerDetail = document.getElementById('customerDetail');
    const welcomeMessage = document.getElementById('welcomeMessage');

    if (!searchResultsView || !searchSummary || !customerDetail || !welcomeMessage) {
        return;
    }

    setElementDisplay(searchResultsView, 'none');
    setElementDisplay(searchSummary, 'none');

    clearSearchInputValue('searchName');
    clearSearchInputValue('searchPostalCode');
    clearSearchInputValue('searchHouseNumber');
    clearSearchInputValue('searchCustomerNumber');
    clearSearchInputValue('searchPhone');
    clearSearchInputValue('searchEmail');
    clearSearchInputValue('searchIban');
    clearSearchInputValue('searchBirthDate');

    if (typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('input[name="searchMandants"]:checked').forEach((input) => {
            input.checked = false;
        });
    }

    setAdditionalFiltersOpen(false);

    welcomeMessage.innerHTML = getWelcomeMessageMarkup();

    const currentCustomer = readLegacyCurrentCustomer();
    if (currentCustomer) {
        setElementDisplay(customerDetail, 'block');
        setElementDisplay(welcomeMessage, 'none');
    } else {
        setElementDisplay(customerDetail, 'none');
        setElementDisplay(welcomeMessage, 'flex');
    }

    const globalScope = getGlobalScope();
    if (globalScope && typeof globalScope.scrollTo === 'function') {
        globalScope.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

export function closeCustomerDetail() {
    if (typeof document === 'undefined') {
        return;
    }

    const globalScope = getGlobalScope();
    const customerWorkSession = globalScope ? globalScope.kiwiCustomerWorkSession : null;
    if (customerWorkSession && typeof customerWorkSession.endCustomerWorkSession === 'function') {
        void customerWorkSession.endCustomerWorkSession();
        return;
    }

    writeLegacyCurrentCustomer(null);
    resetSearchState();

    const customerDetail = document.getElementById('customerDetail');
    const searchResultsView = document.getElementById('searchResultsView');
    const searchSummary = document.getElementById('searchSummary');
    const welcomeMessage = document.getElementById('welcomeMessage');

    if (!customerDetail || !searchResultsView || !searchSummary || !welcomeMessage) {
        return;
    }

    setElementDisplay(customerDetail, 'none');
    setElementDisplay(searchResultsView, 'none');
    setElementDisplay(searchSummary, 'none');

    welcomeMessage.innerHTML = getWelcomeMessageMarkup();
    setElementDisplay(welcomeMessage, 'flex');

    if (globalScope && typeof globalScope.scrollTo === 'function') {
        globalScope.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

function getSubscriptionSummaryKey(personId, credentialKey) {
    return `${String(credentialKey || '').trim()}\u0000${String(personId || '').trim()}`;
}

function getSubscriptionSummaryRequest(customer) {
    const usesSubscriptionApi = String(customer?.sourceSystem || '').trim() === 'subscription-api';
    const personId = String(customer?.personId || customer?.id || '').trim();
    const credentialKey = String(customer?.credentialKey || '').trim();

    if (!usesSubscriptionApi || !personId || !credentialKey) {
        return null;
    }

    return { personId, credentialKey };
}

function getCustomersMissingSubscriptionSummary(customers) {
    return customers.filter((customer) => {
        const request = getSubscriptionSummaryRequest(customer);
        if (!request) {
            return false;
        }

        return !customer.subscriptionSummary;
    });
}

function applySubscriptionSummaries(customers, summaries) {
    const summariesByKey = new Map();
    for (const summary of summaries) {
        if (!summary || typeof summary !== 'object') {
            continue;
        }

        const key = getSubscriptionSummaryKey(summary.personId, summary.credentialKey);
        summariesByKey.set(key, summary);
    }

    for (const customer of customers) {
        const request = getSubscriptionSummaryRequest(customer);
        if (!request) {
            continue;
        }

        const key = getSubscriptionSummaryKey(request.personId, request.credentialKey);
        const summary = summariesByKey.get(key);
        if (summary) {
            customer.subscriptionSummary = summary;
        }
    }
}

function markSubscriptionSummaries(customers, state) {
    for (const customer of customers) {
        const request = getSubscriptionSummaryRequest(customer);
        if (!request) {
            continue;
        }

        customer.subscriptionSummary = {
            ...request,
            state,
            activeCount: null,
            activeSubscriptions: [],
            inactiveSubscription: null
        };
    }
}

async function loadSubscriptionSummaryBatch(customers, generation, renderAfterLoad = true) {
    const globalScope = getGlobalScope();
    const apiClient = globalScope?.kiwiApi;
    if (!apiClient || typeof apiClient.post !== 'function' || customers.length === 0) {
        return;
    }

    const persons = customers
        .map((customer) => getSubscriptionSummaryRequest(customer))
        .filter(Boolean);
    if (persons.length === 0) {
        return;
    }

    markSubscriptionSummaries(customers, 'loading');

    try {
        const payload = await apiClient.post('/api/v1/persons/subscription-summaries', { persons });
        if (generation !== searchState.generation) {
            return;
        }

        const summaries = Array.isArray(payload?.items) ? payload.items : [];
        applySubscriptionSummaries(customers, summaries);

        const unresolvedCustomers = customers.filter((customer) => customer.subscriptionSummary?.state === 'loading');
        markSubscriptionSummaries(unresolvedCustomers, 'unavailable');
    } catch (error) {
        if (generation !== searchState.generation) {
            return;
        }

        markSubscriptionSummaries(customers, 'unavailable');
        console.error('Kon abonnementstatussen niet laden via API', error);
    }

    if (renderAfterLoad && generation === searchState.generation && searchResultsAreVisible()) {
        displayPaginatedResults();
    }
}

async function loadVisibleSubscriptionSummaries(generation) {
    const pageStartIndex = (searchState.currentPage - 1) * searchState.itemsPerPage;
    const pageEndIndex = pageStartIndex + searchState.itemsPerPage;
    const visibleCustomers = searchState.results.slice(pageStartIndex, pageEndIndex);
    const missingCustomers = getCustomersMissingSubscriptionSummary(visibleCustomers);

    await loadSubscriptionSummaryBatch(missingCustomers, generation);
}

async function loadAllSubscriptionSummaries(generation) {
    const missingCustomers = searchState.results.filter((customer) => {
        const request = getSubscriptionSummaryRequest(customer);
        const state = customer.subscriptionSummary?.state;

        return request && state !== 'loaded' && state !== 'unavailable';
    });

    for (let index = 0; index < missingCustomers.length; index += SUBSCRIPTION_SUMMARY_BATCH_SIZE) {
        if (generation !== searchState.generation) {
            return;
        }

        const batch = missingCustomers.slice(index, index + SUBSCRIPTION_SUMMARY_BATCH_SIZE);
        await loadSubscriptionSummaryBatch(batch, generation, false);
    }
}

function getActiveSubscriptionSortCount(customer) {
    const request = getSubscriptionSummaryRequest(customer);
    if (request) {
        return customer.subscriptionSummary?.state === 'loaded'
            ? Number(customer.subscriptionSummary.activeCount || 0)
            : null;
    }

    return getCustomerSubscriptions(customer)
        .filter((subscription) => subscription.status === 'active')
        .length;
}

function compareCustomerNames(customerA, customerB) {
    const lastNameComparison = String(customerA.lastName || '').localeCompare(String(customerB.lastName || ''));
    if (lastNameComparison !== 0) {
        return lastNameComparison;
    }

    return String(customerA.firstName || '').localeCompare(String(customerB.firstName || ''));
}

function sortResultsList(results, sortBy) {
    results.sort((customerA, customerB) => {
        if (sortBy === 'name') {
            return compareCustomerNames(customerA, customerB);
        }

        if (sortBy === 'postal') {
            return String(customerA.postalCode || '').localeCompare(String(customerB.postalCode || ''));
        }

        if (sortBy === 'subscriptions') {
            const customerAActiveCount = getActiveSubscriptionSortCount(customerA);
            const customerBActiveCount = getActiveSubscriptionSortCount(customerB);

            if (customerAActiveCount === null && customerBActiveCount !== null) {
                return 1;
            }
            if (customerAActiveCount !== null && customerBActiveCount === null) {
                return -1;
            }

            if (customerAActiveCount !== customerBActiveCount) {
                return customerBActiveCount - customerAActiveCount;
            }

            return compareCustomerNames(customerA, customerB);
        }

        return 0;
    });
}

function sortResultsData() {
    sortResultsList(searchState.results, searchState.sortBy);
}

export async function sortResults(sortBy) {
    if (!sortBy) {
        return;
    }

    searchState.sortBy = sortBy;
    searchState.currentPage = 1;
    const generation = searchState.generation;

    if (sortBy === 'subscriptions') {
        await loadAllSubscriptionSummaries(generation);
        if (generation !== searchState.generation) {
            return;
        }
    }

    sortResultsData();
    if (searchResultsAreVisible()) {
        displayPaginatedResults();
    }
}

export function displaySearchResults(results) {
    setSearchResults(results);
    displayPaginatedResults();
}

function installLegacyCompatibilityExports() {
    if (compatibilityExportsInstalled) {
        return;
    }

    const globalScope = getGlobalScope();
    if (!globalScope) {
        return;
    }

    globalScope.setAdditionalFiltersOpen = setAdditionalFiltersOpen;
    globalScope.toggleAdditionalFilters = toggleAdditionalFilters;
    globalScope.searchCustomer = searchCustomer;
    globalScope.handleSearchKeyPress = handleSearchKeyPress;
    globalScope.displayPaginatedResults = displayPaginatedResults;
    globalScope.refreshSearchResultLabels = refreshSearchResultLabels;
    globalScope.goToPage = goToPage;
    globalScope.scrollToResults = scrollToResults;
    globalScope.clearSearchResults = clearSearchResults;
    globalScope.clearPrimaryCustomerSearchFields = clearPrimaryCustomerSearchFields;
    globalScope.closeCustomerDetail = closeCustomerDetail;
    globalScope.sortResults = sortResults;
    globalScope.displaySearchResults = displaySearchResults;

    globalScope.addEventListener?.('popstate', restoreSearchHistory);
    compatibilityExportsInstalled = true;
}

export function registerCustomerSearchSlice(actionRouter) {
    if (!actionRouter || typeof actionRouter.registerMany !== 'function') {
        return;
    }

    installLegacyCompatibilityExports();

    actionRouter.registerMany({
        'search-handle-keypress': (_payload, context) => {
            handleSearchKeyPress(context.event);
        },
        'toggle-additional-filters': () => {
            toggleAdditionalFilters();
        },
        'search-customer': () => {
            void searchCustomer();
        },
        'sort-results': (_payload, context) => {
            const sortBy = context.element && typeof context.element.value === 'string'
                ? context.element.value
                : null;
            if (!sortBy) {
                return;
            }
            void sortResults(sortBy);
        },
        'go-to-page': (payload) => {
            goToPage(payload.page);
        },
        'scroll-to-results': () => {
            scrollToResults();
        },
        'clear-search-results': () => {
            clearSearchResults();
        },
        'close-customer-detail': () => {
            closeCustomerDetail();
        }
    });
}

export const __customerSearchTestUtils = {
    getPageNumbers,
    normalizePhone,
    buildSearchParams,
    buildSearchQueryLabel,
    filterCustomersLocally,
    renderCustomerRow,
    buildSubscriptionBadges,
    applySubscriptionSummaries,
    getCustomersMissingSubscriptionSummary,
    loadVisibleSubscriptionSummaries,
    loadAllSubscriptionSummaries,
    setSearchResultsForTests(results) {
        setSearchResults(results);
    },
    resetSearchStateForTests() {
        resetSearchState();
    },
    sortResultsList,
    getSearchStateSnapshot() {
        return {
            ...searchState,
            results: searchState.results.slice()
        };
    }
};
