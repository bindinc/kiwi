import { interfaceIcon } from '../interface-icons.js';
import { getGlobalScope } from '../services.js';
import { publications, renderHistory, overviewLabel } from '../customer-overview.js';
import { getSearchGeneration, recordSearchResultDetail, selectedSearchResult } from './customer-search-slice.js';
import { displayContactHistory } from './contact-history-slice.js';

const CUSTOMER_DETAIL_SLICE_NAMESPACE = 'kiwiCustomerDetailSlice';
let customerDetailDependenciesResolver = null;

export function configureCustomerDetailSliceDependencies(dependenciesResolver) {
    customerDetailDependenciesResolver = typeof dependenciesResolver === 'function'
        ? dependenciesResolver
        : null;
}

function resolveDependencies() {
    if (typeof customerDetailDependenciesResolver !== 'function') {
        return null;
    }

    const dependencies = customerDetailDependenciesResolver();
    if (!dependencies || typeof dependencies !== 'object') {
        return null;
    }

    return dependencies;
}

function translateLabel(dependencies, key, fallback, params = {}) {
    if (dependencies && typeof dependencies.translate === 'function') {
        return dependencies.translate(key, params, fallback);
    }
    return fallback;
}

function resolveApiClient() {
    const globalScope = getGlobalScope();
    const apiClient = globalScope ? globalScope.kiwiApi : null;
    if (!apiClient || typeof apiClient.get !== 'function') {
        return null;
    }
    return apiClient;
}

function normalizeCustomerId(customerId) {
    const numericId = Number(customerId);
    if (Number.isFinite(numericId)) {
        return numericId;
    }
    return customerId;
}

function buildCustomerDetailUrl(baseUrl, customerId, cachedCustomer) {
    const normalizedBaseUrl = String(baseUrl || '').replace(/\/+$/, '');
    const normalizedCustomerId = encodeURIComponent(String(customerId || '').trim());
    const queryParams = new URLSearchParams();

    const credentialKey = String(cachedCustomer && cachedCustomer.credentialKey || '').trim();
    if (credentialKey) {
        queryParams.set('credentialKey', credentialKey);
    }

    const sourceSystem = String(cachedCustomer && cachedCustomer.sourceSystem || '').trim();
    if (sourceSystem) {
        queryParams.set('sourceSystem', sourceSystem);
    }

    const queryString = queryParams.toString();

    return queryString
        ? `${normalizedBaseUrl}/${normalizedCustomerId}?${queryString}`
        : `${normalizedBaseUrl}/${normalizedCustomerId}`;
}

function mergeCustomerDetail(cachedCustomer, detailCustomer) {
    if (!cachedCustomer || !detailCustomer) {
        return detailCustomer || cachedCustomer || null;
    }

    const mergedCustomer = {
        ...cachedCustomer,
        ...detailCustomer,
    };
    const stringFields = [
        'personId',
        'personNumber',
        'salutation',
        'firstName',
        'middleName',
        'lastName',
        'initials',
        'birthday',
        'address',
        'postalCode',
        'houseNumber',
        'city',
        'email',
        'phone',
        'credentialKey',
        'credentialTitle',
        'mandant',
        'divisionId',
        'sourceSystem',
        'matchCode',
        'iban',
    ];

    stringFields.forEach((fieldName) => {
        const detailValue = detailCustomer[fieldName];
        if (typeof detailValue === 'string') {
            mergedCustomer[fieldName] = detailCustomer.sourceSystem === 'subscription-api' || detailValue.trim() !== ''
                ? detailValue
                : (cachedCustomer[fieldName] ?? detailValue);
            return;
        }

        if (detailValue === undefined || detailValue === null) {
            mergedCustomer[fieldName] = cachedCustomer[fieldName] ?? detailValue;
        }
    });

    return mergedCustomer;
}

function detailFromSource(searchResult, detail) {
    if (searchResult?.sourceSystem === 'subscription-api') return mergeCustomerDetail(searchResult, detail);
    return detail;
}

function setElementText(id, value) {
    if (typeof document === 'undefined') {
        return;
    }

    const element = document.getElementById(id);
    if (!element) {
        return;
    }

    element.textContent = value || '';
}

function setElementDisplay(id, displayValue) {
    if (typeof document === 'undefined') {
        return;
    }

    const element = document.getElementById(id);
    if (!element) {
        return;
    }

    element.style.display = displayValue;
}

function buildCustomerFullName(customer) {
    if (!customer) {
        return '';
    }

    const nameParts = [
        customer.salutation || '',
        customer.firstName || '',
        customer.middleName || '',
        customer.lastName || ''
    ]
        .map((part) => String(part).trim())
        .filter(Boolean);
    return nameParts.join(' ');
}

function buildCustomerHeader(customer) {
    const fullName = buildCustomerFullName(customer);
    const personReference = String(customer && customer.personId || '').trim();

    if (!personReference) {
        return fullName;
    }

    return fullName
        ? `${fullName} (${personReference})`
        : `(${personReference})`;
}

function buildCustomerAddressLine(customer) {
    if (!customer) {
        return '';
    }

    const address = customer.address || '';
    const postalCode = customer.postalCode || '';
    const city = customer.city || '';
    return [address, [postalCode, city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || overviewLabel('unknown');
}

function getCurrentCustomer(dependencies) {
    if (!dependencies || typeof dependencies.getCurrentCustomer !== 'function') {
        return null;
    }
    return dependencies.getCurrentCustomer();
}

export function displayDeceasedStatusBanner() {
    if (typeof document === 'undefined') {
        return;
    }

    const dependencies = resolveDependencies();
    if (!dependencies) {
        return;
    }

    const existingBanner = document.querySelector('.deceased-status-banner');
    if (existingBanner) {
        existingBanner.remove();
    }

    const currentCustomer = getCurrentCustomer(dependencies);
    const contactHistory = currentCustomer && Array.isArray(currentCustomer.contactHistory)
        ? currentCustomer.contactHistory
        : [];
    if (contactHistory.length === 0) {
        return;
    }

    const hasDeceasedEntry = contactHistory.some((entry) => {
        const entryType = String(entry.type || '').toLowerCase();
        const entryDescription = String(entry.description || '').toLowerCase();
        return entryType.includes('overlijden') || entryDescription.includes('overlijden');
    });
    if (!hasDeceasedEntry) {
        return;
    }

    const banner = document.createElement('div');
    banner.className = 'deceased-status-banner';
    banner.innerHTML = `
        <div class="deceased-banner-icon">${interfaceIcon('warning')}</div>
        <div class="deceased-banner-content">
            <strong>${translateLabel(dependencies, 'customer.deceasedBannerTitle', 'Deze klant is overleden')}</strong>
            <p>${translateLabel(dependencies, 'customer.deceasedBannerDescription', 'Let op bij het verwerken van abonnementen en bestellingen')}</p>
        </div>
    `;

    const customerDetail = document.getElementById('customerDetail');
    const customerHeader = customerDetail ? customerDetail.querySelector('.customer-header') : null;
    if (customerHeader && customerHeader.parentNode) {
        customerHeader.parentNode.insertBefore(banner, customerHeader.nextSibling);
    }
}

export function displaySubscriptions() {
    if (typeof document === 'undefined') {
        return;
    }

    const dependencies = resolveDependencies();
    if (!dependencies) {
        return;
    }

    const subscriptionsList = document.getElementById('subscriptionsList');
    if (!subscriptionsList) {
        return;
    }

    const currentCustomer = getCurrentCustomer(dependencies);
    subscriptionsList.innerHTML = publications(currentCustomer);
    for (const cover of subscriptionsList.querySelectorAll?.('.record-cover') || []) {
        cover.addEventListener('error', () => cover.remove(), { once: true });
    }
}

export async function selectCustomer(customerId, options = {}) {
    if (typeof document === 'undefined') {
        return;
    }

    const dependencies = resolveDependencies();
    if (!dependencies) {
        return;
    }

    const normalizedCustomerId = normalizeCustomerId(customerId);
    const cachedCustomer = options.sourceCustomer || (dependencies.findCustomerById
        ? dependencies.findCustomerById(normalizedCustomerId)
        : null);
    const customerForSelection = cachedCustomer || {
        id: normalizedCustomerId,
        personId: normalizedCustomerId,
        sourceSystem: 'kiwi'
    };
    const selectionContext = typeof dependencies.startCustomerSelection === 'function'
        ? dependencies.startCustomerSelection(customerForSelection)
        : null;
    if (selectionContext && selectionContext.blocked) {
        if (options.requireFresh) throw new Error('Customer reload is blocked');
        return;
    }
    const searchGeneration = options.fromSearchResults ? getSearchGeneration() : null;
    const searchWasReplaced = () => searchGeneration !== null && searchGeneration !== getSearchGeneration();
    let customer = cachedCustomer;
    const apiClient = resolveApiClient();
    if (options.requireFresh && (!apiClient || !dependencies.personsApiUrl)) {
        throw new Error('A source reload requires the backend');
    }

    if (apiClient && dependencies.personsApiUrl) {
        try {
            const detailUrl = buildCustomerDetailUrl(dependencies.personsApiUrl, cachedCustomer?.personId || normalizedCustomerId, cachedCustomer);
            customer = await apiClient.get(detailUrl, {
                signal: selectionContext ? selectionContext.signal : undefined
            });
            const contextIsCurrent = !selectionContext
                || typeof dependencies.isCustomerContextCurrent !== 'function'
                || dependencies.isCustomerContextCurrent(selectionContext);
            if (!contextIsCurrent) {
                if (options.requireFresh) throw new Error('The selected customer changed during reload');
                return;
            }
            // A detailed replay supersedes prior search and outbox snapshots, including cleared values.
            customer = detailFromSource(cachedCustomer, customer);
        } catch (error) {
            if (options.requireFresh) {
                if (selectionContext && typeof dependencies.abandonCustomerSelection === 'function') dependencies.abandonCustomerSelection(selectionContext);
                throw error;
            }
            const stale = selectionContext && typeof dependencies.isCustomerContextCurrent === 'function'
                && !dependencies.isCustomerContextCurrent(selectionContext);
            if (stale || (error && error.name === 'AbortError')) {
                return;
            }

            if (searchWasReplaced()) {
                dependencies.abandonCustomerSelection?.(selectionContext);
                return;
            }

            dependencies.showToast?.(translateLabel(dependencies, 'customer.detailLoadFailed', 'Kon klantdetail niet laden'), 'error', { recordContactHistory: false });
            if (selectionContext) dependencies.abandonCustomerSelection?.(selectionContext);
            return;
        }
    }

    if (searchWasReplaced()) {
        dependencies.abandonCustomerSelection?.(selectionContext);
        return;
    }

    if (selectionContext && typeof dependencies.confirmCustomerSelection === 'function') {
        const confirmed = await dependencies.confirmCustomerSelection(selectionContext, customer || null, {
            preserveSearch: options.fromSearchResults
        });
        if (!confirmed) {
            return;
        }
    }

    if (typeof dependencies.setCurrentCustomer === 'function') {
        const contextIsCurrent = !selectionContext
            || typeof dependencies.isCustomerContextCurrent !== 'function'
            || dependencies.isCustomerContextCurrent(selectionContext);
        if (!contextIsCurrent) {
            return;
        }
        dependencies.setCurrentCustomer(customer || null);
    }

    if (customer && typeof dependencies.upsertCustomerInCache === 'function') {
        dependencies.upsertCustomerInCache(customer);
    }

    const selectedCustomer = getCurrentCustomer(dependencies);
    if (!selectedCustomer) {
        return;
    }

    if (typeof dependencies.resetContactHistoryViewState === 'function') {
        dependencies.resetContactHistoryViewState();
    }

    // If the previous session was already audited, finish the switch without covering the newer search.
    const showDetail = !searchWasReplaced();
    if (showDetail) {
        if (options.fromSearchResults) {
            recordSearchResultDetail(selectedCustomer);
        }
        setElementDisplay('welcomeMessage', 'none');
        setElementDisplay('searchResultsView', 'none');
        setElementDisplay('customerDetail', 'block');
    }

    const savedChanges = document.getElementById('customerSessionChanges');
    if (savedChanges) { savedChanges.hidden = true; savedChanges.open = false; }
    setElementDisplay('customerOutboxPreview', selectedCustomer.provisional ? 'block' : 'none');
    setElementText('customerName', buildCustomerHeader(selectedCustomer));
    setElementText('customerAddress', buildCustomerAddressLine(selectedCustomer));
    setElementText('customerEmail', selectedCustomer.email || overviewLabel('unknown'));
    setElementText('customerPhone', selectedCustomer.phone || overviewLabel('unknown'));

    const iban = selectedCustomer.iban?.replace(/\s+/g, '');
    setElementText('customerBank', iban ? iban.slice(0, 2) + ' •••• ' + iban.slice(-4) : overviewLabel('unknown'));
    const external = selectedCustomer.sourceSystem === 'subscription-api';
    setElementDisplay('customerSourceReadOnly', external ? 'block' : 'none');
    renderHistory(selectedCustomer, dependencies.personsApiUrl, apiClient);

    displayDeceasedStatusBanner();
    displaySubscriptions();
    if (typeof dependencies.displayArticles === 'function') {
        dependencies.displayArticles();
    }
    displayContactHistory();

    if (typeof dependencies.updateCustomerActionButtons === 'function') {
        dependencies.updateCustomerActionButtons();
    }
    if (typeof dependencies.updateIdentifyCallerButtons === 'function') {
        dependencies.updateIdentifyCallerButtons();
    }

    const globalScope = getGlobalScope();
    if (showDetail && globalScope && typeof globalScope.scrollTo === 'function') {
        globalScope.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

function exposeCustomerDetailGlobals() {
    const globalScope = getGlobalScope();
    if (!globalScope) {
        return;
    }

    globalScope[CUSTOMER_DETAIL_SLICE_NAMESPACE] = {
        selectCustomer,
        displayDeceasedStatusBanner,
        displaySubscriptions
    };
}

export function registerCustomerDetailSlice(actionRouter) {
    exposeCustomerDetailGlobals();

    if (!actionRouter || typeof actionRouter.registerMany !== 'function') {
        return;
    }

    actionRouter.registerMany({
        'select-customer': (payload = {}) => {
            if (payload.customerId === undefined || payload.customerId === null) {
                return;
            }
            const sourceCustomer = payload.credentialKey === undefined ? null : selectedSearchResult(payload.customerId, String(payload.credentialKey));
            if (payload.credentialKey && !sourceCustomer) return;
            void Promise.resolve(selectCustomer(payload.customerId, { sourceCustomer, fromSearchResults: Boolean(sourceCustomer) })).catch((error) => {
                console.error('Kon klantselectie niet verwerken', error);
            });
        }
    });
}

export const __customerDetailTestUtils = {
    mergeCustomerDetail,
    buildCustomerFullName,
    buildCustomerHeader
};
