import { iconLabel } from '../interface-icons.js';
import { resetLightboxDrafts, resumeFormDraft, clearFormDraft } from '../lightbox-drafts.js';
import { endAddressSessions } from '../address-completion.js';
import { getGlobalScope } from '../services.js';
import { DIRECT_DEBIT_PAYMENT_METHOD, syncSubscriptionIbanRequirement } from '../subscription-payment.js';
import { renderOverlayNotification } from '../overlay-notification.js';

const APP_SHELL_SLICE_NAMESPACE = 'kiwiAppShellSlice';
let appShellDependenciesResolver = null;
const DEBUG_KEY = ']';
const DEBUG_KEY_COUNT = 4;
const DEBUG_KEY_WINDOW_MS = 10000;
const TOAST_DEDUPLICATION_WINDOW_MS = 1500;
// Match the document-flow header breakpoint in styles.css.
const SHORT_HEADER_MAX_HEIGHT = 540;

let debugKeySequence = [];
let listenersInstalled = false;
let installedDocumentRef = null;
const listenersByEventType = {
    keydown: null,
    click: null,
    change: null,
    focusin: null
};

export function configureAppShellSliceDependencies(dependenciesResolver) {
    appShellDependenciesResolver = typeof dependenciesResolver === 'function'
        ? dependenciesResolver
        : null;
}

function resolveDependencies() {
    if (typeof appShellDependenciesResolver !== 'function') {
        return null;
    }

    const dependencies = appShellDependenciesResolver();
    if (!dependencies || typeof dependencies !== 'object') {
        return null;
    }

    return dependencies;
}

function getDocumentRef() {
    if (typeof document !== 'undefined') {
        return document;
    }

    const globalScope = getGlobalScope();
    return globalScope && globalScope.document ? globalScope.document : null;
}

function getElementById(elementId) {
    const documentRef = getDocumentRef();
    if (!documentRef || typeof documentRef.getElementById !== 'function') {
        return null;
    }

    return documentRef.getElementById(elementId);
}

function setElementDisplay(elementId, displayValue) {
    const element = getElementById(elementId);
    if (!element || !element.style) {
        return;
    }

    element.style.display = displayValue;
}

function clearInputValue(elementId) {
    const element = getElementById(elementId);
    if (!element || !('value' in element)) {
        return;
    }

    element.value = '';
}

function clearElementContent(elementId) {
    const element = getElementById(elementId);
    if (!element) {
        return;
    }

    element.innerHTML = '';
}

function hideVisibleFormContainers(documentRef) {
    if (!documentRef || typeof documentRef.querySelectorAll !== 'function') {
        return;
    }

    const openForms = documentRef.querySelectorAll('.form-container, #editDeliveryRemarksModal, #allArticlesModal, #dispositionModal');
    openForms.forEach((form) => {
        if (!form || !form.style) {
            return;
        }

        if (form.style.display === 'flex') {
            form.style.display = 'none';
        }
    });
}

function resetCustomerForms(documentRef) {
    if (!documentRef || typeof documentRef.querySelectorAll !== 'function') {
        return;
    }

    documentRef.querySelectorAll('.form-container').forEach((container) => {
        if (container && container.style) {
            container.style.display = 'none';
        }
    });

    documentRef.querySelectorAll('.form-container form').forEach((form) => {
        if (form && typeof form.reset === 'function') {
            form.reset();
        }
    });

    documentRef.querySelectorAll('.form-container input, .form-container select, .form-container textarea')
        .forEach((control) => {
            if (!control || control.form) {
                return;
            }

            const inputType = String(control.type || '').toLowerCase();
            if (inputType === 'checkbox' || inputType === 'radio') {
                control.checked = false;
                return;
            }
            if (String(control.tagName || '').toLowerCase() === 'select') {
                control.selectedIndex = 0;
                return;
            }
            control.value = '';
        });

    documentRef.querySelectorAll('.modal').forEach((modal) => {
        modal.style.display = 'none';
        modal.classList?.remove('show');
    });
    documentRef.querySelectorAll('.modal input, .modal select, .modal textarea').forEach((control) => {
        if (control.type === 'checkbox' || control.type === 'radio') {
            control.checked = control.defaultChecked;
        } else if (control.tagName === 'SELECT') {
            control.selectedIndex = 0;
        } else {
            control.value = control.defaultValue || '';
        }
    });
}

function focusSearchInput() {
    const searchInput = getElementById('searchName');
    if (searchInput && typeof searchInput.focus === 'function') {
        searchInput.focus();
    }
}

function callDependency(dependencies, methodName, args = []) {
    if (!dependencies || typeof dependencies[methodName] !== 'function') {
        return;
    }

    dependencies[methodName](...args);
}

function pushDebugKeyPress(key) {
    const isDebugKey = key === DEBUG_KEY;
    if (!isDebugKey) {
        debugKeySequence = [];
        return false;
    }

    const now = Date.now();
    debugKeySequence.push(now);
    debugKeySequence = debugKeySequence.filter((timestamp) => now - timestamp < DEBUG_KEY_WINDOW_MS);
    return debugKeySequence.length >= DEBUG_KEY_COUNT;
}

export function closeForm(formId) {
    if (!formId) {
        return;
    }

    setElementDisplay(formId, 'none');
}

export function mapToastTypeToContactType(toastType) {
    switch (toastType) {
        case 'error':
            return 'notification_error';
        case 'warning':
            return 'notification_warning';
        case 'info':
            return 'notification_info';
        default:
            return 'notification_success';
    }
}

function isSubscriptionApiCustomer(customer) {
    return String(customer && customer.sourceSystem || '').trim() === 'subscription-api';
}

function shouldSkipContactHistoryToast(type, contactHistoryState) {
    if (type !== 'success') {
        return false;
    }

    if (!contactHistoryState || typeof contactHistoryState !== 'object') {
        return false;
    }

    const recentEntry = contactHistoryState.lastEntry;
    const highlightId = contactHistoryState.highlightId;
    const hasRecentEntry = recentEntry && typeof recentEntry.createdAt === 'number';
    if (!hasRecentEntry || !highlightId || recentEntry.id !== highlightId) {
        return false;
    }

    const ageMs = Date.now() - recentEntry.createdAt;
    return ageMs < TOAST_DEDUPLICATION_WINDOW_MS;
}

function revealCallActionAboveToast(documentRef, toast) {
    const view = documentRef?.defaultView || getGlobalScope();
    const action = documentRef?.activeElement;
    const isCallAction = action?.id === 'holdCallBtn' || action?.id === 'endCallBtn';
    const isShortViewport = view?.innerHeight <= SHORT_HEADER_MAX_HEIGHT;
    const toastVisible = toast?.classList?.contains?.('show');
    if (!isCallAction || !isShortViewport || !toastVisible) return;
    if (!view.getComputedStyle || !view.scrollBy || !action.getBoundingClientRect || !toast.getBoundingClientRect) return;

    const toastStyle = view.getComputedStyle(toast);
    const bottomInset = parseFloat(toastStyle.bottom);
    if (!Number.isFinite(bottomInset) || !toast.offsetHeight) return;
    // Entrance motion translates the notice; its layout size gives the final visible footprint.
    const toastTop = view.innerHeight - bottomInset - toast.offsetHeight;
    const toastBottom = view.innerHeight - bottomInset;
    const toastBounds = toast.getBoundingClientRect();
    const actionBounds = action.getBoundingClientRect();
    const actionStyle = view.getComputedStyle(action);
    const outline = parseFloat(actionStyle.outlineWidth) || 0;
    const offset = parseFloat(actionStyle.outlineOffset) || 0;
    const hasOutline = actionStyle.outlineStyle !== 'none' && actionStyle.outlineStyle !== 'hidden';
    const focusOutset = hasOutline ? Math.max(0, outline + offset) : 0;
    const overlapsHorizontally = actionBounds.right + focusOutset > toastBounds.left
        && actionBounds.left - focusOutset < toastBounds.right;
    const overlapsVertically = actionBounds.bottom + focusOutset > toastTop
        && actionBounds.top - focusOutset < toastBottom;
    if (!overlapsHorizontally || !overlapsVertically) return;

    // One CSS pixel clears fractional layout rounding without moving keyboard focus.
    const distance = Math.ceil(actionBounds.bottom + focusOutset - toastTop) + 1;
    view.scrollBy({ top: distance, behavior: 'instant' });
}

function revealSubscriptionOfferKeyboardFocus(documentRef) {
    const control = documentRef?.activeElement;
    if (!control?.matches?.('button.subscription-offer-toggle:focus-visible') || !control.closest) return;
    if (control.closest('dialog')) return;

    const overlay = control.closest('.form-container, .form-lightbox');
    const view = documentRef.defaultView;
    if (!overlay?.scrollBy || !view?.getComputedStyle) return;
    const overlayStyle = view.getComputedStyle(overlay);
    const scrollable = ['auto', 'scroll'].includes(overlayStyle.overflowY)
        && overlay.scrollHeight > overlay.clientHeight;
    if (!scrollable) return;

    const overlayBounds = overlay.getBoundingClientRect();
    const clipTop = Math.max(0, overlayBounds.top + overlay.clientTop);
    const clipBottom = Math.min(view.innerHeight, overlayBounds.top + overlay.clientTop + overlay.clientHeight);
    const bounds = control.getBoundingClientRect();
    const style = view.getComputedStyle(control);
    const hasOutline = style.outlineStyle !== 'none' && style.outlineStyle !== 'hidden';
    const outline = parseFloat(style.outlineWidth) || 0;
    const offset = parseFloat(style.outlineOffset) || 0;
    const outset = hasOutline ? Math.max(0, outline + offset) : 0;
    const top = bounds.top - outset, bottom = bounds.bottom + outset;
    if (top >= clipTop && bottom <= clipBottom) return;

    const paddingTop = Math.max(0, parseFloat(overlayStyle.scrollPaddingTop) || 0);
    const paddingBottom = Math.max(0, parseFloat(overlayStyle.scrollPaddingBottom) || 0);
    const visibleTop = clipTop + paddingTop, visibleBottom = clipBottom - paddingBottom;
    const fits = bounds.height > 0 && bounds.height + 2 * outset <= visibleBottom - visibleTop;
    if (!fits) return;

    // Native focus can leave part of a tall offer button outside Firefox's scrollport.
    const distance = top < clipTop ? top - visibleTop : bottom - visibleBottom;
    const remainingScroll = overlay.scrollHeight - overlay.clientHeight - overlay.scrollTop;
    const delta = Math.max(-overlay.scrollTop, Math.min(distance, remainingScroll));
    if (delta === 0) return;
    overlay.scrollBy({ top: delta, behavior: 'instant' });
}

export function showToast(message, type = 'success', options = {}) {
    if (type === 'success' && globalThis.window?.kiwiOutbox?.consumeSaveNotice?.()) {
        message = 'Opgeslagen in outbox. Nog niet verwerkt.';
        options = { ...options, recordContactHistory: false, presentation: undefined };
    }
    const dependencies = resolveDependencies();
    const currentCustomer = dependencies && typeof dependencies.getCurrentCustomer === 'function'
        ? dependencies.getCurrentCustomer()
        : null;
    const contactHistoryState = dependencies && typeof dependencies.getContactHistoryState === 'function'
        ? dependencies.getContactHistoryState()
        : null;
    const canLogContactHistory = dependencies && typeof dependencies.pushContactHistory === 'function';
    // UI notifications are technical feedback, not business contact registrations.
    const canAppendContactHistoryToast = !globalThis.window?.kiwiOutbox
        && options.recordContactHistory !== false
        && currentCustomer
        && !isSubscriptionApiCustomer(currentCustomer)
        && canLogContactHistory;

    if (canAppendContactHistoryToast) {
        const shouldSkipToast = shouldSkipContactHistoryToast(type, contactHistoryState);
        if (shouldSkipToast) {
            return;
        }

        dependencies.pushContactHistory(
            currentCustomer,
            {
                type: mapToastTypeToContactType(type),
                description: message
            },
            { highlight: true, moveToFirstPage: true }
        );
        return;
    }

    const toast = getElementById('toast');
    if (!toast) {
        return;
    }

    const presentation = options.presentation;
    if (renderOverlayNotification(getDocumentRef(), message, type, presentation)) {
        toast.classList.remove('show');
        return;
    }
    if (presentation) toast.innerHTML = iconLabel(presentation.icon, presentation.message);
    else toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.add('show');
    revealCallActionAboveToast(getDocumentRef(), toast);

    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

export function isDebugModalEnabled() {
    const globalScope = getGlobalScope();
    const flags = globalScope ? globalScope.featureFlags : null;
    if (!flags || typeof flags.isEnabled !== 'function') {
        return true;
    }

    return flags.isEnabled('debugModal');
}

function openDebugModal() {
    const dependencies = resolveDependencies();
    if (dependencies && typeof dependencies.openDebugModal === 'function') {
        dependencies.openDebugModal();
        return;
    }

    const globalScope = getGlobalScope();
    if (globalScope && typeof globalScope.openDebugModal === 'function') {
        globalScope.openDebugModal();
    }
}

function closeDebugModal() {
    const dependencies = resolveDependencies();
    if (dependencies && typeof dependencies.closeDebugModal === 'function') {
        dependencies.closeDebugModal();
        return;
    }

    const globalScope = getGlobalScope();
    if (globalScope && typeof globalScope.closeDebugModal === 'function') {
        globalScope.closeDebugModal();
    }
}

function closeStatusMenu() {
    const dependencies = resolveDependencies();
    if (dependencies && typeof dependencies.closeStatusMenu === 'function') {
        dependencies.closeStatusMenu();
        return;
    }

    const globalScope = getGlobalScope();
    if (globalScope && typeof globalScope.closeStatusMenu === 'function') {
        globalScope.closeStatusMenu();
    }
}

function handleGlobalKeydown(event) {
    const key = event && typeof event.key === 'string' ? event.key : '';
    if (!key) {
        return;
    }

    const debugFeatureEnabled = isDebugModalEnabled();
    if (debugFeatureEnabled) {
        const shouldOpenDebugModal = pushDebugKeyPress(key);
        if (shouldOpenDebugModal) {
            openDebugModal();
            debugKeySequence = [];
        }
    } else {
        debugKeySequence = [];
    }

    if (key === 'Escape') {
        const debugModal = getElementById('debugModal');
        const debugModalIsOpen = debugModal
            && debugModal.classList
            && typeof debugModal.classList.contains === 'function'
            && debugModal.classList.contains('show');
        if (debugModalIsOpen) {
            closeDebugModal();
            return;
        }

        const statusMenu = getElementById('agentStatusMenu');
        if (statusMenu && statusMenu.hidden === false) {
            const availability = getElementById('agentAvailability');
            const duration = getElementById('agentAvailabilityDuration');
            if (availability?.open) {
                const details = duration?.open ? duration : availability;
                details.querySelector('summary').focus();
                details.open = false;
                event.preventDefault?.();
                return;
            }

            closeStatusMenu();
            const profileTrigger = getElementById('agentProfileTrigger');
            if (profileTrigger && getDocumentRef()?.activeElement !== profileTrigger) {
                profileTrigger.focus();
            }
            if (typeof event.preventDefault === 'function') event.preventDefault();
            return;
        }

        hideVisibleFormContainers(getDocumentRef());
        return;
    }

    const isSearchShortcut = (event.ctrlKey || event.metaKey) && key.toLowerCase() === 'k';
    if (!isSearchShortcut) {
        return;
    }

    if (typeof event.preventDefault === 'function') {
        event.preventDefault();
    }
    focusSearchInput();
}

function handleGlobalClick(event) {
    const documentRef = getDocumentRef();
    if (!documentRef) {
        return;
    }

    const backdrop = event?.target;
    if (backdrop?.matches?.('.form-container, #editDeliveryRemarksModal, #allArticlesModal, #dispositionModal')) {
        closeForm(backdrop.id);
        return;
    }

    const modal = getElementById('debugModal');
    const statusMenu = getElementById('agentStatusMenu');
    const profileTrigger = getElementById('agentProfileTrigger');

    const eventTarget = event ? event.target : null;
    const clickInsideStatusMenu = statusMenu && typeof statusMenu.contains === 'function' && statusMenu.contains(eventTarget);
    const clickOnProfileTrigger = profileTrigger && typeof profileTrigger.contains === 'function' && profileTrigger.contains(eventTarget);
    const menuIsOpen = statusMenu && statusMenu.hidden === false;

    if (menuIsOpen && !clickInsideStatusMenu && !clickOnProfileTrigger) {
        closeStatusMenu();
    }

    if (eventTarget === modal) {
        closeDebugModal();
    }
}

function handleGlobalChange(event) {
    const target = event ? event.target : null;
    if (!target || typeof target.name !== 'string') {
        return;
    }

    if (target.name === 'subPayment') {
        syncSubscriptionIbanRequirement(getElementById('subIBAN'), target.value);
        return;
    }

    if (target.name !== 'editPayment' || typeof target.closest !== 'function') {
        return;
    }

    const paymentOption = target.closest('.payment-option');
    if (!paymentOption || typeof paymentOption.querySelector !== 'function') {
        return;
    }

    const additionalInput = paymentOption.querySelector('.additional-input');
    if (!additionalInput || typeof additionalInput.querySelector !== 'function') {
        return;
    }

    const ibanInput = additionalInput.querySelector('input[type="text"]');
    const paymentMethod = target.value === 'automatisch' ? DIRECT_DEBIT_PAYMENT_METHOD : target.value;
    syncSubscriptionIbanRequirement(ibanInput, paymentMethod);
}

export function installGlobalListeners() {
    if (listenersInstalled) {
        return;
    }

    const documentRef = getDocumentRef();
    if (!documentRef || typeof documentRef.addEventListener !== 'function') {
        return;
    }

    listenersByEventType.keydown = (event) => {
        handleGlobalKeydown(event);
    };
    listenersByEventType.click = (event) => {
        handleGlobalClick(event);
    };
    listenersByEventType.change = (event) => {
        handleGlobalChange(event);
    };
    listenersByEventType.focusin = () => {
        revealCallActionAboveToast(documentRef, documentRef.getElementById('toast'));
        revealSubscriptionOfferKeyboardFocus(documentRef);
    };

    documentRef.addEventListener('keydown', listenersByEventType.keydown);
    documentRef.addEventListener('click', listenersByEventType.click);
    documentRef.addEventListener('change', listenersByEventType.change);
    documentRef.addEventListener('focusin', listenersByEventType.focusin);

    installedDocumentRef = documentRef;
    listenersInstalled = true;
}

export function uninstallGlobalListeners() {
    if (!listenersInstalled) {
        return;
    }

    if (!installedDocumentRef || typeof installedDocumentRef.removeEventListener !== 'function') {
        listenersInstalled = false;
        installedDocumentRef = null;
        return;
    }

    if (listenersByEventType.keydown) {
        installedDocumentRef.removeEventListener('keydown', listenersByEventType.keydown);
    }
    if (listenersByEventType.click) {
        installedDocumentRef.removeEventListener('click', listenersByEventType.click);
    }
    if (listenersByEventType.change) {
        installedDocumentRef.removeEventListener('change', listenersByEventType.change);
    }

    if (listenersByEventType.focusin) {
        installedDocumentRef.removeEventListener('focusin', listenersByEventType.focusin);
    }

    listenersByEventType.keydown = null;
    listenersByEventType.click = null;
    listenersByEventType.change = null;
    listenersByEventType.focusin = null;
    installedDocumentRef = null;
    listenersInstalled = false;
}

export function resetCustomerWorkspace({ preserveSearch = false } = {}) {
    const dependencies = resolveDependencies();
    callDependency(dependencies, 'setCurrentCustomer', [null]);
    callDependency(dependencies, 'setSelectedOffer', [null]);
    callDependency(dependencies, 'resetContactHistory');

    setElementDisplay('customerDetail', 'none');

    const documentRef = getDocumentRef();
    if (!preserveSearch) {
        setElementDisplay('welcomeMessage', 'flex');
        const searchFieldIds = [
            'searchName',
            'searchPostalCode',
            'searchHouseNumber',
            'searchCustomerNumber',
            'searchPhone',
            'searchEmail'
        ];
        searchFieldIds.forEach(clearInputValue);
        callDependency(dependencies, 'setAdditionalFiltersOpen', [false]);

        if (documentRef && typeof documentRef.querySelectorAll === 'function') {
            documentRef.querySelectorAll('input[name="searchMandants"]:checked').forEach((input) => {
                input.checked = false;
            });
        }

        setElementDisplay('searchResultsView', 'none');
        setElementDisplay('searchSummary', 'none');
        clearElementContent('paginatedResults');
        clearElementContent('pagination');
    }

    callDependency(dependencies, 'resetAllSubscriptionDuplicateStates');
    resetLightboxDrafts(documentRef);
    endAddressSessions(documentRef);
    resetCustomerForms(documentRef);

    callDependency(dependencies, 'updateCustomerActionButtons');

    const globalScope = getGlobalScope();
    if (globalScope && typeof globalScope.scrollTo === 'function') {
        globalScope.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

export function endSession() {
    const dependencies = resolveDependencies();
    const isCallActive = dependencies
        && typeof dependencies.isCallSessionActive === 'function'
        && dependencies.isCallSessionActive();
    if (isCallActive && typeof dependencies.endCallSession === 'function') {
        dependencies.endCallSession();
    }

    resetCustomerWorkspace();
    getGlobalScope()?.clearSearchResults?.();
    setElementDisplay('endCallBtn', 'none');
}

function exposeAppShellSliceApi() {
    const globalScope = getGlobalScope();
    if (!globalScope) {
        return;
    }

    globalScope[APP_SHELL_SLICE_NAMESPACE] = {
        closeForm,
        resumeFormDraft,
        clearFormDraft,
        mapToastTypeToContactType,
        showToast,
        isDebugModalEnabled,
        installGlobalListeners,
        uninstallGlobalListeners,
        resetCustomerWorkspace,
        endSession
    };
}

export function registerAppShellSlice(actionRouter) {
    exposeAppShellSliceApi();
    installGlobalListeners();

    if (!actionRouter || typeof actionRouter.registerMany !== 'function') {
        return;
    }

    actionRouter.registerMany({
        'close-form': (payload = {}) => {
            if (!payload.formId) {
                return;
            }
            closeForm(payload.formId);
        }
    });
}

export const __appShellTestUtils = {
    resetDebugKeySequence() {
        debugKeySequence = [];
    },
    uninstallGlobalListeners
};
