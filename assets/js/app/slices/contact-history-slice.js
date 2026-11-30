import { interfaceIcon, iconLabel } from '../interface-icons.js';
import { getGlobalScope } from '../services.js';

const CONTACT_HISTORY_SLICE_NAMESPACE = 'kiwiContactHistorySlice';
const CONTACT_HISTORY_HIGHLIGHT_DURATION_MS = 5000;
let contactHistoryDependenciesResolver = null;

export function configureContactHistorySliceDependencies(dependenciesResolver) {
    contactHistoryDependenciesResolver = typeof dependenciesResolver === 'function'
        ? dependenciesResolver
        : null;
}

const contactTypeLabelConfig = {
    call_started_anonymous: { key: 'contactHistory.type.callStartedAnonymous', fallback: 'Anonieme call gestart', icon: 'phone', tone: 'warning' },
    call_started_identified: { key: 'contactHistory.type.callStartedIdentified', fallback: 'Call gestart', icon: 'phone', tone: 'info' },
    call_identified: { key: 'contactHistory.type.callIdentified', fallback: 'Beller geïdentificeerd', icon: 'person', tone: 'success' },
    call_ended_by_agent: { key: 'contactHistory.type.callEndedByAgent', fallback: 'Call beëindigd (agent)', icon: 'phone', tone: 'muted' },
    call_ended_by_customer: { key: 'contactHistory.type.callEndedByCustomer', fallback: 'Call beëindigd (klant)', icon: 'phone', tone: 'danger' },
    call_disposition: { key: 'contactHistory.type.callDisposition', fallback: 'Gesprek afgerond', icon: 'clipboard', tone: 'info' },
    call_hold: { key: 'contactHistory.type.callHold', fallback: 'Gesprek in wacht', icon: 'pause', tone: 'warning' },
    call_resumed: { key: 'contactHistory.type.callResumed', fallback: 'Gesprek hervat', icon: 'play', tone: 'success' },
    recording_started: { key: 'contactHistory.type.recordingStarted', fallback: 'Opname gestart', icon: 'record', tone: 'danger' },
    acw_completed: { key: 'contactHistory.type.acwCompleted', fallback: 'Nabewerking voltooid', icon: 'check', tone: 'success' },
    follow_up_scheduled: { key: 'contactHistory.type.followUpScheduled', fallback: 'Follow-up gepland', icon: 'calendar', tone: 'group' },
    agent_status_change: { key: 'contactHistory.type.agentStatusChange', fallback: 'Agent status gewijzigd', icon: 'transfer', tone: 'muted' },
    subscription_created: { key: 'contactHistory.type.subscriptionCreated', fallback: 'Abonnement aangemaakt', icon: 'plus', tone: 'success' },
    subscription_changed: { key: 'contactHistory.type.subscriptionChanged', fallback: 'Abonnement gewijzigd', icon: 'edit', tone: 'info' },
    subscription_cancelled: { key: 'contactHistory.type.subscriptionCancelled', fallback: 'Abonnement opgezegd', icon: 'close', tone: 'danger' },
    article_sold: { key: 'contactHistory.type.articleSold', fallback: 'Artikel verkocht', icon: 'cart', tone: 'success' },
    magazine_resent: { key: 'contactHistory.type.magazineResent', fallback: 'Editie opnieuw verzonden', icon: 'mail', tone: 'info' },
    notification_success: { key: 'contactHistory.type.notification', fallback: 'Melding', icon: 'check', tone: 'success' },
    notification_info: { key: 'contactHistory.type.notification', fallback: 'Melding', icon: 'info', tone: 'info' },
    notification_warning: { key: 'contactHistory.type.notification', fallback: 'Melding', icon: 'warning', tone: 'warning' },
    notification_error: { key: 'contactHistory.type.notification', fallback: 'Melding', icon: 'warning', tone: 'danger' },
    default: { key: 'contactHistory.type.default', fallback: 'Contact', icon: 'edit', tone: 'muted' }
};

let contactHistoryHighlightTimer = null;

function resolveDependencies() {
    if (typeof contactHistoryDependenciesResolver !== 'function') {
        return null;
    }

    const dependencies = contactHistoryDependenciesResolver();
    if (!dependencies || typeof dependencies !== 'object') {
        return null;
    }

    return dependencies;
}

function clearContactHistoryHighlightTimer() {
    if (!contactHistoryHighlightTimer) {
        return;
    }

    clearTimeout(contactHistoryHighlightTimer);
    contactHistoryHighlightTimer = null;
}

function hasCustomerId(customer) {
    return customer && customer.id !== undefined && customer.id !== null;
}

function areSameCustomer(leftCustomer, rightCustomer) {
    if (!hasCustomerId(leftCustomer) || !hasCustomerId(rightCustomer)) {
        return false;
    }

    return String(leftCustomer.id) === String(rightCustomer.id);
}

function isSubscriptionApiCustomer(customer) {
    return String(customer && customer.sourceSystem || '').trim() === 'subscription-api';
}

function normalizeContactHistoryEntry(entry = {}) {
    return {
        id: entry.id || generateContactHistoryId(),
        type: entry.type || 'default',
        date: entry.date || new Date().toISOString(),
        description: entry.description || ''
    };
}

function persistContactHistoryEntry(dependencies, customer, normalizedEntry) {
    if (isSubscriptionApiCustomer(customer)) {
        return;
    }

    const shouldPersistViaApi = (
        dependencies
        && typeof dependencies.getApiClient === 'function'
        && typeof dependencies.personsApiUrl === 'string'
        && dependencies.personsApiUrl.length > 0
        && hasCustomerId(customer)
    );

    if (shouldPersistViaApi) {
        const apiClient = dependencies.getApiClient();
        const canPersistViaApi = apiClient && typeof apiClient.post === 'function';
        if (canPersistViaApi) {
            apiClient
                .post(`${dependencies.personsApiUrl}/${customer.id}/contact-history`, normalizedEntry)
                .then((savedEntry) => {
                    if (!savedEntry || savedEntry.id === undefined || savedEntry.id === null) {
                        return;
                    }

                    normalizedEntry.id = savedEntry.id;
                })
                .catch((error) => {
                    console.warn('Kon contacthistorie niet opslaan via API', error);
                });
            return;
        }
    }

    const canPersistLocally = dependencies && typeof dependencies.saveCustomers === 'function';
    if (canPersistLocally) {
        dependencies.saveCustomers();
    }
}

function getCurrentCustomer(dependencies) {
    if (!dependencies || typeof dependencies.getCurrentCustomer !== 'function') {
        return null;
    }

    return dependencies.getCurrentCustomer() || null;
}

function getContactHistoryState(dependencies) {
    if (!dependencies || typeof dependencies.getContactHistoryState !== 'function') {
        return null;
    }

    return dependencies.getContactHistoryState() || null;
}

function findCustomerById(dependencies, customerId) {
    if (!dependencies || typeof dependencies.findCustomerById !== 'function') {
        return null;
    }

    return dependencies.findCustomerById(customerId) || null;
}

function translateLabel(dependencies, key, fallback) {
    if (dependencies && typeof dependencies.translate === 'function') {
        return dependencies.translate(key, {}, fallback);
    }
    return fallback;
}

function getDateLocale(dependencies) {
    if (dependencies && typeof dependencies.getDateLocaleForApp === 'function') {
        return dependencies.getDateLocaleForApp();
    }
    return 'nl-NL';
}

export function getContactTypeInfo(type) {
    const dependencies = resolveDependencies();
    const config = contactTypeLabelConfig[type] || contactTypeLabelConfig.default;

    return {
        label: translateLabel(dependencies, config.key, config.fallback),
        icon: config.icon,
        key: config.key,
        tone: config.tone
    };
}

export function formatDate(dateString) {
    const dependencies = resolveDependencies();
    const date = new Date(dateString);
    return date.toLocaleDateString(getDateLocale(dependencies), {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
}

export function formatDateTime(dateString) {
    const dependencies = resolveDependencies();
    const date = new Date(dateString);
    return date.toLocaleDateString(getDateLocale(dependencies), {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

export function generateContactHistoryId() {
    return `ch_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function pushContactHistory(customer, entry, options = {}) {
    if (!customer) {
        return null;
    }

    if (isSubscriptionApiCustomer(customer)) {
        return null;
    }

    const dependencies = resolveDependencies();
    const {
        highlight = false,
        persist = true,
        refresh = true,
        moveToFirstPage = false
    } = options;
    const normalizedEntry = normalizeContactHistoryEntry(entry);
    const hasHistoryEntries = Array.isArray(customer.contactHistory);
    if (!hasHistoryEntries) {
        customer.contactHistory = [];
    }
    customer.contactHistory.unshift(normalizedEntry);

    if (persist) {
        persistContactHistoryEntry(dependencies, customer, normalizedEntry);
    }

    const currentCustomer = getCurrentCustomer(dependencies);
    const isCurrentCustomer = areSameCustomer(currentCustomer, customer);
    const contactHistoryState = getContactHistoryState(dependencies);
    const shouldResetToFirstPage = highlight || moveToFirstPage;
    if (contactHistoryState && isCurrentCustomer && shouldResetToFirstPage) {
        contactHistoryState.currentPage = 1;
    }

    if (contactHistoryState && highlight && isCurrentCustomer) {
        contactHistoryState.highlightId = normalizedEntry.id;
        clearContactHistoryHighlightTimer();
        contactHistoryHighlightTimer = setTimeout(() => {
            const activeDependencies = resolveDependencies();
            const activeContactHistoryState = getContactHistoryState(activeDependencies);
            if (activeContactHistoryState) {
                activeContactHistoryState.highlightId = null;
            }

            const activeCustomer = getCurrentCustomer(activeDependencies);
            if (areSameCustomer(activeCustomer, customer)) {
                displayContactHistory();
            }

            contactHistoryHighlightTimer = null;
        }, CONTACT_HISTORY_HIGHLIGHT_DURATION_MS);
    }

    if (refresh && isCurrentCustomer) {
        displayContactHistory();
    }

    if (contactHistoryState && isCurrentCustomer) {
        contactHistoryState.lastEntry = {
            id: normalizedEntry.id,
            type: normalizedEntry.type,
            createdAt: Date.now()
        };
    }

    return normalizedEntry;
}

export function addContactMoment(customerId, type, description) {
    const dependencies = resolveDependencies();
    const customer = findCustomerById(dependencies, customerId);
    if (!customer) {
        return null;
    }

    return pushContactHistory(
        customer,
        {
            type,
            description
        },
        { highlight: true }
    );
}

export function resetContactHistoryViewState() {
    const dependencies = resolveDependencies();
    const contactHistoryState = getContactHistoryState(dependencies);
    if (!contactHistoryState) {
        clearContactHistoryHighlightTimer();
        return;
    }

    contactHistoryState.currentPage = 1;
    contactHistoryState.highlightId = null;
    contactHistoryState.lastEntry = null;
    clearContactHistoryHighlightTimer();
}

function renderTimelinePagination(currentPage, totalPages) {
    if (totalPages <= 1) {
        return '';
    }

    return `
        <div class="timeline-pagination">
            <button type="button" class="timeline-nav-btn" ${currentPage === 1 ? 'disabled' : ''} data-action="change-contact-history-page" data-arg-new-page="${currentPage - 1}">← Vorige</button>
            <span class="timeline-page-indicator">Pagina ${currentPage} van ${totalPages}</span>
            <button type="button" class="timeline-nav-btn" ${currentPage >= totalPages ? 'disabled' : ''} data-action="change-contact-history-page" data-arg-new-page="${currentPage + 1}">Volgende →</button>
        </div>
    `;
}

function buildEntryDomId(rawEntryId, fallbackIndex) {
    const rawId = String(rawEntryId ?? fallbackIndex);
    const sanitizedId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (sanitizedId) {
        return `ch-${sanitizedId}`;
    }
    return `ch-entry-${fallbackIndex}`;
}

export function displayContactHistory() {
    if (typeof document === 'undefined') {
        return;
    }

    const dependencies = resolveDependencies();
    if (!dependencies) {
        return;
    }

    const historyContainer = document.getElementById('contactHistory');
    if (!historyContainer) {
        return;
    }

    const currentCustomer = dependencies.getCurrentCustomer
        ? dependencies.getCurrentCustomer()
        : null;
    const contactHistoryState = dependencies.getContactHistoryState
        ? dependencies.getContactHistoryState()
        : null;
    if (!contactHistoryState) {
        return;
    }

    if (!currentCustomer) {
        const key = 'indexHtml.text.selecteer_een_klant_om_geschiedenis_te_zien_85c985bb';
        const prompt = translateLabel(dependencies, key, 'Selecteer een klant om geschiedenis te zien');
        historyContainer.innerHTML = `<div class="empty-state-small"><p data-i18n="${key}">${prompt}</p></div>`;
        return;
    }

    if (isSubscriptionApiCustomer(currentCustomer)) {
        historyContainer.innerHTML = `<div class="empty-state-small"><p>${translateLabel(dependencies, 'overview.historyHint', 'Bekijk de ordergeschiedenis bij ‘Wijzigingen en geschiedenis’.')}</p></div>`;
        return;
    }

    const contactHistory = Array.isArray(currentCustomer.contactHistory)
        ? currentCustomer.contactHistory
        : [];
    if (contactHistory.length === 0) {
        historyContainer.innerHTML = `<div class="empty-state-small"><p>${translateLabel(dependencies, 'contactHistory.none', 'Geen contactgeschiedenis beschikbaar')}</p></div>`;
        return;
    }

    const sortedHistory = [...contactHistory].sort((left, right) => new Date(right.date) - new Date(left.date));
    const totalItems = sortedHistory.length;
    const itemsPerPage = contactHistoryState.itemsPerPage;
    const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));

    if (contactHistoryState.currentPage > totalPages) {
        contactHistoryState.currentPage = totalPages;
    }
    if (contactHistoryState.currentPage < 1) {
        contactHistoryState.currentPage = 1;
    }

    const startIndex = (contactHistoryState.currentPage - 1) * itemsPerPage;
    const pageItems = sortedHistory.slice(startIndex, startIndex + itemsPerPage);
    const paginationMarkup = renderTimelinePagination(contactHistoryState.currentPage, totalPages);

    const timelineItems = pageItems.map((item, index) => {
        const typeInfo = getContactTypeInfo(item.type);
        const rawItemId = String(item.id ?? `${startIndex + index}`);
        const entryDomId = buildEntryDomId(item.id, startIndex + index);
        const highlightId = contactHistoryState.highlightId;
        const isHighlighted = highlightId && String(highlightId) === String(item.id);
        const highlightClass = isHighlighted ? ' timeline-item--highlight' : '';
        const descriptionHtml = String(item.description || '').replace(/\n/g, '<br>');

        return `
        <div class="timeline-item timeline-item--${typeInfo.tone}${highlightClass}" data-contact-id="${rawItemId}">
            <div class="timeline-dot"></div>
            <button type="button" id="toggle-${entryDomId}" class="timeline-header" aria-expanded="true" aria-controls="content-${entryDomId}" data-action="toggle-timeline-item" data-arg-entry-dom-id="${entryDomId}">
                <span class="timeline-type">
                    ${iconLabel(typeInfo.icon, typeInfo.label, typeInfo.key)}
                </span>
                <span class="timeline-expand expanded" id="expand-${entryDomId}">▼</span>
                <span class="timeline-date">${formatDateTime(item.date)}</span>
            </button>
            <div class="timeline-content expanded" id="content-${entryDomId}" data-feedback-sensitive="free-text">
                ${descriptionHtml}
            </div>
        </div>
        `;
    }).join('');

    historyContainer.innerHTML = `
        ${paginationMarkup}
        <div class="timeline-list">
            ${timelineItems}
        </div>
        ${paginationMarkup}
    `;
}

export function toggleTimelineItem(entryDomId) {
    if (typeof document === 'undefined') {
        return;
    }

    const content = document.getElementById(`content-${entryDomId}`);
    const expand = document.getElementById(`expand-${entryDomId}`);
    if (!content || !expand) {
        return;
    }

    const isExpanded = content.classList.toggle('expanded');
    expand.classList.toggle('expanded', isExpanded);
    document.getElementById(`toggle-${entryDomId}`)?.setAttribute('aria-expanded', String(isExpanded));
}

export function changeContactHistoryPage(newPage) {
    const dependencies = resolveDependencies();
    if (!dependencies) {
        return;
    }

    const currentCustomer = dependencies.getCurrentCustomer
        ? dependencies.getCurrentCustomer()
        : null;
    const contactHistoryState = dependencies.getContactHistoryState
        ? dependencies.getContactHistoryState()
        : null;
    if (!currentCustomer || !contactHistoryState) {
        return;
    }

    const requestedPage = Number(newPage);
    if (!Number.isFinite(requestedPage)) {
        return;
    }

    const totalItems = Array.isArray(currentCustomer.contactHistory)
        ? currentCustomer.contactHistory.length
        : 0;
    const totalPages = Math.max(1, Math.ceil(totalItems / contactHistoryState.itemsPerPage));
    const targetPage = Math.min(Math.max(requestedPage, 1), totalPages);
    if (targetPage === contactHistoryState.currentPage) {
        return;
    }

    contactHistoryState.currentPage = targetPage;
    displayContactHistory();
}

function exposeContactHistoryGlobals() {
    const globalScope = getGlobalScope();
    if (!globalScope) {
        return;
    }

    globalScope[CONTACT_HISTORY_SLICE_NAMESPACE] = {
        getContactTypeInfo,
        displayContactHistory,
        toggleTimelineItem,
        changeContactHistoryPage,
        generateContactHistoryId,
        pushContactHistory,
        addContactMoment,
        resetContactHistoryViewState,
        formatDate,
        formatDateTime
    };
}

export const __contactHistoryTestUtils = {
    clearContactHistoryHighlightTimer
};

export function registerContactHistorySlice(actionRouter) {
    exposeContactHistoryGlobals();

    if (!actionRouter || typeof actionRouter.registerMany !== 'function') {
        return;
    }

    actionRouter.registerMany({
        'toggle-timeline-item': (payload = {}) => {
            if (!payload.entryDomId) {
                return;
            }
            toggleTimelineItem(payload.entryDomId);
        },
        'change-contact-history-page': (payload = {}) => {
            if (payload.newPage === undefined || payload.newPage === null) {
                return;
            }
            changeContactHistoryPage(payload.newPage);
        }
    });
}
