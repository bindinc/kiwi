import assert from 'node:assert/strict';
import { openFeedbackDialog } from '../../../../assets/js/app/contextual-feedback/dialog.js';
import { feedbackError } from '../../../../assets/js/app/contextual-feedback/i18n.js';
import { AnnotationCanvas } from '../../../../assets/js/app/contextual-feedback/annotation-canvas.js';
import { initContextualFeedbackSettings } from '../../../../assets/js/app/contextual-feedback/settings-modal.js';
import { setAppLocale } from '../../../../assets/js/app/slices/localization-slice.js';
import i18n from '../../../../assets/js/i18n/index.js';
import { registerHooks } from 'node:module';
// Network rendering is outside these controller tests; no SDK call is made.
const sdkHook = registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === 'https://cdn.jsdelivr.net/npm/dom-to-image-more@3.10.1/+esm') {
            return { url: 'data:text/javascript,export default {}', shortCircuit: true };
        }
        return nextResolve(specifier, context);
    }
});
const { initContextualFeedbackFeature } = await import('../../../../assets/js/app/contextual-feedback/index.js');
sdkHook.deregister();
import { resetLightboxDrafts } from '../../../../assets/js/app/lightbox-drafts.js';
import { createFeedbackDocument, FeedbackFormData, deferred, settle } from '../../support/feedback-dom.mjs';

const originalFormData = globalThis.FormData;
const originalFetch = globalThis.fetch;
const originalDocument = globalThis.document;
const originalWindow = globalThis.window;
const originalInitialize = AnnotationCanvas.prototype.initialize;
const originalDestroy = AnnotationCanvas.prototype.destroy;
globalThis.FormData = FeedbackFormData;
AnnotationCanvas.prototype.initialize = async function () {};
AnnotationCanvas.prototype.destroy = function () { this.destroyed = true; };
const screenshot = {
    selectionKind: 'element', selectedElement: { tag: 'div', label: 'Synthetic target', selector: '#synthetic' },
    selectedRect: { x: 0, y: 0, width: 100, height: 50 }, privacySummary: { verified: true },
    screenshots: { pseudonymized: { blob: 'synthetic-pseudo' }, original: { blob: 'synthetic-original' } }
};
function setup() {
    const documentRef = createFeedbackDocument();
    const button = documentRef.createElement('button');
    documentRef.body.append(button);
    button.focus();
    return { documentRef, button };
}
const modalFor = documentRef => documentRef.querySelector('dialog.contextual-feedback-modal');
const settingsFor = documentRef => documentRef.querySelector('dialog.contextual-feedback-settings-modal');
async function requestImage(modal) {
    await modal.querySelector('[data-feedback-add-screenshot]').emit('click');
    await settle();
}
async function feedbackShieldAndRetainedDraft() {
    const { documentRef, button } = setup();
    const options = { documentRef, opener: button, onRequestScreenshot: async () => screenshot, onSubmit: async () => {} };
    await openFeedbackDialog(options);
    const modal = modalFor(documentRef);
    const comment = modal.querySelector('[name="comment"]');
    comment.value = 'Retained synthetic draft';
    assert.equal(modal.open, true);
    assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), false);
    await requestImage(modal);
    assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), true);
    const escape = await modal.emit('keydown', { key: 'Escape' });
    assert.equal(escape.propagationStopped, true);
    const cancel = await modal.emit('cancel');
    assert.equal(cancel.defaultPrevented, true);
    assert.equal(modal.open, false);
    assert.equal(documentRef.activeElement, button);
    assert.equal(documentRef.body.classList.contains('contextual-feedback-overlay-open'), false);
    assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), false);
    await openFeedbackDialog(options);
    assert.equal(modalFor(documentRef), modal);
    assert.equal(comment.value, 'Retained synthetic draft');
    assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), true);
    await modal.querySelector('[data-feedback-remove-screenshot]').emit('click');
    assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), false);
    resetLightboxDrafts(documentRef);
}
async function retainedScreenshotAndErrorFollowTheAppLanguage() {
    const { documentRef, button } = setup();
    globalThis.document = documentRef;
    globalThis.window = { i18n };
    const previousLocale = i18n.getLocale();
    const options = {
        documentRef,
        opener: button,
        onRequestScreenshot: async () => ({
            ...screenshot,
            selectedElement: { tag: 'area', label: 'Aangepast screenshotgebied', dimensions: '100 × 50 px' },
            privacySummary: { verified: false, unresolvedValues: 2 }
        }),
        onSubmit: async () => { throw feedbackError('submission.storedWithWarning'); }
    };
    try {
        setAppLocale('nl');
        await openFeedbackDialog(options);
        const modal = modalFor(documentRef);
        await requestImage(modal);
        modal.querySelector('[name="comment"]').value = 'Keep this draft';
        const form = modal.querySelector('form');
        // Report the delivery warning without exporting the test canvas.
        const exportImage = AnnotationCanvas.prototype.exportFinalPngBlobFor;
        try {
            AnnotationCanvas.prototype.exportFinalPngBlobFor = async blob => blob;
            await form.emit('submit');
        } finally {
            AnnotationCanvas.prototype.exportFinalPngBlobFor = exportImage;
        }
        await modal.emit('cancel');
        setAppLocale('en');
        await openFeedbackDialog(options);
        assert.equal(modalFor(documentRef), modal);
        assert.equal(modal.querySelector('[name="comment"]').value, 'Keep this draft');
        assert.equal(modal.querySelector('[data-feedback-pseudonymized]').disabled, true);
        assert.equal(modal.querySelector('[data-feedback-visible-privacy]').textContent, 'Original data selected');
        assert.equal(modal.querySelector('[data-feedback-privacy-destination]').textContent, 'Sent to the restricted Teams workflow');
        assert.match(modal.querySelector('[data-feedback-selection-summary]').textContent, /Custom screenshot area/);
        assert.match(modal.querySelector('[data-feedback-privacy-summary]').textContent, /could not be verified/);
        assert.equal(modal.querySelector('[data-feedback-error]').textContent, 'Feedback was stored, but Teams delivery did not complete.');
    } finally {
        resetLightboxDrafts(documentRef);
        i18n.setLocale(previousLocale);
    }
}
async function staleCaptureAndInitializeCannotRestoreOldDialog() {
    const { documentRef, button } = setup();
    const capture = deferred();
    await openFeedbackDialog({ documentRef, opener: button, onRequestScreenshot: () => capture.promise });
    const old = modalFor(documentRef);
    await requestImage(old);
    assert.equal(old.open, false, 'capture releases native inertness');
    assert.equal(documentRef.body.classList.contains('contextual-feedback-overlay-open'), false);
    resetLightboxDrafts(documentRef);
    await openFeedbackDialog({ documentRef, opener: button });
    const current = modalFor(documentRef);
    capture.resolve(screenshot);
    await settle();
    assert.equal(old.isConnected, false);
    assert.equal(old.open, false);
    assert.equal(current.open, true);
    assert.equal(current.classList.contains('has-screenshot'), false);
    assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), false);
    resetLightboxDrafts(documentRef);

    const initialize = deferred();
    let oldCanvas;
    AnnotationCanvas.prototype.initialize = function () { oldCanvas = this; return initialize.promise; };
    await openFeedbackDialog({ documentRef, onRequestScreenshot: async () => screenshot });
    await requestImage(modalFor(documentRef));
    resetLightboxDrafts(documentRef);
    await openFeedbackDialog({ documentRef });
    initialize.resolve();
    await settle();
    assert.equal(oldCanvas.destroyed, true);
    assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), false);
    resetLightboxDrafts(documentRef);
    AnnotationCanvas.prototype.initialize = async function () {};
}
async function staleSubmitCannotDeleteNewDialogOrShield() {
    const { documentRef, button } = setup();
    const submission = deferred();
    await openFeedbackDialog({ documentRef, opener: button, onSubmit: () => submission.promise });
    const old = modalFor(documentRef);
    old.querySelector('[name="comment"]').value = 'Synthetic submission';
    const pending = old.querySelector('form').emit('submit');
    await settle();
    assert.equal(old.querySelector('[data-feedback-close]').disabled, true);
    await old.emit('cancel');
    assert.equal(old.open, true, 'pending submission blocks dismissal');
    resetLightboxDrafts(documentRef);
    const options = { documentRef, onRequestScreenshot: async () => screenshot };
    await openFeedbackDialog(options);
    const current = modalFor(documentRef);
    await requestImage(current);
    submission.resolve();
    await pending;
    await openFeedbackDialog(options);
    assert.equal(modalFor(documentRef), current, 'stale success cannot delete the new owner');
    assert.equal(current.open, true);
    assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), true);
    resetLightboxDrafts(documentRef);
}
async function staleScreenshotSwitchAndExportCannotAffectNewOwner() {
    const { documentRef } = setup();
    const originalSwitch = AnnotationCanvas.prototype.setScreenshotBlob;
    const originalExport = AnnotationCanvas.prototype.exportFinalPngBlobFor;
    const originalAnnotations = AnnotationCanvas.prototype.getAnnotations;
    try {
        const switchImage = deferred();
        AnnotationCanvas.prototype.setScreenshotBlob = () => switchImage.promise;
        await openFeedbackDialog({ documentRef, onRequestScreenshot: async () => screenshot });
        const old = modalFor(documentRef);
        await requestImage(old);
        const checkbox = old.querySelector('[data-feedback-pseudonymized]');
        checkbox.checked = false;
        const switching = checkbox.emit('change');
        await settle();
        resetLightboxDrafts(documentRef);
        await openFeedbackDialog({ documentRef });
        const current = modalFor(documentRef);
        switchImage.resolve();
        await switching;
        assert.equal(current.classList.contains('has-screenshot'), false);
        assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), false);
        resetLightboxDrafts(documentRef);

        const exported = deferred();
        let submissions = 0;
        AnnotationCanvas.prototype.exportFinalPngBlobFor = () => exported.promise;
        AnnotationCanvas.prototype.getAnnotations = () => [];
        await openFeedbackDialog({ documentRef, onRequestScreenshot: async () => screenshot, onSubmit: async () => { submissions++; } });
        const exporting = modalFor(documentRef);
        await requestImage(exporting);
        exporting.querySelector('[name="comment"]').value = 'Synthetic image export';
        const pending = exporting.querySelector('form').emit('submit');
        await settle();
        resetLightboxDrafts(documentRef);
        await openFeedbackDialog({ documentRef });
        const newest = modalFor(documentRef);
        exported.resolve('synthetic-export');
        await pending;
        assert.equal(submissions, 0, 'reset during image export cannot start an obsolete request');
        assert.equal(modalFor(documentRef), newest);
        assert.equal(newest.open, true);
        resetLightboxDrafts(documentRef);
    } finally {
        AnnotationCanvas.prototype.setScreenshotBlob = originalSwitch;
        AnnotationCanvas.prototype.exportFinalPngBlobFor = originalExport;
        AnnotationCanvas.prototype.getAnnotations = originalAnnotations;
    }
}
async function submissionFailureRestoresControlsAndRetainsValues() {
    const { documentRef } = setup();
    let received;
    await openFeedbackDialog({ documentRef, onSubmit: async value => { received = value; throw new Error('Synthetic request failed'); } });
    const modal = modalFor(documentRef);
    modal.querySelector('[name="comment"]').value = '  Synthetic draft  ';
    const focusedBeforeFailure = documentRef.activeElement;
    const revealCalls = [];
    modal.querySelector('[data-feedback-error]').scrollIntoView = options => {
        assert.equal(modal.querySelector('[data-feedback-submit]').disabled, false);
        assert.equal(modal.querySelector('[data-feedback-status]').textContent, '');
        assert.equal(modal.getAttribute('aria-busy'), null);
        revealCalls.push(options);
    };
    await modal.querySelector('form').emit('submit');
    assert.deepEqual(revealCalls, [{ block: 'nearest' }]);
    documentRef.flushAnimationFrames();
    assert.deepEqual(revealCalls, [{ block: 'nearest' }, { block: 'nearest' }]);
    documentRef.flushAnimationFrames();
    assert.equal(revealCalls.length, 2, 'the follow-up reveal does not schedule a loop');
    assert.equal(documentRef.activeElement, focusedBeforeFailure, 'revealing an error never moves focus');
    assert.equal(received.comment, 'Synthetic draft');
    assert.equal(received.selectionKind, 'none');
    assert.equal(received.screenshots, null);
    assert.equal(modal.querySelector('[name="comment"]').value, '  Synthetic draft  ');
    assert.equal(modal.querySelector('[data-feedback-submit]').disabled, false);
    assert.equal(modal.querySelector('[data-feedback-close]').disabled, false);
    assert.equal(modal.querySelector('[data-feedback-error]').textContent, 'Synthetic request failed');
    assert.equal(modal.querySelector('[data-feedback-error]').getAttribute('data-feedback-sensitive'), 'opaque-text');
    resetLightboxDrafts(documentRef);
}
async function validationRevealsOnlyTheCurrentOpenDialog() {
    const { documentRef, button } = setup();
    await openFeedbackDialog({ documentRef, opener: button });
    const modal = modalFor(documentRef);
    const field = modal.querySelector('[name="comment"]');
    const error = modal.querySelector('[data-feedback-error]');
    let reveals = 0;
    error.scrollIntoView = options => { assert.equal(options.block, 'nearest'); reveals++; };
    await modal.querySelector('form').emit('submit');
    assert.equal(reveals, 1);
    assert.ok(error.textContent.length > 0);
    assert.equal(documentRef.activeElement, field);
    assert.equal(field.value, '');
    await modal.emit('cancel');
    await modal.querySelector('form').emit('submit');
    assert.equal(reveals, 1, 'a closed retained dialog cannot move scroll');
    assert.equal(modal.open, false);
    assert.equal(documentRef.activeElement, button);
    resetLightboxDrafts(documentRef);
}
async function captureFailureRevealsAfterRetainedButtonFocus() {
    const { documentRef } = setup();
    const replacement = deferred();
    let attempts = 0;
    await openFeedbackDialog({
        documentRef,
        onRequestScreenshot() {
            attempts++;
            if (attempts === 1) return screenshot;
            if (attempts === 2) return replacement.promise;
            return null;
        }
    });
    const modal = modalFor(documentRef);
    await requestImage(modal);
    const field = modal.querySelector('[name="comment"]');
    field.value = 'Retained image draft';
    const button = modal.querySelector('[data-feedback-add-screenshot]');
    const error = modal.querySelector('[data-feedback-error]');
    const events = [];
    const focus = button.focus.bind(button);
    button.focus = () => { focus(); events.push('focus'); };
    error.scrollIntoView = options => {
        assert.equal(options.block, 'nearest');
        assert.equal(button.disabled, false);
        assert.equal(documentRef.activeElement, button);
        events.push('reveal');
    };
    await requestImage(modal);
    assert.equal(modal.open, false);
    replacement.reject(new Error('Synthetic replacement capture failed'));
    await settle();
    assert.deepEqual(events, ['focus', 'reveal']);
    assert.equal(error.textContent, 'Synthetic replacement capture failed');
    assert.equal(modal.open, true);
    assert.equal(modal.classList.contains('has-screenshot'), true);
    assert.equal(documentRef.body.classList.contains('contextual-feedback-reviewing'), true);
    assert.equal(field.value, 'Retained image draft');
    assert.equal(documentRef.activeElement, button);
    documentRef.flushAnimationFrames();
    assert.deepEqual(events, ['focus', 'reveal', 'reveal'], 'the next frame reveals after the existing retained focus without focusing again');
    await requestImage(modal);
    assert.deepEqual(events, ['focus', 'reveal', 'reveal', 'focus'], 'cancelled capture clears the error and cannot reveal stale text');
    assert.equal(error.textContent, '');
    assert.equal(field.value, 'Retained image draft');
    resetLightboxDrafts(documentRef);
}
async function queuedRevealCannotScrollClosedOrReopenedDialog() {
    for (const reopen of [false, true]) {
        const { documentRef, button } = setup();
        const options = { documentRef, opener: button };
        await openFeedbackDialog(options);
        const modal = modalFor(documentRef);
        let reveals = 0;
        modal.querySelector('[data-feedback-error]').scrollIntoView = () => { reveals++; };
        await modal.querySelector('form').emit('submit');
        await modal.emit('cancel');
        if (reopen) await openFeedbackDialog(options);
        const focused = documentRef.activeElement;
        documentRef.flushAnimationFrames();
        assert.equal(reveals, 1, 'dismissal invalidates the queued reveal even when the same draft reopens');
        assert.equal(documentRef.activeElement, focused);
        assert.equal(modal.open, reopen);
        resetLightboxDrafts(documentRef);
    }
}
async function queuedRevealRequiresTheSameErrorFocusAndVisibleDialog() {
    for (const change of ['clear error', 'replace error', 'move focus', 'hide dialog']) {
        const { documentRef } = setup();
        await openFeedbackDialog({ documentRef });
        const modal = modalFor(documentRef);
        const error = modal.querySelector('[data-feedback-error]');
        let reveals = 0;
        error.scrollIntoView = () => { reveals++; };
        await modal.querySelector('form').emit('submit');
        if (change === 'clear error') error.textContent = '';
        if (change === 'replace error') error.textContent = 'A newer error';
        if (change === 'move focus') modal.querySelector('[data-feedback-submit]').focus();
        if (change === 'hide dialog') modal.hidden = true;
        const message = error.textContent;
        const focused = documentRef.activeElement;
        documentRef.flushAnimationFrames();
        assert.equal(reveals, 1, change + ' invalidates the delayed scroll');
        assert.equal(error.textContent, message);
        assert.equal(documentRef.activeElement, focused);
        resetLightboxDrafts(documentRef);
    }
}
async function queuedRevealCannotAffectANewOwnerOrCapture() {
    const { documentRef } = setup();
    const capture = deferred();
    await openFeedbackDialog({ documentRef, onRequestScreenshot: () => capture.promise });
    const old = modalFor(documentRef);
    let reveals = 0;
    old.querySelector('[data-feedback-error]').scrollIntoView = () => { reveals++; };
    await old.querySelector('form').emit('submit');
    await requestImage(old);
    assert.equal(old.open, false);
    documentRef.flushAnimationFrames();
    assert.equal(reveals, 1, 'a new capture cannot receive an old validation scroll');
    capture.reject(new Error('Current capture failed'));
    await settle();
    assert.equal(reveals, 2);
    resetLightboxDrafts(documentRef);
    await openFeedbackDialog({ documentRef });
    const current = modalFor(documentRef);
    const field = current.querySelector('[name="comment"]');
    field.value = 'New owner draft';
    documentRef.flushAnimationFrames();
    assert.equal(reveals, 2, 'a queued failure from a disposed owner cannot scroll');
    assert.equal(current.open, true);
    assert.equal(current.querySelector('[data-feedback-error]').textContent, '');
    assert.equal(field.value, 'New owner draft');
    assert.equal(documentRef.activeElement, field);
    resetLightboxDrafts(documentRef);
}
async function onlyTheLatestQueuedErrorRevealRuns() {
    const { documentRef } = setup();
    await openFeedbackDialog({ documentRef });
    const modal = modalFor(documentRef);
    let reveals = 0;
    modal.querySelector('[data-feedback-error]').scrollIntoView = () => { reveals++; };
    await modal.querySelector('form').emit('submit');
    await modal.querySelector('form').emit('submit');
    assert.equal(reveals, 2);
    documentRef.flushAnimationFrames();
    assert.equal(reveals, 3, 'only the latest error schedules an effective follow-up reveal');
    documentRef.flushAnimationFrames();
    assert.equal(reveals, 3);
    resetLightboxDrafts(documentRef);
}
async function obsoleteCaptureFailureCannotRevealOrRefocusNewDialog() {
    const { documentRef } = setup();
    const capture = deferred();
    await openFeedbackDialog({ documentRef, onRequestScreenshot: () => capture.promise });
    const old = modalFor(documentRef);
    let staleReveals = 0;
    old.querySelector('[data-feedback-error]').scrollIntoView = () => { staleReveals++; };
    await requestImage(old);
    resetLightboxDrafts(documentRef);
    await openFeedbackDialog({ documentRef });
    const current = modalFor(documentRef);
    const field = current.querySelector('[name="comment"]');
    field.value = 'New owner draft';
    const focusedBeforeFailure = documentRef.activeElement;
    capture.reject(new Error('Obsolete synthetic capture failed'));
    await settle();
    assert.equal(staleReveals, 0);
    assert.equal(old.isConnected, false);
    assert.equal(modalFor(documentRef), current);
    assert.equal(current.open, true);
    assert.equal(current.querySelector('[data-feedback-error]').textContent, '');
    assert.equal(field.value, 'New owner draft');
    assert.equal(documentRef.activeElement, focusedBeforeFailure);
    resetLightboxDrafts(documentRef);
}
const settings = {
    feedbackEnabled: true, allowedRoles: [], teamsWebhookConfigured: false, teamsWebhookSource: 'none',
    originalDataWebhookConfigured: false, originalDataWebhookSource: 'none', publicBaseUrl: 'https://example.test',
    imageTtlDays: 14, maxImageBytes: 3145728
};
const response = value => ({ ok: true, json: async () => value });
function setupSettings() {
    const result = setup();
    result.button.setAttribute('id', 'contextualFeedbackSettingsButton');
    result.button.dataset.contextualFeedbackSettingsUrl = '/synthetic/settings';
    const feedbackButton = result.documentRef.createElement('button');
    feedbackButton.setAttribute('id', 'contextualFeedbackButton');
    result.documentRef.body.append(feedbackButton);
    globalThis.document = result.documentRef;
    initContextualFeedbackSettings({ documentRef: result.documentRef });
    return { ...result, feedbackButton };
}
async function staleSettingsLoadAndSaveCannotMutateNewSession() {
    const { documentRef, button, feedbackButton } = setupSettings();
    const oldLoad = deferred();
    globalThis.fetch = () => oldLoad.promise;
    await button.emit('click');
    const old = settingsFor(documentRef);
    resetLightboxDrafts(documentRef);
    const newLoad = deferred();
    globalThis.fetch = () => newLoad.promise;
    await button.emit('click');
    const current = settingsFor(documentRef);
    oldLoad.resolve(response(settings));
    await settle();
    assert.equal(old.isConnected, false);
    assert.equal(current.querySelector('[data-feedback-settings-form]'), null);
    assert.equal(button.disabled, true, 'old load cannot unlock the current opener');
    newLoad.resolve(response(settings));
    await settle();
    const save = deferred();
    globalThis.fetch = () => save.promise;
    const oldForm = current.querySelector('form');
    const pending = current.emit('submit', { target: oldForm });
    await settle();
    resetLightboxDrafts(documentRef);
    globalThis.fetch = async () => response(settings);
    await button.emit('click');
    await settle();
    const newest = settingsFor(documentRef);
    const draft = newest.querySelector('[name="publicBaseUrl"]');
    draft.value = 'https://new-draft.example.test';
    save.resolve(response({ ...settings, feedbackEnabled: false }));
    await pending;
    assert.equal(draft.value, 'https://new-draft.example.test');
    assert.equal(feedbackButton.hidden, false, 'old save cannot alter the new feature state');
    assert.equal(button.disabled, true);
    assert.equal(newest.open, true);
    resetLightboxDrafts(documentRef);
}
async function settingsLoadFailureCanRetryAndRestoreOpener() {
    const { documentRef, button } = setupSettings();
    globalThis.fetch = async () => { throw new Error('Synthetic load failure'); };
    await button.emit('click');
    await settle();
    const modal = settingsFor(documentRef);
    assert.equal(modal.querySelector('[data-feedback-settings-load-error]').textContent, 'Synthetic load failure');
    const retry = modal.querySelector('[data-feedback-settings-retry]');
    assert.equal(retry.hidden, false);
    globalThis.fetch = async () => response(settings);
    await modal.emit('click', { target: retry });
    await settle();
    assert.ok(modal.querySelector('[data-feedback-settings-form]'));
    modal.querySelector('[name="publicBaseUrl"]').value = 'https://retained.example.test';
    await modal.emit('cancel');
    assert.equal(documentRef.activeElement, button);
    assert.equal(button.disabled, false);
    await button.emit('click');
    assert.equal(settingsFor(documentRef), modal);
    assert.equal(modal.querySelector('[name="publicBaseUrl"]').value, 'https://retained.example.test');
    resetLightboxDrafts(documentRef);
}
async function retainedSettingsFollowTheAppLanguageWithoutLosingEdits() {
    const { documentRef, button } = setupSettings();
    const previousLocale = i18n.getLocale();
    globalThis.window = { i18n };
    let loadCount = 0;
    let submitted;
    globalThis.fetch = async (_url, request) => {
        if (request.method === 'GET') {
            loadCount += 1;
            return response(settings);
        }
        submitted = JSON.parse(request.body);
        return response({ ...settings, teamsWebhookConfigured: true });
    };
    try {
        setAppLocale('en');
        await button.emit('click');
        await settle();
        const modal = settingsFor(documentRef);
        const title = modal.querySelector('#contextualFeedbackSettingsTitle');
        const closeButton = modal.querySelector('.contextual-feedback-close');
        const form = modal.querySelector('form');
        const draft = form.querySelector('[name="publicBaseUrl"]');
        const enabled = form.querySelector('[name="feedbackEnabled"]');
        const save = form.querySelector('[type="submit"]');
        const roles = form.querySelector('[data-feedback-settings-allowed-roles]');
        const configured = form.querySelector('[data-webhook-configured]');
        const placeholder = form.querySelector('[name="webhookUrl"]');
        const englishPlaceholder = placeholder.getAttribute('placeholder');
        assert.equal(title.textContent, 'Settings');
        draft.value = 'https://retained.example.test';
        enabled.checked = false;

        await modal.emit('cancel');
        setAppLocale('nl');
        await button.emit('click');
        assert.equal(title.textContent, 'Instellingen');
        assert.equal(closeButton.getAttribute('aria-label'), 'Sluiten');
        assert.equal(save.textContent, 'Opslaan');
        assert.match(roles.textContent, /^Toegestane rollen:/);
        assert.equal(configured.textContent, 'Niet ingesteld');
        assert.notEqual(placeholder.getAttribute('placeholder'), englishPlaceholder);
        assert.equal(draft.value, 'https://retained.example.test');
        assert.equal(enabled.checked, false);

        await modal.emit('submit', { target: form });
        assert.equal(submitted.publicBaseUrl, draft.value);
        assert.equal(submitted.feedbackEnabled, false);
        assert.equal(configured.textContent, 'Ingesteld');
        await modal.emit('cancel');
        setAppLocale('en');
        await button.emit('click');
        assert.equal(settingsFor(documentRef), modal);
        assert.equal(modal.querySelector('form'), form);
        assert.equal(title.textContent, 'Settings');
        assert.equal(closeButton.getAttribute('aria-label'), 'Close');
        assert.equal(save.textContent, 'Save');
        assert.match(roles.textContent, /^Allowed roles:/);
        assert.equal(configured.textContent, 'Configured');
        assert.equal(placeholder.getAttribute('placeholder'), englishPlaceholder);
        assert.equal(draft.value, 'https://retained.example.test');
        assert.equal(enabled.checked, false);
        assert.equal(loadCount, 1);
    } finally {
        resetLightboxDrafts(documentRef);
        i18n.setLocale(previousLocale);
    }
}
async function oldFeatureSubmissionCannotUnlockNewOpener() {
    const { documentRef, button } = setup();
    button.setAttribute('id', 'contextualFeedbackButton');
    globalThis.document = documentRef;
    const windowRef = { location: { href: 'https://example.test/kiwi', pathname: '/kiwi', search: '' }, navigator: { userAgent: 'Synthetic unit controller' } };
    globalThis.window = windowRef;
    initContextualFeedbackFeature({ documentRef, windowRef });
    const delivery = deferred();
    globalThis.fetch = () => delivery.promise;
    await button.emit('click');
    const old = modalFor(documentRef);
    old.querySelector('[name="comment"]').value = 'Synthetic feature submission';
    const pending = old.querySelector('form').emit('submit');
    await settle();
    resetLightboxDrafts(documentRef);
    await button.emit('click');
    const current = modalFor(documentRef);
    delivery.resolve(response({ teamsDeliveryStatus: 'sent' }));
    await pending;
    assert.equal(button.disabled, true);
    assert.equal(button.classList.contains('is-active'), true);
    assert.equal(current.open, true);
    await current.emit('cancel');
    assert.equal(button.disabled, false);
    resetLightboxDrafts(documentRef);
}
try {
    await feedbackShieldAndRetainedDraft();
    await retainedScreenshotAndErrorFollowTheAppLanguage();
    await staleCaptureAndInitializeCannotRestoreOldDialog();
    await staleSubmitCannotDeleteNewDialogOrShield();
    await staleScreenshotSwitchAndExportCannotAffectNewOwner();
    await submissionFailureRestoresControlsAndRetainsValues();
    await validationRevealsOnlyTheCurrentOpenDialog();
    await captureFailureRevealsAfterRetainedButtonFocus();
    await queuedRevealCannotScrollClosedOrReopenedDialog();
    await queuedRevealRequiresTheSameErrorFocusAndVisibleDialog();
    await queuedRevealCannotAffectANewOwnerOrCapture();
    await onlyTheLatestQueuedErrorRevealRuns();
    await obsoleteCaptureFailureCannotRevealOrRefocusNewDialog();
    await staleSettingsLoadAndSaveCannotMutateNewSession();
    await settingsLoadFailureCanRetryAndRestoreOpener();
    await retainedSettingsFollowTheAppLanguageWithoutLosingEdits();
    await oldFeatureSubmissionCannotUnlockNewOpener();
} finally {
    globalThis.FormData = originalFormData;
    globalThis.fetch = originalFetch;
    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
    AnnotationCanvas.prototype.initialize = originalInitialize;
    AnnotationCanvas.prototype.destroy = originalDestroy;
}
