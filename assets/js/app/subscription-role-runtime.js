// Runtime extracted from app.js for subscription-role form, duplicate guard,
// and person role-selection domains.
// This file is loaded as a classic script before app.js.

// ============================================================================
// Birthday helpers (shared across NAW forms)
// ============================================================================

const LEGACY_SUBSCRIPTION_HELPERS_NAMESPACE = 'kiwiSubscriptionIdentityPricingHelpers';
const WERFSLEUTEL_SELECTIONS_UPDATED_EVENT = 'kiwi:werfsleutel-selections-updated';
const subscriptionRoleSearchVersions = { recipient: 0, requester: 0 };
const subscriptionRolePendingSearches = { recipient: null, requester: null };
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
const defaultSubscriptionRuntimeTimeoutScheduler = (callback, timeout) => {
    const globalScope = getSubscriptionRuntimeGlobalScope();
    if (globalScope && typeof globalScope.setTimeout === 'function') {
        return globalScope.setTimeout(callback, timeout);
    }

    return setTimeout(callback, timeout);
};
const subscriptionRuntimeTiming = {
    nowMs: () => Date.now(),
    setTimeout: defaultSubscriptionRuntimeTimeoutScheduler
};

function getSubscriptionRuntimeGlobalScope() {
    if (typeof window !== 'undefined') {
        return window;
    }

    if (typeof globalThis !== 'undefined') {
        return globalThis;
    }

    return null;
}

function getWerfsleutelSliceApi() {
    const globalScope = getSubscriptionRuntimeGlobalScope();
    const sliceApi = globalScope && typeof globalScope.kiwiWerfsleutelSlice === 'object'
        ? globalScope.kiwiWerfsleutelSlice
        : null;

    return sliceApi || null;
}

function normalizeSubscriptionRoleScopeValue(value) {
    const normalizedValue = String(value || '').trim().toUpperCase();
    return normalizedValue || '';
}

function getSubscriptionRoleSearchSelections() {
    const werfsleutelSliceApi = getWerfsleutelSliceApi();
    if (!werfsleutelSliceApi || typeof werfsleutelSliceApi.getSelections !== 'function') {
        return [];
    }

    const selections = werfsleutelSliceApi.getSelections();
    return Array.isArray(selections) ? selections : [];
}

function getSubscriptionRoleSearchScope() {
    const divisionIds = [];
    const mandants = [];

    for (const selection of getSubscriptionRoleSearchSelections()) {
        const selectedOffer = selection && typeof selection === 'object'
            ? selection.selectedKey
            : null;
        if (!selectedOffer || typeof selectedOffer !== 'object') {
            continue;
        }

        const divisionId = normalizeSubscriptionRoleScopeValue(selectedOffer.divisionId || selectedOffer.divisionid);
        if (divisionId && !divisionIds.includes(divisionId)) {
            divisionIds.push(divisionId);
        }

        const mandant = normalizeSubscriptionRoleScopeValue(selectedOffer.mandant);
        if (mandant && !mandants.includes(mandant)) {
            mandants.push(mandant);
        }
    }

    return {
        hasSelection: divisionIds.length > 0 || mandants.length > 0,
        divisionIds,
        mandants
    };
}

function appendSubscriptionRoleSearchScope(params, searchScope = getSubscriptionRoleSearchScope()) {
    if (!params || !searchScope || !searchScope.hasSelection) {
        return;
    }

    if (Array.isArray(searchScope.divisionIds) && searchScope.divisionIds.length > 0) {
        params.set('divisionIds', searchScope.divisionIds.join(','));
    }

    if (Array.isArray(searchScope.mandants) && searchScope.mandants.length > 0) {
        params.set('mandants', searchScope.mandants.join(','));
    }
}

function buildSubscriptionRoleSearchScopeFingerprint(searchScope = getSubscriptionRoleSearchScope()) {
    if (!searchScope || !searchScope.hasSelection) {
        return 'no-werfsleutel';
    }

    const divisionPart = Array.isArray(searchScope.divisionIds)
        ? searchScope.divisionIds.join('|')
        : '';
    const mandantPart = Array.isArray(searchScope.mandants)
        ? searchScope.mandants.join('|')
        : '';

    return `division:${divisionPart};mandant:${mandantPart}`;
}

function resolveSharedNormalizeNameFragment() {
    const globalScope = typeof window !== 'undefined'
        ? window
        : (typeof globalThis !== 'undefined' ? globalThis : null);
    const helperNamespace = globalScope
        ? globalScope[LEGACY_SUBSCRIPTION_HELPERS_NAMESPACE]
        : null;
    const normalizeFromHelpers = helperNamespace && typeof helperNamespace.normalizeNameFragment === 'function'
        ? helperNamespace.normalizeNameFragment
        : null;

    if (normalizeFromHelpers) {
        return normalizeFromHelpers;
    }

    return function normalizeLocalNameFragment(value) {
        return String(value || '').replace(/[\s.]/g, '').toLowerCase();
    };
}

const BIRTHDAY_MONTHS = [
    { value: '01', label: 'Januari' },
    { value: '02', label: 'Februari' },
    { value: '03', label: 'Maart' },
    { value: '04', label: 'April' },
    { value: '05', label: 'Mei' },
    { value: '06', label: 'Juni' },
    { value: '07', label: 'Juli' },
    { value: '08', label: 'Augustus' },
    { value: '09', label: 'September' },
    { value: '10', label: 'Oktober' },
    { value: '11', label: 'November' },
    { value: '12', label: 'December' }
];

function populateBirthdayFields(prefix) {
    const daySelect = document.getElementById(`${prefix}BirthdayDay`);
    const monthSelect = document.getElementById(`${prefix}BirthdayMonth`);
    const yearSelect = document.getElementById(`${prefix}BirthdayYear`);

    if (!daySelect || !monthSelect || !yearSelect) return;

    // Populate Days
    if (daySelect.options.length <= 1) {
        for (let i = 1; i <= 31; i++) {
            const day = String(i).padStart(2, '0');
            const option = document.createElement('option');
            option.value = day;
            option.textContent = i;
            daySelect.appendChild(option);
        }
    }

    // Populate Months
    if (monthSelect.options.length <= 1) {
        BIRTHDAY_MONTHS.forEach(month => {
            const option = document.createElement('option');
            option.value = month.value;
            option.textContent = month.label;
            monthSelect.appendChild(option);
        });
    }

    // Populate Years
    if (yearSelect.options.length <= 1) {
        const currentYear = new Date(subscriptionRuntimeTiming.nowMs()).getFullYear();
        const startYear = currentYear - 120;
        for (let year = currentYear; year >= startYear; year--) {
            const option = document.createElement('option');
            option.value = year;
            option.textContent = year;
            yearSelect.appendChild(option);
        }
    }
}

function buildBirthdayValue(prefix) {
    const day = document.getElementById(`${prefix}BirthdayDay`)?.value;
    const month = document.getElementById(`${prefix}BirthdayMonth`)?.value;
    const year = document.getElementById(`${prefix}BirthdayYear`)?.value;

    // If all empty, return empty string (valid, but empty)
    if (!day && !month && !year) return '';

    // If any is missing, return null (invalid)
    if (!day || !month || !year) return null;

    // Validate date
    const date = new Date(`${year}-${month}-${day}`);
    if (isNaN(date.getTime()) || date.getDate() !== parseInt(day) || date.getMonth() + 1 !== parseInt(month)) {
        return null; // Invalid date (e.g. 31 Feb)
    }

    return `${year}-${month}-${day}`;
}

function ensureBirthdayValue(prefix, required = false) {
    const birthday = buildBirthdayValue(prefix);

    if (birthday === null) {
         showToast(translate('forms.invalidBirthday', {}, 'Voer een geldige geboortedatum in'), 'error');
         return null;
    }

    if (!birthday && required) {
        showToast(translate('forms.invalidBirthday', {}, 'Voer een geldige geboortedatum in'), 'error');
        return null;
    }

    return birthday || '';
}

function setBirthdayFields(prefix, birthday) {
    const daySelect = document.getElementById(`${prefix}BirthdayDay`);
    const monthSelect = document.getElementById(`${prefix}BirthdayMonth`);
    const yearSelect = document.getElementById(`${prefix}BirthdayYear`);

    if (!daySelect || !monthSelect || !yearSelect) return;

    if (!birthday) {
        daySelect.value = '';
        monthSelect.value = '';
        yearSelect.value = '';
        return;
    }

    const [year, month, day] = birthday.split('-');
    if (year && month && day) {
        yearSelect.value = year;
        monthSelect.value = month;
        daySelect.value = day;
    }
}

// ============================================================================
// DRY: Reusable Customer Data Form Component
// ============================================================================

/**
 * Renders a unified customer data form into a container
 * @param {string} containerId - ID of the container element
 * @param {string} prefix - Prefix for all form field IDs (e.g., 'sub', 'article', 'transfer')
 * @param {object} config - Configuration options
 * @param {boolean} config.includePhone - Include phone field (default: true)
 * @param {boolean} config.separatePhoneTypes - Render separate landline and mobile fields (default: false)
 * @param {boolean} config.includeEmail - Include email field (default: true)
 * @param {boolean} config.phoneRequired - Make phone required (default: false)
 * @param {boolean} config.emailRequired - Make email required (default: true)
 * @param {boolean} config.showSameAddressCheckbox - Show "same address" checkbox (default: false)
 */
function renderCustomerForm(containerId, prefix, config = {}) {
    const defaults = {
        includePhone: true,
        separatePhoneTypes: false,
        includeEmail: true,
        phoneRequired: false,
        emailRequired: true,
        showSameAddressCheckbox: false
    };
    const cfg = { ...defaults, ...config };
    const isSubscriptionRole = prefix === 'subRecipient' || prefix === 'subRequester';
    const hasPublicBirthdayCaption = isSubscriptionRole || prefix === 'transfer' || prefix === 'transfer2';
    const birthdayCaptionPublicAttribute = hasPublicBirthdayCaption ? ' data-feedback-public=""' : '';
    const phonePlaceholderBase = translate('forms.phonePlaceholder', {}, 'Telefoonnummer');
    const landlinePhonePlaceholderBase = translate('forms.landlinePhonePlaceholder', {}, 'Vast telefoonnummer');
    const mobilePhonePlaceholderBase = translate('forms.mobilePhonePlaceholder', {}, 'Mobiel telefoonnummer');
    const emailPlaceholderBase = translate('forms.emailPlaceholder', {}, 'E-mailadres');
    const phonePlaceholder = `${phonePlaceholderBase}${cfg.phoneRequired ? '*' : ''}`;
    const landlinePhonePlaceholder = `${landlinePhonePlaceholderBase}${cfg.phoneRequired ? '*' : ''}`;
    const mobilePhonePlaceholder = `${mobilePhonePlaceholderBase}${cfg.phoneRequired ? '*' : ''}`;
    const emailPlaceholder = `${emailPlaceholderBase}${cfg.emailRequired ? '*' : ''}`;
    let phoneFieldsMarkup = '';

    if (cfg.includePhone && cfg.separatePhoneTypes) {
        phoneFieldsMarkup = `
            <div class="customer-form-field"><label for="${prefix}LandlinePhone">${landlinePhonePlaceholder}</label><input type="tel" id="${prefix}LandlinePhone" placeholder="${landlinePhonePlaceholder}" data-feedback-sensitive="phone"></div>
            <div class="customer-form-field"><label for="${prefix}MobilePhone">${mobilePhonePlaceholder}</label><input type="tel" id="${prefix}MobilePhone" placeholder="${mobilePhonePlaceholder}" data-feedback-sensitive="phone"></div>
        `;
    } else if (cfg.includePhone) {
        phoneFieldsMarkup = `<div class="customer-form-field"><label for="${prefix}Phone">${phonePlaceholder}</label><input type="tel" id="${prefix}Phone" placeholder="${phonePlaceholder}" data-feedback-sensitive="phone" ${cfg.phoneRequired ? 'required' : ''}></div>`;
    }

    const html = `
        <h3 id="${prefix}SalutationLabel" class="form-subtitle">${translate('forms.salutationLabel', {}, 'Aanhef *')}</h3>
        <div class="aanhef-row" role="radiogroup" aria-labelledby="${prefix}SalutationLabel">
            <label><input type="radio" name="${prefix}Salutation" value="Dhr." required checked> ${translate('forms.salutationMr', {}, 'Dhr.')}</label>
            <label><input type="radio" name="${prefix}Salutation" value="Mevr."> ${translate('forms.salutationMrs', {}, 'Mevr.')}</label>
            <label><input type="radio" name="${prefix}Salutation" value="Anders"> ${translate('forms.salutationOther', {}, 'Anders')}</label>
        </div>
        
        <div class="form-row">
            <div class="customer-form-field"><label for="${prefix}Initials">${translate('forms.initialsPlaceholder', {}, 'Voorletters*')}</label><input type="text" id="${prefix}Initials" placeholder="${translate('forms.initialsPlaceholder', {}, 'Voorletters*')}" data-feedback-sensitive="name" required></div>
            <div class="customer-form-field"><label for="${prefix}MiddleName">${translate('forms.middleNamePlaceholder', {}, 'Tussenvoegsel')}</label><input type="text" id="${prefix}MiddleName" placeholder="${translate('forms.middleNamePlaceholder', {}, 'Tussenvoegsel')}" data-feedback-sensitive="name"></div>
            <div class="customer-form-field"><label for="${prefix}LastName">${translate('forms.lastNamePlaceholder', {}, 'Achternaam*')}</label><input type="text" id="${prefix}LastName" placeholder="${translate('forms.lastNamePlaceholder', {}, 'Achternaam*')}" data-feedback-sensitive="name" required></div>
        </div>

        <div class="form-group">
            <span id="${prefix}BirthdayLabel" class="form-label"${birthdayCaptionPublicAttribute}>${translate('forms.birthdayLabel', {}, 'Geboortedatum*')}</span>
            <div class="form-row" role="group" aria-labelledby="${prefix}BirthdayLabel">
                <div class="customer-form-field"><label for="${prefix}BirthdayDay">${translate('forms.birthdayDayPlaceholder', {}, 'Dag')}</label><select id="${prefix}BirthdayDay">
                    <option value="">${translate('forms.birthdayDayPlaceholder', {}, 'Dag')}</option>
                </select></div>
                <div class="customer-form-field"><label for="${prefix}BirthdayMonth">${translate('forms.birthdayMonthPlaceholder', {}, 'Maand')}</label><select id="${prefix}BirthdayMonth">
                    <option value="">${translate('forms.birthdayMonthPlaceholder', {}, 'Maand')}</option>
                </select></div>
                <div class="customer-form-field"><label for="${prefix}BirthdayYear">${translate('forms.birthdayYearPlaceholder', {}, 'Jaar')}</label><select id="${prefix}BirthdayYear">
                    <option value="">${translate('forms.birthdayYearPlaceholder', {}, 'Jaar')}</option>
                </select></div>
            </div>
        </div>

        ${renderAddressFields(prefix)}
        
        ${cfg.includePhone || cfg.includeEmail ? `
        <div class="form-row">
            ${phoneFieldsMarkup}
            ${cfg.includeEmail ? `<div class="customer-form-field"><label for="${prefix}Email">${emailPlaceholder}</label><input type="email" id="${prefix}Email" placeholder="${emailPlaceholder}" data-feedback-sensitive="email" ${cfg.emailRequired ? 'required' : ''}></div>` : ''}
        </div>
        ` : ''}
        
        ${cfg.showSameAddressCheckbox ? `
        <div class="form-group">
            <label>
                <input type="checkbox" id="${prefix}SameAddress" data-action="toggle-customer-form-address" data-action-event="change" data-arg-prefix="${prefix}">
                ${translate('forms.sameAddressAsOriginalSubscriber', {}, 'Zelfde adres als originele abonnee')}
            </label>
        </div>
        ` : ''}
    `;

    const container = document.getElementById(containerId);
    container.classList.add('customer-create-form');
    container.innerHTML = html;
    populateBirthdayFields(prefix);
}

/**
 * Gets customer data from a rendered customer form
 * @param {string} prefix - Prefix used when rendering the form
 * @returns {object} Customer data object
 */
function getCustomerFormData(prefix) {
    return {
        salutation: document.querySelector(`input[name="${prefix}Salutation"]:checked`)?.value || '',
        initials: document.getElementById(`${prefix}Initials`)?.value || '',
        middleName: document.getElementById(`${prefix}MiddleName`)?.value || '',
        lastName: document.getElementById(`${prefix}LastName`)?.value || '',
        birthday: buildBirthdayValue(prefix) || '',
        postalCode: document.getElementById(`${prefix}PostalCode`)?.value || '',
        houseNumber: document.getElementById(`${prefix}HouseNumber`)?.value || '',
        houseExt: document.getElementById(`${prefix}HouseExt`)?.value || '',
        addressExtension: document.getElementById(`${prefix}AddressExtension`)?.value || '',
        address: document.getElementById(`${prefix}Address`)?.value || '',
        city: document.getElementById(`${prefix}City`)?.value || '',
        phone: document.getElementById(`${prefix}Phone`)?.value || '',
        landlinePhone: document.getElementById(`${prefix}LandlinePhone`)?.value || '',
        mobilePhone: document.getElementById(`${prefix}MobilePhone`)?.value || '',
        email: document.getElementById(`${prefix}Email`)?.value || ''
    };
}

/**
 * Sets customer data in a rendered customer form
 * @param {string} prefix - Prefix used when rendering the form
 * @param {object} data - Customer data object
 */
function setCustomerFormData(prefix, data) {
    if (data.salutation) {
        const salutationRadio = document.querySelector(`input[name="${prefix}Salutation"][value="${data.salutation}"]`);
        if (salutationRadio) salutationRadio.checked = true;
    }
    if (data.initials !== undefined) document.getElementById(`${prefix}Initials`).value = data.initials;
    if (data.middleName) document.getElementById(`${prefix}MiddleName`).value = data.middleName;
    if (data.lastName) document.getElementById(`${prefix}LastName`).value = data.lastName;
    if (data.birthday) setBirthdayFields(prefix, data.birthday);
    if (data.postalCode) document.getElementById(`${prefix}PostalCode`).value = data.postalCode;
    if (data.houseNumber) document.getElementById(`${prefix}HouseNumber`).value = data.houseNumber;
    if (data.houseNumberAddition !== undefined && document.getElementById(`${prefix}HouseExt`)) {
        document.getElementById(`${prefix}HouseExt`).value = data.houseNumberAddition;
    } else if (data.houseExt) document.getElementById(`${prefix}HouseExt`).value = data.houseExt;
    if (data.addressExtension && document.getElementById(`${prefix}AddressExtension`)) {
        document.getElementById(`${prefix}AddressExtension`).value = data.addressExtension;
    }
    if (data.address) document.getElementById(`${prefix}Address`).value = data.address;
    if (data.city) document.getElementById(`${prefix}City`).value = data.city;
    const phoneInput = document.getElementById(`${prefix}Phone`);
    const landlinePhoneInput = document.getElementById(`${prefix}LandlinePhone`);
    const mobilePhoneInput = document.getElementById(`${prefix}MobilePhone`);

    if (data.phone && phoneInput) phoneInput.value = data.phone;
    if (data.landlinePhone && landlinePhoneInput) landlinePhoneInput.value = data.landlinePhone;
    if (data.mobilePhone && mobilePhoneInput) mobilePhoneInput.value = data.mobilePhone;
    if (data.email && document.getElementById(`${prefix}Email`)) document.getElementById(`${prefix}Email`).value = data.email;
}

/**
 * Toggles address fields visibility (for "same address" checkbox)
 * @param {string} prefix - Prefix used when rendering the form
 */
function toggleCustomerFormAddress(prefix) {
    const checkbox = document.getElementById(`${prefix}SameAddress`);
    const addressFields = ['PostalCode', 'HouseNumber', 'HouseExt', 'AddressExtension', 'Address', 'City'];
    const optionalAddressFields = ['HouseExt', 'AddressExtension'];
    
    addressFields.forEach(field => {
        const element = document.getElementById(`${prefix}${field}`);
        if (element) {
            if (checkbox.checked) {
                element.disabled = true;
                element.removeAttribute('required');
                element.style.opacity = '0.5';
            } else {
                element.disabled = false;
                if (!optionalAddressFields.includes(field)) {
                    element.setAttribute('required', '');
                }
                element.style.opacity = '1';
            }
        }
    });
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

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

    const mappedAssetPaths = typeof window !== 'undefined' && typeof window.kiwiAssetPaths === 'object'
        ? window.kiwiAssetPaths
        : null;
    const mappedAssetUrl = mappedAssetPaths && typeof mappedAssetPaths[badgeConfig.assetKey] === 'string'
        ? mappedAssetPaths[badgeConfig.assetKey].trim()
        : '';
    const basePath = typeof window !== 'undefined' && typeof window.kiwiBasePath === 'string'
        ? window.kiwiBasePath
        : '';

    return {
        brandLabel: badgeConfig.brandLabel,
        assetUrl: mappedAssetUrl || joinBasePath(basePath, badgeConfig.fallbackPath)
    };
}

function buildMandantBadgeMarkup(mandant, className = 'mandant-logo-badge') {
    const badgeConfig = resolveMandantBadgeConfig(mandant);
    if (!badgeConfig) {
        return '';
    }

    const safeBrandLabel = escapeHtml(badgeConfig.brandLabel);
    const safeAssetUrl = escapeHtml(badgeConfig.assetUrl);
    const safeClassName = escapeHtml(className);

    return `
        <span class="${safeClassName}" title="${safeBrandLabel}" aria-label="${safeBrandLabel}">
            <img src="${safeAssetUrl}" alt="${safeBrandLabel}">
        </span>
    `;
}

function resolvePersonBadgeMandant(person) {
    if (!person || typeof person !== 'object') {
        return '';
    }

    const divisionId = normalizeMandantKey(person.divisionId);
    if (divisionId && MANDANT_BADGE_CONFIG_BY_KEY[divisionId]) {
        return divisionId;
    }

    return normalizeMandantKey(person.mandant);
}

function getSubscriptionRoleConfig(role) {
    if (role === 'recipient') {
        return {
            panelId: 'recipientRolePanel',
            roleLabel: 'ontvanger',
            prefix: 'subRecipient',
            modeName: 'recipientMode',
            existingSectionId: 'recipientExistingSection',
            createSectionId: 'recipientCreateSection',
            createFormContainerId: 'recipientCreateForm',
            duplicateCheckId: 'recipientDuplicateCheck',
            searchPostalCodeId: 'recipientSearchPostalCode',
            searchHouseNumberId: 'recipientSearchHouseNumber',
            searchQueryId: 'recipientSearchQuery',
            searchCustomerNumberId: 'recipientSearchCustomerNumber',
            searchEmailId: 'recipientSearchEmail',
            searchIbanId: 'recipientSearchIban',
            searchBirthDateId: 'recipientSearchBirthDate',
            searchPhoneId: 'recipientSearchPhone',
            searchButtonId: 'recipientSearchButton',
            searchResultsId: 'recipientSearchResults',
            selectedPersonId: 'recipientSelectedPerson'
        };
    }

    if (role === 'requester') {
        return {
            panelId: 'requesterRolePanel',
            roleLabel: 'aanvrager/betaler',
            prefix: 'subRequester',
            modeName: 'requesterMode',
            existingSectionId: 'requesterExistingSection',
            createSectionId: 'requesterCreateSection',
            createFormContainerId: 'requesterCreateForm',
            duplicateCheckId: 'requesterDuplicateCheck',
            searchPostalCodeId: 'requesterSearchPostalCode',
            searchHouseNumberId: 'requesterSearchHouseNumber',
            searchQueryId: 'requesterSearchQuery',
            searchCustomerNumberId: 'requesterSearchCustomerNumber',
            searchEmailId: 'requesterSearchEmail',
            searchIbanId: 'requesterSearchIban',
            searchBirthDateId: 'requesterSearchBirthDate',
            searchPhoneId: 'requesterSearchPhone',
            searchButtonId: 'requesterSearchButton',
            searchResultsId: 'requesterSearchResults',
            selectedPersonId: 'requesterSelectedPerson'
        };
    }

    return null;
}

function buildPersonDisplayName(person) {
    if (!person) {
        return '';
    }
    const middleName = person.middleName ? `${person.middleName} ` : '';
    return `${person.firstName || ''} ${middleName}${person.lastName || ''}`.trim();
}

function buildPersonDisplayAddress(person) {
    if (!person) {
        return '';
    }
    const postalCode = (person.postalCode || '').trim();
    const city = (person.city || '').trim();
    if (!postalCode && !city) {
        return '';
    }
    return `${postalCode} ${city}`.trim();
}

function isSubscriptionApiPerson(person) {
    return String(person && person.sourceSystem || '').trim() === 'subscription-api';
}

function syncSubscriptionRecipientIban(person, options = {}) {
    const ibanInput = document.getElementById('subIBAN');
    if (!ibanInput || !('value' in ibanInput)) {
        return;
    }

    const iban = String(person && person.iban || '').trim();
    if (!iban) {
        return;
    }

    if (options.force !== true && String(ibanInput.value || '').trim() !== '') {
        return;
    }

    ibanInput.value = iban;
}

function buildExistingPersonSnapshot(selectedPerson) {
    if (!selectedPerson || typeof selectedPerson !== 'object') {
        return null;
    }

    const snapshot = {
        salutation: String(selectedPerson.salutation || '').trim(),
        firstName: String(selectedPerson.firstName || '').trim(),
        middleName: String(selectedPerson.middleName || '').trim(),
        lastName: String(selectedPerson.lastName || '').trim(),
        birthday: String(selectedPerson.birthday || '').trim(),
        personNumber: String(selectedPerson.personNumber || '').trim(),
        postalCode: String(selectedPerson.postalCode || '').trim(),
        houseNumber: String(selectedPerson.houseNumber || '').trim(),
        houseNumberAddition: String(selectedPerson.houseNumberAddition || '').trim(),
        address: String(selectedPerson.address || '').trim(),
        city: String(selectedPerson.city || '').trim(),
        email: String(selectedPerson.email || '').trim(),
        phone: String(selectedPerson.phone || '').trim(),
        landlinePhone: String(selectedPerson.landlinePhone || '').trim(),
        mobilePhone: String(selectedPerson.mobilePhone || '').trim(),
        optinEmail: String(selectedPerson.optinEmail || '').trim(),
        optinPhone: String(selectedPerson.optinPhone || '').trim(),
        optinPost: String(selectedPerson.optinPost || '').trim(),
        iban: String(selectedPerson.iban || '').trim(),
        credentialKey: String(selectedPerson.credentialKey || '').trim(),
        credentialTitle: String(selectedPerson.credentialTitle || '').trim(),
        mandant: String(selectedPerson.mandant || '').trim(),
        sourceSystem: String(selectedPerson.sourceSystem || '').trim(),
        supportsPersonLookup: Boolean(selectedPerson.supportsPersonLookup)
    };

    const addressExtension = String(selectedPerson.addressExtension || '').trim();
    const street = String(selectedPerson.street || '').trim();
    if (addressExtension && street) {
        snapshot.addressExtension = addressExtension;
        snapshot.street = street;
    }

    return snapshot;
}

function buildSubscriptionRolePersonDetailUrl(selectedPerson) {
    if (!selectedPerson || selectedPerson.id === undefined || selectedPerson.id === null || !window.kiwiApi) {
        return '';
    }

    const credentialKey = String(selectedPerson.credentialKey || '').trim();
    if (!credentialKey) {
        return '';
    }

    const params = new URLSearchParams({
        credentialKey
    });
    const sourceSystem = String(selectedPerson.sourceSystem || '').trim();
    if (sourceSystem) {
        params.set('sourceSystem', sourceSystem);
    }
    const divisionId = String(selectedPerson.divisionId || '').trim();
    if (divisionId) {
        params.set('divisionId', divisionId);
    }
    const mandant = String(selectedPerson.mandant || '').trim();
    if (mandant) {
        params.set('mandant', mandant);
    }

    return `${personsApiUrl}/${encodeURIComponent(String(selectedPerson.id))}?${params.toString()}`;
}

function buildSubscriptionRoleRequestHeaders(selectedPerson) {
    return {
        'X-Kiwi-Customer-Person-Id': String(selectedPerson.personId || selectedPerson.id || '').trim(),
        'X-Kiwi-Customer-Credential-Key': String(selectedPerson.credentialKey || '').trim(),
        'X-Kiwi-Customer-Source-System': String(selectedPerson.sourceSystem || 'kiwi').trim(),
        'X-Kiwi-Customer-Division-Id': String(selectedPerson.divisionId || '').trim(),
        'X-Kiwi-Customer-Mandant': String(selectedPerson.mandant || '').trim()
    };
}

function subscriptionRoleSelectionIsCurrent(role, selectedPerson) {
    const currentSelection = subscriptionRoleState[role]?.selectedPerson;
    if (!currentSelection) {
        return false;
    }

    const currentId = String(currentSelection.personId || currentSelection.id || '').trim();
    const selectedId = String(selectedPerson.personId || selectedPerson.id || '').trim();
    const currentCredential = String(currentSelection.credentialKey || '').trim();
    const selectedCredential = String(selectedPerson.credentialKey || '').trim();

    return currentSelection === selectedPerson && currentId === selectedId && currentCredential === selectedCredential;
}

function sameSubscriptionPerson(left, right) {
    const helpers = getSubscriptionRuntimeGlobalScope()?.[LEGACY_SUBSCRIPTION_HELPERS_NAMESPACE];
    return helpers?.sameSubscriptionPerson?.(left, right) === true;
}

function captureSubscriptionRoleContext(role) {
    const session = window.kiwiCustomerWorkSession;
    const context = session?.getRequestContext?.();
    const version = subscriptionRoleSearchVersions[role];
    const scope = buildSubscriptionRoleSearchScopeFingerprint();
    return () => subscriptionRoleSearchVersions[role] === version
        && buildSubscriptionRoleSearchScopeFingerprint() === scope
        && (!context || session.isCurrent(context));
}

function reusableCustomerMatchesSubscriptionScope(person) {
    if (!personMatchesSubscriptionRoleSearchScope(person)) return false;
    const scope = getSubscriptionRoleSearchScope();
    const mandant = normalizeSubscriptionRoleScopeValue(person.mandant);
    // A shared division never authorizes reuse across explicitly different mandants.
    return !mandant || scope.mandants.length === 0 || scope.mandants.includes(mandant);
}

function renderSubscriptionRoleReuse(role) {
    const button = document.getElementById(`${role}ReuseCustomer`);
    if (!button) return;
    const selected = subscriptionRoleState[role].selectedPerson;
    const canReuse = currentCustomer && getSubscriptionRoleSearchScope().hasSelection
        && reusableCustomerMatchesSubscriptionScope(currentCustomer);
    button.hidden = !canReuse || sameSubscriptionPerson(selected, currentCustomer);
    button.style.display = button.hidden ? 'none' : '';
}

function useActiveCustomerForSubscriptionRole(role) {
    if (!getSubscriptionRoleConfig(role) || !currentCustomer
        || !getSubscriptionRoleSearchScope().hasSelection
        || !reusableCustomerMatchesSubscriptionScope(currentCustomer)) return;
    setSubscriptionRoleMode(role, 'existing');
    selectSubscriptionRoleCustomer(role, { ...currentCustomer });
}

function mergeSubscriptionRoleSelectedPerson(selectedPerson, detailPayload) {
    if (!selectedPerson || typeof selectedPerson !== 'object') {
        return detailPayload;
    }

    return {
        ...selectedPerson,
        ...(detailPayload && typeof detailPayload === 'object' ? detailPayload : {})
    };
}

function subscriptionRoleDetailMatchesSelection(selectedPerson, detailPayload) {
    if (!detailPayload || typeof detailPayload !== 'object') return false;
    const identityFields = ['id', 'credentialKey', 'sourceSystem', 'divisionId', 'mandant'];
    return identityFields.every((field) => {
        const selectedValue = String(selectedPerson[field] || '').trim();
        const detailValue = String(detailPayload[field] || '').trim();
        return !selectedValue || !detailValue || selectedValue === detailValue;
    });
}

async function hydrateSubscriptionRoleSelectedPerson(role) {
    const roleState = subscriptionRoleState[role];
    const selectedPerson = roleState ? roleState.selectedPerson : null;
    if (!selectedPerson || !isSubscriptionApiPerson(selectedPerson) || !window.kiwiApi) {
        return;
    }

    const detailUrl = buildSubscriptionRolePersonDetailUrl(selectedPerson);
    if (!detailUrl) {
        return;
    }

    const isCurrent = captureSubscriptionRoleContext(role);
    const cfg = getSubscriptionRoleConfig(role);
    const originalForm = JSON.stringify(getCustomerFormData(cfg.prefix));
    try {
        const detailPayload = await window.kiwiApi.get(detailUrl, {
            headers: buildSubscriptionRoleRequestHeaders(selectedPerson)
        });
        if (!isCurrent() || !subscriptionRoleSelectionIsCurrent(role, selectedPerson)) {
            return;
        }
        if (!subscriptionRoleDetailMatchesSelection(selectedPerson, detailPayload)) return;
        const hydratedPerson = mergeSubscriptionRoleSelectedPerson(selectedPerson, detailPayload);
        subscriptionRoleState[role].selectedPerson = hydratedPerson;
        // Role enrichment stays separate from the active customer's source cache.
        // Late detail responses must not erase work already entered in the editor.
        if (originalForm === JSON.stringify(getCustomerFormData(cfg.prefix))) {
            populateSubscriptionRoleEditor(role);
        }
        renderSubscriptionRoleSelectedPerson(role);

        if (role === 'recipient') {
            syncSubscriptionRecipientIban(hydratedPerson);
            if (subscriptionRoleState.requesterSameAsRecipient) {
                renderRequesterSameSummary();
            }
        }
    } catch (error) {
        // Keep the selected person usable even when detail enrichment is unavailable.
    }
}

function resolvePersonReferenceValue(personOrId) {
    if (personOrId && typeof personOrId === 'object') {
        const referenceCandidates = [
            personOrId.personId,
            personOrId.personNumber,
            personOrId.id
        ];

        for (const candidate of referenceCandidates) {
            const normalizedCandidate = String(candidate || '').trim();
            if (normalizedCandidate) {
                return normalizedCandidate;
            }
        }

        return '';
    }

    return String(personOrId || '').trim();
}

function formatPersonReference(personOrId) {
    const referenceValue = resolvePersonReferenceValue(personOrId);
    if (!referenceValue) {
        return translate('common.personWithoutReference', {}, 'persoon');
    }

    return translate('subscription.personReference', { personId: referenceValue }, `Abon.nr ${referenceValue}`);
}

function renderSubscriptionRoleSelectedPerson(role) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) return;

    const selectedNode = document.getElementById(cfg.selectedPersonId);
    if (!selectedNode) return;

    const selectedPerson = subscriptionRoleState[role].selectedPerson;
    renderSubscriptionRoleReuse(role);
    if (!selectedPerson || selectedPerson.id === undefined || selectedPerson.id === null) {
        selectedNode.classList.add('empty');
        selectedNode.textContent = role === 'recipient'
            ? translate('subscription.recipientNotSelected', {}, 'Geen ontvanger geselecteerd')
            : translate('subscription.requesterNotSelected', {}, 'Geen aanvrager/betaler geselecteerd');
        return;
    }

    const name = escapeHtml(buildPersonDisplayName(selectedPerson) || formatPersonReference(selectedPerson));
    const address = escapeHtml(buildPersonDisplayAddress(selectedPerson));
    const personId = escapeHtml(formatPersonReference(selectedPerson));
    const addressLine = address ? ` · ${address}` : '';
    const mandantBadgeMarkup = buildMandantBadgeMarkup(resolvePersonBadgeMandant(selectedPerson), 'mandant-logo-badge mandant-logo-badge--compact');
    selectedNode.classList.remove('empty');
    selectedNode.innerHTML = `
        <span class="party-person-main">
            <strong data-feedback-sensitive="name">${name}</strong>
            ${mandantBadgeMarkup}
        </span>
        <div class="party-selected-person-meta">
            <span data-feedback-sensitive="id">${personId}</span><span data-feedback-sensitive="address">${addressLine}</span>
        </div>
    `;
}

function renderRequesterSameSummary() {
    const summaryNode = document.getElementById('requesterSameSummary');
    if (!summaryNode) return;

    if (!subscriptionRoleState.requesterSameAsRecipient) {
        summaryNode.textContent = '';
        return;
    }

    const recipient = subscriptionRoleState.recipient.selectedPerson;
    if (recipient && recipient.id !== undefined && recipient.id !== null) {
        const name = escapeHtml(buildPersonDisplayName(recipient) || formatPersonReference(recipient));
        const recipientBadgeMarkup = buildMandantBadgeMarkup(resolvePersonBadgeMandant(recipient), 'mandant-logo-badge mandant-logo-badge--compact');
        const requesterFollowsRecipientLabel = translate(
            'subscription.requesterFollowsRecipientIntro',
            {},
            'Aanvrager/betaler volgt de ontvanger:'
        );
        summaryNode.innerHTML = `${escapeHtml(requesterFollowsRecipientLabel)} <span class="party-person-main"><strong data-feedback-sensitive="name">${name}</strong>${recipientBadgeMarkup}</span> · <span data-feedback-sensitive="id">${escapeHtml(formatPersonReference(recipient))}</span>.`;
        return;
    }

    if (subscriptionRoleState.recipient.mode === 'create') {
        const initials = document.getElementById('subRecipientInitials')?.value?.trim() || '';
        const middleName = document.getElementById('subRecipientMiddleName')?.value?.trim() || '';
        const lastName = document.getElementById('subRecipientLastName')?.value?.trim() || '';
        const composedName = [initials, middleName, lastName].filter(Boolean).join(' ');
        if (composedName) {
            const safeComposedName = escapeHtml(composedName);
            summaryNode.innerHTML = translate(
                'subscription.requesterFollowsNewRecipient',
                { name: safeComposedName },
                `Aanvrager/betaler volgt de nieuwe ontvanger: <strong data-feedback-sensitive="name">${safeComposedName}</strong>.`
            );
            return;
        }
    }

    summaryNode.textContent = translate(
        'subscription.requesterFollowsSelectedRecipient',
        {},
        'Aanvrager/betaler volgt de geselecteerde ontvanger.'
    );
}

function collectSubscriptionRoleControls(role) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) {
        return [];
    }

    const controls = [];
    const seenControls = new Set();
    const rememberControl = (control) => {
        if (!control || seenControls.has(control)) {
            return;
        }

        seenControls.add(control);
        controls.push(control);
    };

    rememberControl(document.getElementById(cfg.searchQueryId));
    rememberControl(document.getElementById(cfg.searchButtonId));
    rememberControl(document.querySelector(`input[name="${cfg.modeName}"][value="existing"]`));
    rememberControl(document.querySelector(`input[name="${cfg.modeName}"][value="create"]`));

    if (role === 'requester') {
        rememberControl(document.getElementById('requesterSameAsRecipient'));
    }

    const panelNode = document.getElementById(cfg.panelId);
    if (panelNode && typeof panelNode.querySelectorAll === 'function') {
        panelNode.querySelectorAll('input, button, select, textarea').forEach(rememberControl);
    }

    return controls;
}

function personMatchesSubscriptionRoleSearchScope(person, searchScope = getSubscriptionRoleSearchScope()) {
    if (!person || typeof person !== 'object') {
        return false;
    }

    if (!isSubscriptionApiPerson(person)) {
        return true;
    }

    if (!searchScope || !searchScope.hasSelection) {
        return false;
    }

    const personDivisionId = normalizeSubscriptionRoleScopeValue(person.divisionId);
    const personMandant = normalizeSubscriptionRoleScopeValue(person.mandant);
    const matchesDivisionScope = searchScope.divisionIds.includes(personDivisionId);
    const matchesMandantScope = searchScope.mandants.includes(personMandant);

    return matchesDivisionScope || matchesMandantScope;
}

function updateSubscriptionRoleSearchAvailability() {
    const searchScope = getSubscriptionRoleSearchScope();
    const shouldDisableControls = !searchScope.hasSelection;

    for (const role of ['recipient', 'requester']) {
        const cfg = getSubscriptionRoleConfig(role);
        if (!cfg) {
            continue;
        }

        const panelNode = document.getElementById(cfg.panelId);
        if (panelNode) {
            panelNode.setAttribute('aria-disabled', shouldDisableControls ? 'true' : 'false');
        }

        for (const control of collectSubscriptionRoleControls(role)) {
            if ('disabled' in control) {
                const hiddenRequesterField = role === 'requester' && subscriptionRoleState.requesterSameAsRecipient
                    && control !== document.getElementById('requesterSameAsRecipient');
                control.disabled = shouldDisableControls || hiddenRequesterField;
            }
        }
        renderSubscriptionRoleReuse(role);
        renderSubscriptionRoleSearchPending(role);

        if (shouldDisableControls) {
            subscriptionRoleState[role].searchResults = [];
            renderSubscriptionRoleSearchResults(role);

            if (subscriptionRoleState[role].mode === 'create') {
                resetSubscriptionDuplicateRoleState(role);
            }
        } else if (subscriptionRoleState[role].mode === 'create') {
            void evaluateSubscriptionDuplicateRole(role);
        }
    }

    if (subscriptionRoleState.requesterSameAsRecipient) {
        renderRequesterSameSummary();
    }
}

function clearSubscriptionRoleCreateForm(role) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) return;

    const formContainer = document.getElementById(cfg.createFormContainerId);
    if (!formContainer) return;

    formContainer.innerHTML = '';
    clearSubscriptionDuplicateUi(role);
}

function ensureSubscriptionRoleCreateForm(role) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) return;

    const formContainer = document.getElementById(cfg.createFormContainerId);
    if (!formContainer) return;

    if (formContainer.childElementCount === 0) {
        renderCustomerForm(cfg.createFormContainerId, cfg.prefix, {
            includePhone: true,
            separatePhoneTypes: true,
            includeEmail: true,
            phoneRequired: false,
            emailRequired: true
        });
    }

    if (subscriptionRoleState[role].mode === 'create') bindSubscriptionDuplicateListeners(role);
}

function syncSubscriptionMarketingPreferences(savedNewPerson = null) {
    const recipient = subscriptionRoleState.recipient;
    const isExisting = recipient.mode === 'existing';
    const person = isExisting ? recipient.selectedPerson : savedNewPerson;

    // These fields belong to the recipient; existing preferences are not edited by an order.
    for (const channel of ['Email', 'Phone', 'Post']) {
        const value = person?.[`optin${channel}`];
        const selectedValue = value === 'yes' || value === 'no' ? value : '';
        for (const input of document.querySelectorAll(`input[name="subOptin${channel}"]`)) {
            input.checked = input.value === selectedValue;
            input.disabled = isExisting;
        }
    }
}

function populateSubscriptionRoleEditor(role) {
    const cfg = getSubscriptionRoleConfig(role);
    const person = subscriptionRoleState[role].selectedPerson;
    if (!person) return;

    clearSubscriptionRoleCreateForm(role);
    ensureSubscriptionRoleCreateForm(role);
    document.getElementById(cfg.createSectionId).style.display = 'block';
    const suffix = [person.houseNumber, person.houseNumberAddition].filter(Boolean).join(' ');
    const address = String(person.address || '').trim();
    const street = person.street || (suffix && address.endsWith(` ${suffix}`)
        ? address.slice(0, -suffix.length - 1) : address);
    const middleName = String(person.middleName || '').trim();
    const lastName = String(person.lastName || '').trim();
    setCustomerFormData(cfg.prefix, {
        ...person,
        initials: person.initials || person.firstName || '',
        lastName: middleName && lastName.startsWith(`${middleName} `)
            ? lastName.slice(middleName.length + 1) : lastName,
        address: street
    });
    if (role === 'recipient') syncSubscriptionMarketingPreferences();
    updateSubscriptionRoleSearchAvailability();
}

function setSubscriptionRoleMode(role, mode) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) return;

    subscriptionRoleSearchVersions[role] += 1;
    subscriptionRoleState[role].searchResults = [];
    renderSubscriptionRoleSearchResults(role);
    subscriptionRoleState[role].mode = mode === 'create' ? 'create' : 'existing';

    const modeRadio = document.querySelector(`input[name="${cfg.modeName}"][value="${subscriptionRoleState[role].mode}"]`);
    if (modeRadio) {
        modeRadio.checked = true;
    }

    const existingSection = document.getElementById(cfg.existingSectionId);
    const createSection = document.getElementById(cfg.createSectionId);
    if (existingSection) existingSection.style.display = subscriptionRoleState[role].mode === 'existing' ? 'block' : 'none';
    if (createSection) createSection.style.display = subscriptionRoleState[role].mode === 'create' ? 'block' : 'none';

    if (subscriptionRoleState[role].mode === 'create') {
        clearSubscriptionRoleCreateForm(role);
        ensureSubscriptionRoleCreateForm(role);
        subscriptionRoleState[role].selectedPerson = null;
        renderSubscriptionRoleSelectedPerson(role);
    } else {
        resetSubscriptionDuplicateRoleState(role);
        clearSubscriptionRoleCreateForm(role);
        populateSubscriptionRoleEditor(role);
    }
    renderSubscriptionRoleSelectedPerson(role);
    const search = document.getElementById(`${role}PersonSearch`);
    if (search) search.open = !subscriptionRoleState[role].selectedPerson;

    if (role === 'recipient') syncSubscriptionMarketingPreferences();

    if (role === 'recipient' && subscriptionRoleState.requesterSameAsRecipient) {
        renderRequesterSameSummary();
    }

    updateSubscriptionRoleSearchAvailability();
}

function toggleRequesterSameAsRecipient() {
    const sameCheckbox = document.getElementById('requesterSameAsRecipient');
    const requesterDetails = document.getElementById('requesterRoleDetails');
    const sameSummary = document.getElementById('requesterSameSummary');
    if (!sameCheckbox) {
        return;
    }

    subscriptionRoleState.requesterSameAsRecipient = sameCheckbox.checked;
    if (requesterDetails) {
        requesterDetails.style.display = sameCheckbox.checked ? 'none' : 'block';
    }
    if (sameSummary) {
        sameSummary.style.display = sameCheckbox.checked ? 'block' : 'none';
    }

    if (sameCheckbox.checked) {
        subscriptionRoleSearchVersions.requester += 1;
        subscriptionRoleState.requester.searchResults = [];
        renderSubscriptionRoleSearchResults('requester');
        resetSubscriptionDuplicateRoleState('requester');
        renderRequesterSameSummary();
    } else if (subscriptionRoleState.requester.mode === 'create') {
        ensureSubscriptionRoleCreateForm('requester');
    }

    updateSubscriptionRoleSearchAvailability();
}

function getSelectedSubscriptionRolePersonId(role) {
    const selectedPerson = subscriptionRoleState[role]?.selectedPerson;
    if (!selectedPerson || selectedPerson.id === undefined || selectedPerson.id === null) {
        return null;
    }

    const personId = Number(selectedPerson.id);
    return Number.isFinite(personId) ? personId : null;
}

function hasSameSelectedExistingRecipientAndRequester() {
    const recipientIsExisting = subscriptionRoleState.recipient.mode === 'existing';
    const requesterIsExisting = subscriptionRoleState.requester.mode === 'existing';
    if (!recipientIsExisting || !requesterIsExisting) {
        return false;
    }

    const recipientId = getSelectedSubscriptionRolePersonId('recipient');
    const requesterId = getSelectedSubscriptionRolePersonId('requester');
    if (recipientId === null || requesterId === null) {
        return false;
    }

    return sameSubscriptionPerson(subscriptionRoleState.recipient.selectedPerson, subscriptionRoleState.requester.selectedPerson);
}

function normalizeRequesterSameAsRecipientSelection(options = {}) {
    const { silent = false } = options;
    if (subscriptionRoleState.requesterSameAsRecipient) {
        return false;
    }

    if (!hasSameSelectedExistingRecipientAndRequester()) {
        return false;
    }

    const sameCheckbox = document.getElementById('requesterSameAsRecipient');
    if (sameCheckbox && !sameCheckbox.checked) {
        sameCheckbox.checked = true;
    }

    toggleRequesterSameAsRecipient();

    if (!silent) {
        showToast(
            translate(
                'subscription.samePersonAutoEnabled',
                {},
                'Ontvanger en aanvrager zijn dezelfde persoon. "Zelfde persoon als ontvanger" is automatisch ingeschakeld.'
            ),
            'info'
        );
    }

    return true;
}

function normalizeRoleSearchQuery(value) {
    return String(value || '').trim();
}

function getSubscriptionDuplicateRoleState(role) {
    return subscriptionDuplicateState[role] || null;
}

function clearSubscriptionDuplicateDebounceTimer(roleDuplicateState) {
    if (!roleDuplicateState || !roleDuplicateState.debounceTimer) {
        return;
    }
    window.clearTimeout(roleDuplicateState.debounceTimer);
    roleDuplicateState.debounceTimer = null;
}

function clearSubscriptionDuplicateUi(role) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) return;

    const duplicateNode = document.getElementById(cfg.duplicateCheckId);
    if (!duplicateNode) return;

    duplicateNode.classList.add('hidden');
    duplicateNode.innerHTML = '';
}

function resetSubscriptionDuplicateRoleState(role) {
    const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
    if (!roleDuplicateState) {
        return;
    }

    clearSubscriptionDuplicateDebounceTimer(roleDuplicateState);
    roleDuplicateState.requestVersion += 1;
    roleDuplicateState.lastApiStartedAt = 0;
    roleDuplicateState.lastApiFingerprint = '';
    roleDuplicateState.lastFingerprint = 'none';
    roleDuplicateState.acknowledgedFingerprint = '';
    roleDuplicateState.expandedFingerprint = '';
    roleDuplicateState.isExpanded = false;
    roleDuplicateState.isChecking = false;
    roleDuplicateState.apiWarning = '';
    roleDuplicateState.cache = {};
    roleDuplicateState.resolvedFingerprints = {};
    roleDuplicateState.strongMatches = [];
    clearSubscriptionDuplicateUi(role);
}

function resetAllSubscriptionDuplicateStates() {
    resetSubscriptionDuplicateRoleState('recipient');
    resetSubscriptionDuplicateRoleState('requester');
}

function normalizeDuplicatePostalCode(value) {
    return String(value || '').replace(/\s+/g, '').toUpperCase();
}

function normalizeDuplicateHouseToken(houseNumber, houseExt = '') {
    const combined = `${String(houseNumber || '').trim()}${String(houseExt || '').trim()}`;
    return combined.replace(/\s+/g, '').toUpperCase();
}

function normalizeDuplicateEmail(value) {
    return String(value || '').trim().toLowerCase();
}

function normalizeDuplicateLastName(value) {
    const normalizeName = resolveSharedNormalizeNameFragment();
    return normalizeName(String(value || '').trim());
}

function buildSubscriptionDuplicateFingerprint(normalizedInput) {
    if (
        normalizedInput.postalCode
        && normalizedInput.houseToken
        && normalizedInput.lastNameNormalized
    ) {
        return `address:${normalizedInput.postalCode}:${normalizedInput.houseToken}:${normalizedInput.lastNameNormalized}`;
    }

    if (normalizedInput.email) {
        return `email:${normalizedInput.email}`;
    }

    if (normalizedInput.phoneDigits.length >= 9 && normalizedInput.lastNameNormalized) {
        return `phone:${normalizedInput.phoneDigits}:${normalizedInput.lastNameNormalized}`;
    }

    return 'none';
}

function normalizeSubscriptionDuplicateInput(data) {
    const lastNameRaw = String(data.lastName || '').trim();
    const middleNameRaw = String(data.middleName || '').trim();
    const postalCode = normalizeDuplicatePostalCode(data.postalCode);
    const houseToken = normalizeDuplicateHouseToken(data.houseNumber, data.houseExt);
    const email = normalizeDuplicateEmail(data.email);
    const phone = data.mobilePhone || data.landlinePhone || data.phone;
    const phoneDigits = normalizePhone(String(phone || ''));
    const lastNameNormalized = normalizeDuplicateLastName(lastNameRaw);
    const fullLastNameNormalized = normalizeDuplicateLastName(`${middleNameRaw} ${lastNameRaw}`.trim());

    return {
        lastNameRaw,
        middleNameRaw,
        postalCode,
        houseToken,
        email,
        phoneDigits,
        lastNameNormalized,
        fullLastNameNormalized,
        fingerprint: buildSubscriptionDuplicateFingerprint({
            postalCode,
            houseToken,
            email,
            phoneDigits,
            lastNameNormalized
        })
    };
}

function collectSubscriptionRoleDuplicateInput(role) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) {
        return null;
    }

    const roleState = subscriptionRoleState[role];
    if (!roleState || roleState.mode !== 'create') {
        return null;
    }

    const data = getCustomerFormData(cfg.prefix);
    const normalizedInput = normalizeSubscriptionDuplicateInput(data);
    if (normalizedInput.fingerprint === 'none') {
        return normalizedInput;
    }

    return {
        ...normalizedInput,
        fingerprint: `${normalizedInput.fingerprint}::${buildSubscriptionRoleSearchScopeFingerprint()}`
    };
}

function buildSubscriptionDuplicateApiRequest(normalizedInput) {
    if (!normalizedInput || normalizedInput.fingerprint === 'none') {
        return null;
    }

    const searchScope = getSubscriptionRoleSearchScope();
    if (!searchScope.hasSelection) {
        return null;
    }

    const params = new URLSearchParams({
        page: '1',
        pageSize: String(DUPLICATE_CHECK_FETCH_LIMIT),
        sortBy: 'name'
    });

    if (normalizedInput.fingerprint.startsWith('address:')) {
        params.set('postalCode', normalizedInput.postalCode);
        params.set('houseNumber', normalizedInput.houseToken);
        params.set('name', normalizedInput.lastNameRaw.toLowerCase());
    } else if (normalizedInput.fingerprint.startsWith('email:')) {
        params.set('email', normalizedInput.email);
    } else if (normalizedInput.fingerprint.startsWith('phone:')) {
        params.set('phone', normalizedInput.phoneDigits);
    } else {
        return null;
    }

    appendSubscriptionRoleSearchScope(params, searchScope);

    return {
        fingerprint: normalizedInput.fingerprint,
        params
    };
}

function normalizeCandidateHouseToken(candidate) {
    return normalizeDuplicateHouseToken(candidate.houseNumber, candidate.houseExt || '');
}

function isStrongDuplicateCandidate(candidate, normalizedInput) {
    if (!candidate || !normalizedInput) {
        return false;
    }

    const candidateEmail = normalizeDuplicateEmail(candidate.email);
    const candidatePhone = normalizePhone(String(candidate.phone || ''));
    const candidatePostalCode = normalizeDuplicatePostalCode(candidate.postalCode);
    const candidateHouseToken = normalizeCandidateHouseToken(candidate);
    const candidateLastName = normalizeDuplicateLastName(candidate.lastName);

    const emailMatch = Boolean(
        normalizedInput.email
        && candidateEmail
        && normalizedInput.email === candidateEmail
    );

    const phoneMatch = Boolean(
        normalizedInput.phoneDigits.length >= 9
        && candidatePhone
        && normalizedInput.phoneDigits === candidatePhone
    );

    const lastNameMatches = Boolean(
        candidateLastName
        && (
            candidateLastName === normalizedInput.lastNameNormalized
            || (normalizedInput.fullLastNameNormalized && candidateLastName === normalizedInput.fullLastNameNormalized)
        )
    );

    const addressMatch = Boolean(
        normalizedInput.postalCode
        && normalizedInput.houseToken
        && normalizedInput.lastNameNormalized
        && candidatePostalCode === normalizedInput.postalCode
        && candidateHouseToken === normalizedInput.houseToken
        && lastNameMatches
    );

    return emailMatch || phoneMatch || addressMatch;
}

function findStrongDuplicateMatches(normalizedInput, persons) {
    if (!normalizedInput || !Array.isArray(persons) || persons.length === 0) {
        return [];
    }

    const matches = [];
    const seenIds = new Set();
    for (const person of persons) {
        if (!person || person.id === undefined || person.id === null) {
            continue;
        }
        const personId = Number(person.id);
        if (seenIds.has(personId)) {
            continue;
        }
        if (!isStrongDuplicateCandidate(person, normalizedInput)) {
            continue;
        }
        seenIds.add(personId);
        matches.push(person);
    }

    return matches;
}

function mergeDuplicateMatchLists(primaryMatches, secondaryMatches) {
    const merged = [];
    const seenIds = new Set();

    for (const candidate of [...(primaryMatches || []), ...(secondaryMatches || [])]) {
        if (!candidate || candidate.id === undefined || candidate.id === null) {
            continue;
        }
        const candidateId = Number(candidate.id);
        if (seenIds.has(candidateId)) {
            continue;
        }
        seenIds.add(candidateId);
        merged.push(candidate);
    }

    return merged;
}

function getFreshSubscriptionDuplicateCacheEntry(roleDuplicateState, fingerprint) {
    if (!roleDuplicateState || !fingerprint || fingerprint === 'none') {
        return null;
    }

    const cacheEntry = roleDuplicateState.cache[fingerprint];
    if (!cacheEntry) {
        return null;
    }

    if (subscriptionRuntimeTiming.nowMs() - cacheEntry.cachedAt > DUPLICATE_CHECK_CACHE_TTL_MS) {
        delete roleDuplicateState.cache[fingerprint];
        return null;
    }

    return cacheEntry;
}

function refreshSubscriptionDuplicateMatches(role, normalizedInput) {
    const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
    if (!roleDuplicateState || !normalizedInput) {
        return [];
    }

    const cacheEntry = getFreshSubscriptionDuplicateCacheEntry(roleDuplicateState, normalizedInput.fingerprint);
    const cachedStrongMatches = cacheEntry ? cacheEntry.matches : [];

    // Phase 9: duplicate detection must follow the same backend route/data source
    // as regular person search instead of mixing in local session/PoC customers.
    roleDuplicateState.strongMatches = mergeDuplicateMatchLists([], cachedStrongMatches);
    return roleDuplicateState.strongMatches;
}

function renderSubscriptionDuplicateCheck(role) {
    const cfg = getSubscriptionRoleConfig(role);
    const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
    if (!cfg || !roleDuplicateState) return;

    const duplicateNode = document.getElementById(cfg.duplicateCheckId);
    if (!duplicateNode) return;

    const roleState = subscriptionRoleState[role];
    if (!roleState || roleState.mode !== 'create') {
        clearSubscriptionDuplicateUi(role);
        return;
    }

    const matches = roleDuplicateState.strongMatches || [];
    const hasMatches = matches.length > 0;
    const hasFingerprint = roleDuplicateState.lastFingerprint !== 'none';
    const shouldShowChecking = hasFingerprint && roleDuplicateState.isChecking;
    const shouldShowWarning = Boolean(roleDuplicateState.apiWarning);

    if (!hasMatches && !shouldShowChecking && !shouldShowWarning) {
        clearSubscriptionDuplicateUi(role);
        return;
    }

    duplicateNode.classList.remove('hidden');

    if (!hasMatches) {
        const checkingLine = shouldShowChecking
            ? `<div class="subscription-duplicate-inline-status">${escapeHtml(translate('subscription.duplicateCheck.checking', {}, 'Zoeken naar bestaande personen...'))}</div>`
            : '';
        const warningLine = shouldShowWarning
            ? `<div class="subscription-duplicate-inline-status muted">${escapeHtml(roleDuplicateState.apiWarning)}</div>`
            : '';
        duplicateNode.innerHTML = `${checkingLine}${warningLine}`;
        return;
    }

    const isExpanded = roleDuplicateState.isExpanded && roleDuplicateState.expandedFingerprint === roleDuplicateState.lastFingerprint;
    const toggleLabel = isExpanded
        ? translate('subscription.duplicateCheck.hideMatches', {}, 'Verberg matches')
        : translate('subscription.duplicateCheck.showMatches', {}, 'Toon matches');
    const duplicateTitle = translate(
        'subscription.duplicateCheck.possibleFound',
        { count: matches.length },
        `Mogelijk bestaande persoon gevonden (${matches.length}).`
    );
    const createAnywayLabel = translate('subscription.duplicateCheck.createAnyway', {}, 'Toch nieuwe persoon');
    const useExistingLabel = translate('subscription.duplicateCheck.useExisting', {}, 'Gebruik bestaande');
    const visibleMatches = matches.slice(0, DUPLICATE_CHECK_VISIBLE_LIMIT);

    const matchRows = visibleMatches.map((person) => {
        const safeId = escapeHtml(person.id);
        const safeName = escapeHtml(buildPersonDisplayName(person) || `Persoon #${person.id}`);
        const safeAddress = escapeHtml(buildPersonDisplayAddress(person));
        const safeAddressLine = safeAddress ? ` · ${safeAddress}` : '';
        const mandantBadgeMarkup = buildMandantBadgeMarkup(resolvePersonBadgeMandant(person), 'mandant-logo-badge mandant-logo-badge--compact');
        return `
            <div class="subscription-duplicate-item">
                <div>
                    <span class="party-person-main">
                        <strong data-feedback-sensitive="name">${safeName}</strong>
                        ${mandantBadgeMarkup}
                    </span>
                    <div class="subscription-duplicate-item-meta">
                        persoon <span data-feedback-sensitive="id">#${safeId}</span><span data-feedback-sensitive="address">${safeAddressLine}</span>
                    </div>
                </div>
                <button type="button" class="subscription-duplicate-action" data-action="select-subscription-duplicate-person" data-arg-role="${role}" data-arg-person-id="${Number(person.id)}">${escapeHtml(useExistingLabel)}</button>
            </div>
        `;
    }).join('');

    const moreMatchesLine = matches.length > DUPLICATE_CHECK_VISIBLE_LIMIT
        ? `<div class="subscription-duplicate-more">Nog ${matches.length - DUPLICATE_CHECK_VISIBLE_LIMIT} mogelijke match(es).</div>`
        : '';
    const checkingLine = shouldShowChecking
        ? `<div class="subscription-duplicate-inline-status">${escapeHtml(translate('subscription.duplicateCheck.checking', {}, 'Zoeken naar bestaande personen...'))}</div>`
        : '';
    const warningLine = shouldShowWarning
        ? `<div class="subscription-duplicate-inline-status muted">${escapeHtml(roleDuplicateState.apiWarning)}</div>`
        : '';

    duplicateNode.innerHTML = `
        <div class="subscription-duplicate-banner">
            <div class="subscription-duplicate-header">
                <div class="subscription-duplicate-title">${escapeHtml(duplicateTitle)}</div>
                <div class="subscription-duplicate-actions">
                    <button type="button" class="subscription-duplicate-action" data-action="toggle-subscription-duplicate-matches" data-arg-role="${role}">${escapeHtml(toggleLabel)}</button>
                    <button type="button" class="subscription-duplicate-action warning" data-action="acknowledge-subscription-duplicate-warning" data-arg-role="${role}">${escapeHtml(createAnywayLabel)}</button>
                </div>
            </div>
            ${checkingLine}
            ${warningLine}
            ${isExpanded ? `<div class="subscription-duplicate-list">${matchRows}</div>${moreMatchesLine}` : ''}
        </div>
    `;
}

function toggleSubscriptionDuplicateMatches(role) {
    const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
    if (!roleDuplicateState || roleDuplicateState.lastFingerprint === 'none') {
        return;
    }

    const shouldExpand = !(roleDuplicateState.isExpanded && roleDuplicateState.expandedFingerprint === roleDuplicateState.lastFingerprint);
    roleDuplicateState.isExpanded = shouldExpand;
    roleDuplicateState.expandedFingerprint = shouldExpand ? roleDuplicateState.lastFingerprint : '';
    renderSubscriptionDuplicateCheck(role);
}

function acknowledgeSubscriptionDuplicateWarning(role) {
    const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
    if (!roleDuplicateState || roleDuplicateState.lastFingerprint === 'none') {
        return;
    }

    roleDuplicateState.acknowledgedFingerprint = roleDuplicateState.lastFingerprint;
    roleDuplicateState.isExpanded = false;
    roleDuplicateState.expandedFingerprint = '';
    renderSubscriptionDuplicateCheck(role);
}

function selectSubscriptionDuplicatePerson(role, personId) {
    const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
    if (!roleDuplicateState) {
        return;
    }

    const selectedPerson = (roleDuplicateState.strongMatches || [])
        .find((entry) => Number(entry.id) === Number(personId));
    if (!selectedPerson) {
        showToast(translate('subscription.duplicateCheck.personNotFoundControlList', {}, 'Geselecteerde persoon niet gevonden in controlelijst'), 'error');
        return;
    }

    upsertCustomerInCache(selectedPerson);
    subscriptionRoleState[role].searchResults = [selectedPerson];
    subscriptionRoleState[role].selectedPerson = selectedPerson;
    setSubscriptionRoleMode(role, 'existing');
    renderSubscriptionRoleSelectedPerson(role);
    if (role === 'recipient') {
        syncSubscriptionRecipientIban(selectedPerson);
    }
    void hydrateSubscriptionRoleSelectedPerson(role);

    if (role === 'recipient' && subscriptionRoleState.requesterSameAsRecipient) {
        renderRequesterSameSummary();
    }

    if (!subscriptionRoleState.requesterSameAsRecipient) {
        normalizeRequesterSameAsRecipientSelection();
    }
}

function waitForTimeout(milliseconds) {
    if (milliseconds <= 0) {
        return Promise.resolve();
    }
    return new Promise((resolve) => {
        subscriptionRuntimeTiming.setTimeout(resolve, milliseconds);
    });
}

function isLatestSubscriptionDuplicateRequest(roleDuplicateState, requestVersion) {
    return Boolean(roleDuplicateState) && requestVersion === roleDuplicateState.requestVersion;
}

async function runSubscriptionDuplicateApiCheck(role, expectedFingerprint, options = {}) {
    const { force = false } = options;
    const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
    if (!roleDuplicateState || !window.kiwiApi || !expectedFingerprint || expectedFingerprint === 'none') {
        return;
    }

    const roleState = subscriptionRoleState[role];
    if (!roleState || roleState.mode !== 'create') {
        return;
    }

    const normalizedInput = collectSubscriptionRoleDuplicateInput(role);
    if (!normalizedInput || normalizedInput.fingerprint !== expectedFingerprint) {
        roleDuplicateState.isChecking = false;
        renderSubscriptionDuplicateCheck(role);
        return;
    }

    const cacheEntry = getFreshSubscriptionDuplicateCacheEntry(roleDuplicateState, expectedFingerprint);
    if (cacheEntry) {
        roleDuplicateState.resolvedFingerprints[expectedFingerprint] = true;
        refreshSubscriptionDuplicateMatches(role, normalizedInput);
        roleDuplicateState.isChecking = false;
        renderSubscriptionDuplicateCheck(role);
        return;
    }

    if (!force && roleDuplicateState.resolvedFingerprints[expectedFingerprint]) {
        roleDuplicateState.isChecking = false;
        renderSubscriptionDuplicateCheck(role);
        return;
    }

    const apiRequest = buildSubscriptionDuplicateApiRequest(normalizedInput);
    if (!apiRequest || apiRequest.fingerprint !== expectedFingerprint) {
        roleDuplicateState.isChecking = false;
        renderSubscriptionDuplicateCheck(role);
        return;
    }

    const elapsedSinceLastApi = subscriptionRuntimeTiming.nowMs() - roleDuplicateState.lastApiStartedAt;
    const minimumWait = Math.max(0, DUPLICATE_CHECK_MIN_API_INTERVAL_MS - elapsedSinceLastApi);
    await waitForTimeout(minimumWait);

    const postWaitInput = collectSubscriptionRoleDuplicateInput(role);
    if (!postWaitInput || postWaitInput.fingerprint !== expectedFingerprint) {
        roleDuplicateState.isChecking = false;
        renderSubscriptionDuplicateCheck(role);
        return;
    }

    const requestVersion = roleDuplicateState.requestVersion + 1;
    roleDuplicateState.requestVersion = requestVersion;
    roleDuplicateState.lastApiStartedAt = subscriptionRuntimeTiming.nowMs();
    roleDuplicateState.lastApiFingerprint = expectedFingerprint;
    roleDuplicateState.apiWarning = '';
    roleDuplicateState.isChecking = true;
    renderSubscriptionDuplicateCheck(role);

    try {
        const payload = await window.kiwiApi.get(`${personsApiUrl}?${apiRequest.params.toString()}`);
        if (!isLatestSubscriptionDuplicateRequest(roleDuplicateState, requestVersion)) {
            return;
        }

        const latestInput = collectSubscriptionRoleDuplicateInput(role);
        if (!latestInput || latestInput.fingerprint !== expectedFingerprint) {
            return;
        }

        const items = Array.isArray(payload && payload.items) ? payload.items : [];
        const apiStrongMatches = findStrongDuplicateMatches(latestInput, items);
        roleDuplicateState.cache[expectedFingerprint] = {
            cachedAt: subscriptionRuntimeTiming.nowMs(),
            matches: apiStrongMatches
        };
        roleDuplicateState.resolvedFingerprints[expectedFingerprint] = true;
        refreshSubscriptionDuplicateMatches(role, latestInput);
        roleDuplicateState.isChecking = false;
        roleDuplicateState.apiWarning = '';
        renderSubscriptionDuplicateCheck(role);
    } catch (error) {
        if (!isLatestSubscriptionDuplicateRequest(roleDuplicateState, requestVersion)) {
            return;
        }

        const latestInput = collectSubscriptionRoleDuplicateInput(role);
        if (!latestInput || latestInput.fingerprint !== expectedFingerprint) {
            return;
        }

        roleDuplicateState.resolvedFingerprints[expectedFingerprint] = true;
        roleDuplicateState.isChecking = false;
        roleDuplicateState.apiWarning = translate(
            'subscription.duplicateCheck.apiFallback',
            {},
            'Controle via backend tijdelijk niet beschikbaar. Er worden nu geen matches opgehaald.'
        );
        refreshSubscriptionDuplicateMatches(role, latestInput);
        renderSubscriptionDuplicateCheck(role);
        console.warn('Achtergrondcontrole van dubbele personen via API mislukt.', error);
    }
}

function scheduleSubscriptionDuplicateApiCheck(role, expectedFingerprint) {
    const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
    if (!roleDuplicateState || !expectedFingerprint || expectedFingerprint === 'none') {
        return;
    }

    clearSubscriptionDuplicateDebounceTimer(roleDuplicateState);
    const elapsedSinceLastApi = subscriptionRuntimeTiming.nowMs() - roleDuplicateState.lastApiStartedAt;
    const minimumWait = Math.max(0, DUPLICATE_CHECK_MIN_API_INTERVAL_MS - elapsedSinceLastApi);
    const waitMs = Math.max(DUPLICATE_CHECK_DEBOUNCE_MS, minimumWait);

    roleDuplicateState.isChecking = true;
    roleDuplicateState.apiWarning = '';
    renderSubscriptionDuplicateCheck(role);

    roleDuplicateState.debounceTimer = subscriptionRuntimeTiming.setTimeout(() => {
        roleDuplicateState.debounceTimer = null;
        void runSubscriptionDuplicateApiCheck(role, expectedFingerprint);
    }, waitMs);
}

async function evaluateSubscriptionDuplicateRole(role, options = {}) {
    const { forceApi = false } = options;
    const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
    if (!roleDuplicateState) {
        return {
            fingerprint: 'none',
            strongMatches: []
        };
    }

    const normalizedInput = collectSubscriptionRoleDuplicateInput(role);
    if (!normalizedInput) {
        clearSubscriptionDuplicateDebounceTimer(roleDuplicateState);
        roleDuplicateState.isChecking = false;
        roleDuplicateState.strongMatches = [];
        roleDuplicateState.lastFingerprint = 'none';
        renderSubscriptionDuplicateCheck(role);
        return {
            fingerprint: 'none',
            strongMatches: []
        };
    }

    const previousFingerprint = roleDuplicateState.lastFingerprint;
    roleDuplicateState.lastFingerprint = normalizedInput.fingerprint;
    if (previousFingerprint !== normalizedInput.fingerprint) {
        roleDuplicateState.isExpanded = false;
        roleDuplicateState.expandedFingerprint = '';
        roleDuplicateState.apiWarning = '';
    }

    refreshSubscriptionDuplicateMatches(role, normalizedInput);
    roleDuplicateState.isChecking = false;
    renderSubscriptionDuplicateCheck(role);

    const apiRequest = buildSubscriptionDuplicateApiRequest(normalizedInput);
    if (!apiRequest || !window.kiwiApi) {
        clearSubscriptionDuplicateDebounceTimer(roleDuplicateState);
        return {
            fingerprint: normalizedInput.fingerprint,
            strongMatches: roleDuplicateState.strongMatches
        };
    }

    const cacheEntry = getFreshSubscriptionDuplicateCacheEntry(roleDuplicateState, normalizedInput.fingerprint);
    if (cacheEntry) {
        roleDuplicateState.resolvedFingerprints[normalizedInput.fingerprint] = true;
        refreshSubscriptionDuplicateMatches(role, normalizedInput);
        renderSubscriptionDuplicateCheck(role);
        return {
            fingerprint: normalizedInput.fingerprint,
            strongMatches: roleDuplicateState.strongMatches
        };
    }

    if (roleDuplicateState.resolvedFingerprints[normalizedInput.fingerprint] && !forceApi) {
        return {
            fingerprint: normalizedInput.fingerprint,
            strongMatches: roleDuplicateState.strongMatches
        };
    }

    if (forceApi) {
        await runSubscriptionDuplicateApiCheck(role, normalizedInput.fingerprint, { force: true });
        return {
            fingerprint: roleDuplicateState.lastFingerprint,
            strongMatches: roleDuplicateState.strongMatches
        };
    }

    scheduleSubscriptionDuplicateApiCheck(role, normalizedInput.fingerprint);
    return {
        fingerprint: normalizedInput.fingerprint,
        strongMatches: roleDuplicateState.strongMatches
    };
}

function bindSubscriptionDuplicateListeners(role) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) return;

    for (const inputSuffix of SUBSCRIPTION_DUPLICATE_INPUT_FIELDS) {
        const inputNode = document.getElementById(`${cfg.prefix}${inputSuffix}`);
        if (!inputNode || inputNode.dataset.subscriptionDuplicateBound === 'true') {
            continue;
        }

        inputNode.dataset.subscriptionDuplicateBound = 'true';
        inputNode.addEventListener('input', () => {
            void evaluateSubscriptionDuplicateRole(role);
            if (role === 'recipient' && subscriptionRoleState.requesterSameAsRecipient) {
                renderRequesterSameSummary();
            }
        });
        inputNode.addEventListener('blur', () => {
            void evaluateSubscriptionDuplicateRole(role);
        });
    }
}

async function validateSubscriptionDuplicateSubmitGuard() {
    const rolesToCheck = [];
    if (subscriptionRoleState.recipient.mode === 'create') {
        rolesToCheck.push('recipient');
    }
    if (!subscriptionRoleState.requesterSameAsRecipient && subscriptionRoleState.requester.mode === 'create') {
        rolesToCheck.push('requester');
    }

    for (const role of rolesToCheck) {
        await evaluateSubscriptionDuplicateRole(role, { forceApi: true });
        const roleDuplicateState = getSubscriptionDuplicateRoleState(role);
        if (!roleDuplicateState) {
            continue;
        }

        const fingerprint = roleDuplicateState.lastFingerprint;
        const hasStrongMatches = Array.isArray(roleDuplicateState.strongMatches) && roleDuplicateState.strongMatches.length > 0;
        const isAcknowledged = fingerprint !== 'none' && roleDuplicateState.acknowledgedFingerprint === fingerprint;
        if (!hasStrongMatches || isAcknowledged) {
            continue;
        }

        roleDuplicateState.isExpanded = true;
        roleDuplicateState.expandedFingerprint = fingerprint;
        renderSubscriptionDuplicateCheck(role);

        const roleLabel = getSubscriptionRoleConfig(role)?.roleLabel || 'persoon';
        showToast(
            translate(
                'subscription.duplicateCheck.submitAdvisory',
                { roleLabel },
                `Controleer mogelijke bestaande ${roleLabel} voordat u doorgaat.`
            ),
            'warning'
        );
        return false;
    }

    return true;
}

function searchPersonsLocallyForRole(query) {
    const normalizedQuery = normalizeRoleSearchQuery(query).toLowerCase();
    if (!normalizedQuery) {
        return [];
    }

    return customers.filter((person) => {
        const name = buildPersonDisplayName(person).toLowerCase();
        const email = (person.email || '').toLowerCase();
        const phone = normalizePhone(person.phone || '');
        const postalCode = (person.postalCode || '').toLowerCase();
        const queryPhone = normalizePhone(normalizedQuery);
        return name.includes(normalizedQuery)
            || email.includes(normalizedQuery)
            || postalCode.includes(normalizedQuery)
            || (queryPhone && phone.includes(queryPhone));
    }).slice(0, 10);
}

function renderSubscriptionRoleSearchPending(role) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) return;

    let pending = subscriptionRolePendingSearches[role];
    if (pending && !pending.isCurrent()) {
        subscriptionRolePendingSearches[role] = null;
        pending = null;
    }

    const button = document.getElementById(cfg.searchButtonId);
    button?.setAttribute('aria-busy', pending ? 'true' : 'false');
    const status = document.getElementById(`${role}SearchStatus`);
    if (status) {
        status.hidden = !pending;
        status.textContent = pending
            ? translate('subscription.duplicateCheck.checking', {}, 'Zoeken naar bestaande personen...')
            : '';
    }
}

function renderSubscriptionRoleSearchResults(role) {
    renderSubscriptionRoleSearchPending(role);
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) return;

    const resultsNode = document.getElementById(cfg.searchResultsId);
    if (!resultsNode) return;

    const results = subscriptionRoleState[role].searchResults || [];
    if (results.length === 0) {
        resultsNode.innerHTML = '';
        return;
    }

    resultsNode.innerHTML = results.map((person, resultIndex) => {
        const safeName = escapeHtml(buildPersonDisplayName(person) || formatPersonReference(person));
        const safeAddress = escapeHtml(buildPersonDisplayAddress(person));
        const safeId = escapeHtml(formatPersonReference(person));
        const safeAddressLine = safeAddress ? ` · ${safeAddress}` : '';
        const selectLabel = escapeHtml(translate('subscription.search.selectButton', {}, 'Selecteer'));
        const mandantBadgeMarkup = buildMandantBadgeMarkup(resolvePersonBadgeMandant(person), 'mandant-logo-badge mandant-logo-badge--compact');
        return `
            <div class="party-search-result">
                <div>
                    <span class="party-person-main">
                        <strong data-feedback-sensitive="name">${safeName}</strong>
                        ${mandantBadgeMarkup}
                    </span>
                    <div class="party-search-result-meta">
                        <span data-feedback-sensitive="id">${safeId}</span><span data-feedback-sensitive="address">${safeAddressLine}</span>
                    </div>
                </div>
                <button type="button" class="btn btn-small btn-secondary" data-action="select-subscription-role-person" data-arg-role="${role}" data-arg-person-id="${Number(person.id)}" data-arg-result-index="${resultIndex}">${selectLabel}</button>
            </div>
        `;
    }).join('');
}

function readSubscriptionRoleSearchValue(elementId) {
    return String(document.getElementById(elementId)?.value || '').trim();
}

function normalizeSubscriptionRolePostalCode(value) {
    return String(value || '').replace(/\s+/g, '').toUpperCase();
}

function normalizeSubscriptionRoleIban(value) {
    return String(value || '').replace(/\s+/g, '').toUpperCase();
}

function readSubscriptionRoleSearchFilters(cfg) {
    return {
        postalCode: normalizeSubscriptionRolePostalCode(readSubscriptionRoleSearchValue(cfg.searchPostalCodeId)),
        houseNumber: readSubscriptionRoleSearchValue(cfg.searchHouseNumberId),
        name: normalizeRoleSearchQuery(readSubscriptionRoleSearchValue(cfg.searchQueryId)),
        customerNumber: readSubscriptionRoleSearchValue(cfg.searchCustomerNumberId),
        email: readSubscriptionRoleSearchValue(cfg.searchEmailId).toLowerCase(),
        iban: normalizeSubscriptionRoleIban(readSubscriptionRoleSearchValue(cfg.searchIbanId)),
        birthDate: readSubscriptionRoleSearchValue(cfg.searchBirthDateId),
        phone: normalizePhone(readSubscriptionRoleSearchValue(cfg.searchPhoneId))
    };
}

function subscriptionRoleSearchHasFilters(filters) {
    return Object.values(filters).some((value) => String(value || '').trim() !== '');
}

function appendSubscriptionRolePersonSearchFilters(params, filters) {
    if (filters.postalCode) {
        params.set('postalCode', filters.postalCode);
    }
    if (filters.houseNumber) {
        params.set('houseNumber', filters.houseNumber);
    }
    if (filters.name) {
        params.set('name', filters.name.toLowerCase());
    }
    if (filters.customerNumber) {
        params.set('customerNumber', filters.customerNumber);
    }
    if (filters.email) {
        params.set('email', filters.email);
    }
    if (filters.iban) {
        params.set('iban', filters.iban);
    }
    if (filters.birthDate) {
        params.set('birthDate', filters.birthDate);
    }
    if (filters.phone) {
        params.set('phone', filters.phone);
    }
}

function personMatchesSubscriptionRoleFilters(person, filters) {
    const name = buildPersonDisplayName(person).toLowerCase();
    const reference = resolvePersonReferenceValue(person).toLowerCase();
    const postalCode = normalizeSubscriptionRolePostalCode(person.postalCode || '');
    const houseNumber = String(person.houseNumber || '').trim();
    const email = String(person.email || '').toLowerCase();
    const iban = normalizeSubscriptionRoleIban(person.iban || '');
    const birthDate = String(person.birthday || person.birthDate || '').trim();
    const phone = normalizePhone(person.phone || '');

    const matchesPostalCode = !filters.postalCode || postalCode === filters.postalCode;
    const matchesHouseNumber = !filters.houseNumber || houseNumber === filters.houseNumber;
    const matchesName = !filters.name || name.includes(filters.name);
    const matchesCustomerNumber = !filters.customerNumber || reference.includes(filters.customerNumber.toLowerCase());
    const matchesEmail = !filters.email || email.includes(filters.email);
    const matchesIban = !filters.iban || iban.includes(filters.iban);
    const matchesBirthDate = !filters.birthDate || birthDate === filters.birthDate;
    const matchesPhone = !filters.phone || phone.includes(filters.phone);

    return matchesPostalCode
        && matchesHouseNumber
        && matchesName
        && matchesCustomerNumber
        && matchesEmail
        && matchesIban
        && matchesBirthDate
        && matchesPhone;
}

async function searchSubscriptionRolePerson(role) {
    const cfg = getSubscriptionRoleConfig(role);
    if (!cfg) return;

    const searchScope = getSubscriptionRoleSearchScope();
    if (!searchScope.hasSelection) {
        showToast(
            translate(
                'subscription.search.selectWerfsleutelFirst',
                {},
                'Selecteer eerst een werfsleutel voordat u een persoon zoekt.'
            ),
            'warning'
        );
        updateSubscriptionRoleSearchAvailability();
        return;
    }

    const filters = readSubscriptionRoleSearchFilters(cfg);
    if (!subscriptionRoleSearchHasFilters(filters)) {
        showToast(translate('subscription.search.enterQuery', {}, 'Voer eerst een zoekterm in'), 'warning');
        return;
    }

    subscriptionRoleSearchVersions[role] += 1;
    const contextIsCurrent = captureSubscriptionRoleContext(role);
    const filterFingerprint = JSON.stringify(filters);
    const isCurrent = () => contextIsCurrent()
        && JSON.stringify(readSubscriptionRoleSearchFilters(cfg)) === filterFingerprint;
    const pending = { isCurrent: contextIsCurrent };
    subscriptionRolePendingSearches[role] = pending;
    subscriptionRoleState[role].searchResults = [];
    renderSubscriptionRoleSearchResults(role);
    try {
        let results = [];
        if (window.kiwiApi) {
            const params = new URLSearchParams({
                page: '1',
                pageSize: '10',
                sortBy: 'name'
            });

            appendSubscriptionRolePersonSearchFilters(params, filters);
            appendSubscriptionRoleSearchScope(params, searchScope);

            try {
                const payload = await window.kiwiApi.get(`${personsApiUrl}?${params.toString()}`);
                results = Array.isArray(payload && payload.items) ? payload.items : [];
            } catch (error) {
                if (!isCurrent()) return;
                showToast(error.message || translate('subscription.search.failed', {}, 'Zoeken van personen mislukt'), 'error');
                return;
            }
        } else {
            results = customers
                .filter((person) => personMatchesSubscriptionRoleFilters(person, filters))
                .slice(0, 10);
        }

        if (!isCurrent()) return;
        subscriptionRoleState[role].searchResults = results.filter((person) => reusableCustomerMatchesSubscriptionScope(person));
        renderSubscriptionRoleSearchResults(role);
        if (subscriptionRoleState[role].searchResults.length === 0) {
            const node = document.getElementById(cfg.searchResultsId);
            if (node) node.textContent = translate('subscription.search.noResults', {}, 'Geen personen gevonden. Pas de zoekvelden aan.');
        }
    } finally {
        if (subscriptionRolePendingSearches[role] === pending) {
            subscriptionRolePendingSearches[role] = null;
            renderSubscriptionRoleSearchPending(role);
        }
    }
}

function selectSubscriptionRolePerson(role, personId, resultIndex) {
    const results = subscriptionRoleState[role].searchResults || [];
    const matches = results.filter((entry) => Number(entry.id) === Number(personId));
    const selected = Number.isInteger(resultIndex) ? results[resultIndex] : (matches.length === 1 ? matches[0] : null);
    if (!selected) {
        showToast(translate('subscription.search.personNotFound', {}, 'Geselecteerde persoon niet gevonden in zoekresultaat'), 'error');
        return;
    }
    if (Number(selected.id) !== Number(personId) || !reusableCustomerMatchesSubscriptionScope(selected)) return;
    selectSubscriptionRoleCustomer(role, selected);
}

function selectSubscriptionRoleCustomer(role, selected) {
    subscriptionRoleSearchVersions[role] += 1;
    subscriptionRoleState[role].searchResults = [];
    subscriptionRoleState[role].selectedPerson = selected;
    populateSubscriptionRoleEditor(role);
    renderSubscriptionRoleSelectedPerson(role);
    if (role === 'recipient') {
        syncSubscriptionRecipientIban(selected);
    }
    void hydrateSubscriptionRoleSelectedPerson(role);

    const cfg = getSubscriptionRoleConfig(role);
    const resultsNode = document.getElementById(cfg.searchResultsId);
    if (resultsNode) {
        resultsNode.innerHTML = '';
    }
    const search = document.getElementById(`${role}PersonSearch`);
    if (search) search.open = false;

    if (role === 'recipient' && subscriptionRoleState.requesterSameAsRecipient) {
        renderRequesterSameSummary();
    }

    if (!subscriptionRoleState.requesterSameAsRecipient) {
        normalizeRequesterSameAsRecipientSelection();
    }
}

function resetSubscriptionRoleState() {
    subscriptionRoleSearchVersions.recipient += 1;
    subscriptionRoleSearchVersions.requester += 1;
    subscriptionRoleState.recipient.mode = 'existing';
    subscriptionRoleState.recipient.selectedPerson = null;
    subscriptionRoleState.recipient.searchResults = [];
    subscriptionRoleState.requester.mode = 'existing';
    subscriptionRoleState.requester.selectedPerson = null;
    subscriptionRoleState.requester.searchResults = [];
    subscriptionRoleState.requesterSameAsRecipient = true;
    resetAllSubscriptionDuplicateStates();
    for (const role of ['recipient', 'requester']) renderSubscriptionRoleSearchPending(role);
}

function configureSubscriptionRuntimeTiming(overrides = {}) {
    subscriptionRuntimeTiming.nowMs = typeof overrides.nowMs === 'function'
        ? overrides.nowMs
        : (() => Date.now());
    subscriptionRuntimeTiming.setTimeout = typeof overrides.setTimeout === 'function'
        ? overrides.setTimeout
        : defaultSubscriptionRuntimeTimeoutScheduler;
}

function resetSubscriptionRuntimeTiming() {
    configureSubscriptionRuntimeTiming();
}

function createPersonPayloadFromForm(prefix, optinData = null) {
    const data = getCustomerFormData(prefix);
    const birthday = ensureBirthdayValue(prefix, false);
    if (birthday === null) {
        return null;
    }

    const initials = data.initials.trim();
    const middleName = data.middleName.trim();
    const lastName = data.lastName.trim();
    const street = data.address.trim();
    const houseNumber = data.houseNumber.trim().toUpperCase();
    const houseExt = data.houseExt.trim().toUpperCase();
    const addressExtension = data.addressExtension.trim();
    const combinedHouseNumber = `${houseNumber}${houseExt ? ` ${houseExt}` : ''}`.trim();

    if (!initials || !lastName || !street || !houseNumber || !data.postalCode.trim() || !data.city.trim() || !data.email.trim()) {
        showToast(translate('forms.required', {}, 'Vul alle verplichte velden in'), 'error');
        return null;
    }

    const fullLastName = middleName ? `${middleName} ${lastName}` : lastName;
    const personPayload = {
        salutation: data.salutation,
        firstName: initials,
        middleName: middleName,
        lastName: fullLastName,
        birthday: birthday,
        postalCode: data.postalCode.replace(/\s+/g, '').toUpperCase(),
        houseNumber: houseNumber,
        houseNumberAddition: houseExt,
        ...(window.kiwiAddressCompletion?.getSubmission(prefix) || {}),
        address: `${street} ${combinedHouseNumber}`.trim(),
        city: data.city.trim().toUpperCase(),
        email: data.email.trim(),
        landlinePhone: data.landlinePhone.trim(),
        mobilePhone: data.mobilePhone.trim()
    };

    if (addressExtension) {
        personPayload.street = street;
        personPayload.addressExtension = addressExtension;
    }

    if (optinData) {
        personPayload.optinEmail = optinData.optinEmail;
        personPayload.optinPhone = optinData.optinPhone;
        personPayload.optinPost = optinData.optinPost;
    }

    return personPayload;
}

function buildExistingPersonCredentialContext(selectedPerson) {
    if (!selectedPerson || typeof selectedPerson !== 'object') {
        return {};
    }

    const context = {};
    const credentialKey = String(selectedPerson.credentialKey || '').trim();
    const credentialTitle = String(selectedPerson.credentialTitle || '').trim();
    const mandant = String(selectedPerson.mandant || '').trim();
    const divisionId = String(selectedPerson.divisionId || '').trim();
    const sourceSystem = String(selectedPerson.sourceSystem || '').trim();

    if (credentialKey) {
        context.credentialKey = credentialKey;
    }

    if (credentialTitle) {
        context.credentialTitle = credentialTitle;
    }

    if (mandant) {
        context.mandant = mandant;
    }

    if (divisionId) {
        context.divisionId = divisionId;
    }

    if (typeof selectedPerson.supportsPersonLookup === 'boolean') {
        context.supportsPersonLookup = selectedPerson.supportsPersonLookup;
    }

    if (sourceSystem) {
        context.sourceSystem = sourceSystem;
    }

    return context;
}

function buildSubscriptionRolePayload(role, options = {}) {
    if (role === 'requester' && subscriptionRoleState.requesterSameAsRecipient) {
        return { sameAsRecipient: true };
    }

    const roleState = subscriptionRoleState[role];
    const cfg = getSubscriptionRoleConfig(role);
    if (!roleState || !cfg) {
        showToast(translate('subscription.roleUnknown', {}, 'Onbekende persoonsrol in abonnement flow'), 'error');
        return null;
    }

    if (roleState.mode === 'existing') {
        if (!roleState.selectedPerson || roleState.selectedPerson.id === undefined || roleState.selectedPerson.id === null) {
            const message = role === 'recipient'
                ? translate('subscription.selectRecipientOrCreate', {}, 'Selecteer een ontvanger of kies "Nieuwe persoon".')
                : translate('subscription.selectRequesterOrCreate', {}, 'Selecteer een aanvrager/betaler of kies "Nieuwe persoon".');
            showToast(message, 'error');
            return null;
        }

        if (!reusableCustomerMatchesSubscriptionScope(roleState.selectedPerson)) {
            showToast(
                translate(
                    'subscription.search.personOutsideWerfsleutelScope',
                    { roleLabel: cfg.roleLabel },
                    `De geselecteerde ${cfg.roleLabel} past niet bij de gekozen werfsleutel(s). Zoek opnieuw binnen de huidige selectie.`
                ),
                'error'
            );
            return null;
        }

        const personEdits = createPersonPayloadFromForm(cfg.prefix);
        if (!personEdits) return null;
        personEdits.street = getCustomerFormData(cfg.prefix).address.trim();
        personEdits.addressExtension = getCustomerFormData(cfg.prefix).addressExtension.trim();

        const payload = {
            personEdits,
            personId: Number(roleState.selectedPerson.id),
            ...buildExistingPersonCredentialContext(roleState.selectedPerson)
        };
        if (isSubscriptionApiPerson(roleState.selectedPerson)) {
            payload.person = buildExistingPersonSnapshot(roleState.selectedPerson);
        }

        return payload;
    }

    if (roleState.mode === 'create') {
        const personPayload = createPersonPayloadFromForm(cfg.prefix, options.optinData || null);
        if (!personPayload) {
            return null;
        }
        return { person: personPayload };
    }

    showToast(translate('subscription.roleInvalid', {}, 'Persoonsrol onjuist ingesteld'), 'error');
    return null;
}

function initializeSubscriptionRolesForForm() {
    resetSubscriptionRoleState();

    for (const role of ['recipient', 'requester']) {
        const cfg = getSubscriptionRoleConfig(role);
        if (!cfg) {
            continue;
        }

        [
            cfg.searchPostalCodeId,
            cfg.searchHouseNumberId,
            cfg.searchQueryId,
            cfg.searchCustomerNumberId,
            cfg.searchEmailId,
            cfg.searchIbanId,
            cfg.searchBirthDateId,
            cfg.searchPhoneId
        ].forEach((elementId) => {
            const input = document.getElementById(elementId);
            if (input) {
                input.value = '';
            }
        });
    }

    setSubscriptionRoleMode('recipient', 'existing');
    setSubscriptionRoleMode('requester', 'existing');

    if (currentCustomer) {
        subscriptionRoleState.recipient.selectedPerson = { ...currentCustomer };
        populateSubscriptionRoleEditor('recipient');
        renderSubscriptionRoleSelectedPerson('recipient');
        syncSubscriptionRecipientIban(currentCustomer);
        const search = document.getElementById('recipientPersonSearch');
        if (search) search.open = false;
    } else {
        setSubscriptionRoleMode('recipient', 'create');
    }

    renderSubscriptionRoleSelectedPerson('requester');

    const sameCheckbox = document.getElementById('requesterSameAsRecipient');
    if (sameCheckbox) {
        sameCheckbox.checked = true;
    }
    toggleRequesterSameAsRecipient();
}

// Restore domain fields into the same role editors used for a new order.
function restoreOutboxSubscriptionRoles(payload) {
    for (const role of ['recipient', 'requester']) {
        const saved = payload[role];
        if (saved.sameAsRecipient) continue;
        const cfg = getSubscriptionRoleConfig(role);
        setSubscriptionRoleMode(role, saved.personId ? 'existing' : 'create');
        if (saved.personId) {
            subscriptionRoleState[role].selectedPerson = { ...saved.person, id: saved.personId };
            populateSubscriptionRoleEditor(role);
            renderSubscriptionRoleSelectedPerson(role);
        } else {
            ensureSubscriptionRoleCreateForm(role);
            setCustomerFormData(cfg.prefix, { ...saved.person, initials: saved.person.firstName });
        }
    }
    document.getElementById('requesterSameAsRecipient').checked = !!payload.requester.sameAsRecipient;
    toggleRequesterSameAsRecipient();
    syncSubscriptionMarketingPreferences(payload.recipient.person);
}

function installSubscriptionRoleScopeListener() {
    const globalScope = getSubscriptionRuntimeGlobalScope();
    if (
        !globalScope
        || typeof globalScope.addEventListener !== 'function'
        || globalScope.__kiwiSubscriptionRoleScopeListenerInstalled === true
    ) {
        return;
    }

    globalScope.__kiwiSubscriptionRoleScopeListenerInstalled = true;
    globalScope.addEventListener(WERFSLEUTEL_SELECTIONS_UPDATED_EVENT, () => {
        for (const role of ['recipient', 'requester']) {
            subscriptionRoleSearchVersions[role] += 1;
            subscriptionRoleState[role].searchResults = [];
            renderSubscriptionRoleSearchResults(role);
        }
        updateSubscriptionRoleSearchAvailability();
    });
}

// ============================================================================
// End of DRY Component
// ============================================================================


if (typeof window !== 'undefined') {
    installSubscriptionRoleScopeListener();

    window.kiwiSubscriptionRoleRuntime = Object.assign(window.kiwiSubscriptionRoleRuntime || {}, {
        acknowledgeSubscriptionDuplicateWarning,
        bindSubscriptionDuplicateListeners,
        buildBirthdayValue,
        buildPersonDisplayAddress,
        buildPersonDisplayName,
        buildSubscriptionDuplicateApiRequest,
        buildSubscriptionDuplicateFingerprint,
        buildSubscriptionRoleSearchScopeFingerprint,
        buildSubscriptionRolePayload,
        clearSubscriptionDuplicateDebounceTimer,
        clearSubscriptionDuplicateUi,
        clearSubscriptionRoleCreateForm,
        collectSubscriptionRoleDuplicateInput,
        configureTiming: configureSubscriptionRuntimeTiming,
        createPersonPayloadFromForm,
        ensureBirthdayValue,
        ensureSubscriptionRoleCreateForm,
        populateSubscriptionRoleEditor,
        hydrateSubscriptionRoleSelectedPerson,
        escapeHtml,
        evaluateSubscriptionDuplicateRole,
        findStrongDuplicateMatches,
        formatPersonReference,
        getCustomerFormData,
        getFreshSubscriptionDuplicateCacheEntry,
        getSelectedSubscriptionRolePersonId,
        getSubscriptionDuplicateRoleState,
        getSubscriptionRoleSearchScope,
        getSubscriptionRoleConfig,
        hasSameSelectedExistingRecipientAndRequester,
        initializeSubscriptionRolesForForm,
        restoreOutboxSubscriptionRoles,
        isLatestSubscriptionDuplicateRequest,
        isStrongDuplicateCandidate,
        mergeDuplicateMatchLists,
        normalizeCandidateHouseToken,
        normalizeDuplicateEmail,
        normalizeDuplicateHouseToken,
        normalizeDuplicateLastName,
        normalizeDuplicatePostalCode,
        normalizeRequesterSameAsRecipientSelection,
        normalizeRoleSearchQuery,
        normalizeSubscriptionDuplicateInput,
        populateBirthdayFields,
        refreshSubscriptionDuplicateMatches,
        renderCustomerForm,
        resolveMandantBadgeConfig,
        renderRequesterSameSummary,
        renderSubscriptionDuplicateCheck,
        renderSubscriptionRoleSearchResults,
        renderSubscriptionRoleSelectedPerson,
        resetTiming: resetSubscriptionRuntimeTiming,
        resetAllSubscriptionDuplicateStates,
        resetSubscriptionDuplicateRoleState,
        resetSubscriptionRoleState,
        runSubscriptionDuplicateApiCheck,
        scheduleSubscriptionDuplicateApiCheck,
        searchPersonsLocallyForRole,
        searchSubscriptionRolePerson,
        selectSubscriptionDuplicatePerson,
        selectSubscriptionRolePerson,
        useActiveCustomerForSubscriptionRole,
        setBirthdayFields,
        setCustomerFormData,
        setSubscriptionRoleMode,
        toggleCustomerFormAddress,
        toggleRequesterSameAsRecipient,
        toggleSubscriptionDuplicateMatches,
        updateSubscriptionRoleSearchAvailability,
        validateSubscriptionDuplicateSubmitGuard,
        waitForTimeout
    });
}
