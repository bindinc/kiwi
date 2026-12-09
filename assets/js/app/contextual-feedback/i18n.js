import { t } from '../../i18n/index.js';

const TRANSLATION_PREFIX = 'contextualFeedback';

export function feedbackText(key, params = {}, fallback) {
    return t(`${TRANSLATION_PREFIX}.${key}`, params, { fallback });
}

export function setFeedbackMessage(element, key) {
    if (key) {
        element.setAttribute('data-i18n', `${TRANSLATION_PREFIX}.${key}`);
        element.textContent = feedbackText(key);
    } else {
        element.removeAttribute('data-i18n');
        element.textContent = '';
    }
}

export function feedbackError(key) {
    const error = new Error(feedbackText(key));
    error.feedbackKey = key;
    return error;
}

export function feedbackApiErrorKey(payload, fallbackKey) {
    const errorCode = typeof payload?.error?.code === 'string'
        ? payload.error.code
        : '';
    const key = `apiErrors.${errorCode}`;
    return errorCode && feedbackText(key, {}, null) !== null ? key : fallbackKey;
}

export function feedbackApiError(payload, fallbackKey) {
    return feedbackText(feedbackApiErrorKey(payload, fallbackKey));
}
