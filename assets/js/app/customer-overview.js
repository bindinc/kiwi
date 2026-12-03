import { orderDescriptions, terminationReasonLabel } from './order-descriptions.js';
import { subscriptionPeriods } from './subscription-periods.js';
import {
    createHistoryLoader, historyDate, historyPageSize, historySources, historyTerms, subscriptionHistory
} from './subscription-history.js';
import nl from '../i18n/nl.js';
import { escapeText, iconLabel } from './interface-icons.js';
import { localCalendarDate } from './subscription-start-dates.js';
import { formatDate } from './slices/contact-history-slice.js';

export function overviewLabel(key) {
    return globalThis.translate?.('overview.' + key, {}, nl.overview[key]) ?? nl.overview[key];
}
function value(raw) {
    return raw === null || raw === undefined || raw === '' ? overviewLabel('unknown') : String(raw);
}
function date(raw) {
    return raw ? formatDate(String(raw).slice(0, 10) + 'T12:00:00') : overviewLabel('unknown');
}
function publicationStatus(sub, today) {
    if (['transferred', 'restituted', 'cancelled', 'ended'].includes(sub.status)) return sub.status;
    if (sub.endDate && sub.endDate < today) return 'ended';
    if (sub.status === 'future' || (sub.startDate && sub.startDate > today)) return 'future';
    return sub.status === 'active' ? 'active' : 'unknown';
}
function term(key, display, sensitive = '') {
    return `<div><dt>${overviewLabel(key)}</dt><dd${sensitive ? ` data-feedback-sensitive="${sensitive}"` : ''}>${escapeText(value(display))}</dd></div>`;
}
function orderActions(sub, status, customer) {
    if (sub.sourceSystem === 'subscription-api' || customer.canEditProfile === false) return '';
    const actions = {
        active: [
            ['edit-subscription', 'edit', 'edit'],
            ['cancel-subscription', 'ban', 'cancel']
        ],
        ended: [['start-winback-for-subscription', 'target', 'winback']],
        cancelled: [['start-winback-for-subscription', 'target', 'winback']],
        restituted: [['revert-restitution', 'transfer', 'transfer']]
    };
    return (actions[status] || [])
        .map(
            ([action, icon, label]) =>
                `<button type="button" class="btn btn-small btn-secondary" data-action="${action}" data-arg-sub-id="${escapeText(sub.id)}">${iconLabel(icon, overviewLabel(label))}</button>`
        )
        .join(' ');
}
function payerLabel(sub, customer) {
    if (sub.payer === 'self') return overviewLabel('self');
    if (sub.payer != null) return sub.payer;
    if (sub.requesterPersonId == null) return null;
    return String(sub.requesterPersonId) === String(customer.id) ? overviewLabel('self') : sub.requesterPersonId;
}
const coverTitles = new Set(['avrobode', 'kromagazine', 'mikrogids', 'ncrvgids', 'televizier', 'troskompas', 'tvkrant']);
const membershipLogos = { ATV: 'avrotrosLogo', ATL: 'avrotrosLogo', ATM: 'avrotrosLogo', STKN: 'kroncrvLogo' };

function publicationCover(sub) {
    if (sub.kind === 'membership') {
        const src = globalThis.kiwiAssetPaths?.[membershipLogos[sub.titleCode]];
        return src ? `<img class="record-cover record-membership-logo" src="${escapeText(src)}" alt="" width="100" height="145">` : '';
    }
    const title = [sub.fullTitle, sub.magazine]
        .map((name) => String(name || '').toLowerCase().replace(/[ -]/g, ''))
        .find((name) => coverTitles.has(name));
    if (!title) return '';
    const base = globalThis.kiwiBasePath || '';
    return `<img class="record-cover" src="${escapeText(base)}/api/v1/catalog/covers/${title}" alt="" width="100" height="145" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
}
function publicationTerms(sub, customer, today, descriptions) {
    const status = publicationStatus(sub, today);
    const amount = sub.outstandingAmount;
    const balance =
        typeof amount === 'number' && Number.isFinite(amount)
            ? new Intl.NumberFormat(document.documentElement?.lang || 'nl', {
                  style: 'currency',
                  currency: 'EUR'
              }).format(amount)
            : null;
    const datesAndTerms = [
        term('start', date(sub.startDate)),
        term('end', date(sub.endDate)),
        term('type', descriptions.type),
        term('price', sub.priceGroup),
        term('entered', sub.entryDate ? date(sub.entryDate) : null)
    ];
    const billing = [
        term(
            'reason',
            terminationReasonLabel(sub) || (sub.status === 'cancelled' || sub.terminationDate ? null : '—')
        ),
        term('payment', descriptions.payment),
        term('rhythm', descriptions.rhythm),
        term('billed', sub.billedThrough ? date(sub.billedThrough) : null),
        term('payer', payerLabel(sub, customer), 'id')
    ];
    const acquisition = [
        term('sales', sub.salesCode),
        term('conversion', sub.conversionType),
        term('balance', balance)
    ];
    if (descriptions.commitment) {
        const key = descriptions.usesDefaultCommitment ? 'defaultCommitment' : 'orderCommitment';
        acquisition.push(term(key, descriptions.commitment));
    }
    if (descriptions.defaultStop) acquisition.push(term('defaultStop', descriptions.defaultStop));
    if (descriptions.terminationCalculation) billing.push(term('terminationCalculation', descriptions.terminationCalculation));
    const extra = [sub.durationLabel || sub.duration];
    if (sub.refundInfo?.email) extra.push(overviewLabel('refundTo') + ' · ' + sub.refundInfo.email);
    if (sub.transferredTo)
        extra.push(
            overviewLabel('transferredTo') +
                ' · ' +
                [
                    sub.transferredTo.firstName,
                    sub.transferredTo.middleName,
                    sub.transferredTo.lastName,
                    sub.transferredTo.email
                ]
                    .filter(Boolean)
                    .join(' ')
        );
    if (sub.lastEdition && customer.sourceSystem !== 'subscription-api')
        extra.push(overviewLabel('lastEdition') + ' · ' + date(sub.lastEdition));
    const scheduled = [
        [sub.terminationDate, 'termination'],
        [sub.conversionDate, 'conversion']
    ]
        .filter(([day]) => day)
        .map(([day, key]) => `${overviewLabel(key)} · ${date(day)}${day > today ? ` · ${overviewLabel('future')}` : ''}`);
    const actions = orderActions(sub, status, customer);
    return `<div class="record-terms">${[datesAndTerms, billing, acquisition].map(fields => '<dl>' + fields.join('') + '</dl>').join('')}</div>
        ${[...scheduled, ...extra]
            .filter(Boolean)
            .map((text) => `<p class="record-note">${escapeText(text)}</p>`)
            .join('')}
        ${actions ? `<div class="record-actions">${actions}</div>` : ''}`;
}

function publicationName(sub) {
    const title = sub.fullTitle || (sub.magazine !== sub.titleCode && sub.magazine) || overviewLabel('unknownTitle');
    return (sub.titleCode || overviewLabel('unknownCode')) + ' – ' + title;
}

function leadingPeriod(periods, today) {
    const active = periods.filter((sub) => publicationStatus(sub, today) === 'active');
    return active.at(-1) || periods.find((sub) => publicationStatus(sub, today) === 'future') || periods.at(-1);
}

function periodDetails(sub, index, lead, customer, today) {
    const label = overviewLabel(index === 0 ? 'firstPeriod' : 'followupPeriod');
    const status = overviewLabel(publicationStatus(sub, today));
    const name = publicationName(sub) !== publicationName(lead) ? publicationName(sub) + ' · ' : '';
    const descriptions = orderDescriptions(sub, overviewLabel);
    const payment = [descriptions.type, descriptions.payment, descriptions.rhythm].filter(Boolean).join(' · ');
    return `<details class="record-period"${sub === lead ? ' open' : ''}>
        <summary><strong>${label}</strong> · ${status} · ${date(sub.periodStartDate ?? sub.startDate)} – ${date(sub.endDate)}
        <span class="record-period-payment">${escapeText(name + payment)}</span></summary>
        ${publicationTerms(sub, customer, today, descriptions)}</details>`;
}

function publicationCard({ periods, lead }, customer, today) {
    const status = publicationStatus(lead, today);
    const kind = { membership: 'membership', guide: 'guide' }[lead.kind] || 'unknownKind';
    const contents = periods.length === 1
        ? publicationTerms(lead, customer, today, orderDescriptions(lead, overviewLabel))
        : periods.map((sub, index) => periodDetails(sub, index, lead, customer, today)).join('');
    return `<article class="record-publication">
        ${publicationCover(lead)}
        <div class="record-publication-body">
        <header><div class="subscription-name" data-feedback-public>${escapeText(publicationName(lead))}</div>
        <span class="record-kind">${overviewLabel(kind)}</span><span class="subscription-status status-${status}">${overviewLabel(status)}</span></header>
        ${contents}
        </div></article>`;
}
function publications(customer, today = localCalendarDate()) {
    const orders = customer?.subscriptions || [];
    const state = customer?.ordersState;
    const warning = state === 'unavailable' || state === 'partial' ? `<p role="status">${overviewLabel(state)}</p>` : '';
    if (!orders.length) return warning || `<p class="empty-state-small">${overviewLabel('none')}</p>`;
    const priority = { active: 0, future: 1 };
    const groups = subscriptionPeriods(orders).map((periods) => ({ periods, lead: leadingPeriod(periods, today) }));
    const sorted = groups.sort(
        ({ lead: a }, { lead: b }) =>
            (priority[publicationStatus(a, today)] ?? 2) - (priority[publicationStatus(b, today)] ?? 2) ||
            String(b.startDate || '').localeCompare(a.startDate || '')
    );
    return warning + sorted.map((group) => publicationCard(group, customer, today)).join('');
}

function element(tag, text) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
}
function disclosure(parent, label) {
    const details = element('details');
    details.append(element('summary', label));
    parent.append(details);
    return details;
}
function localHistory(root, customer) {
    const contact = [...(customer.contactHistory || [])].sort((a, b) => String(b.date).localeCompare(a.date));
    const notes = customer.deliveryRemarks || {};
    const sections = [
        ['events', contact.map((entry) => `${date(entry.date)} · ${entry.description || entry.type}`)],
        [
            'complaints',
            contact
                .filter((entry) => /klacht|complaint|editie verzonden/i.test(entry.type))
                .map((entry) => `${date(entry.date)} · ${entry.description}`)
        ],
        [
            'intermissions',
            contact
                .filter((entry) => /onderbreking|intermission/i.test(entry.type))
                .map((entry) => `${date(entry.date)} · ${entry.description}`)
        ],
        [
            'terminations',
            contact
                .filter((entry) => /opgezegd|opzegging|subscription_cancelled/i.test(entry.type))
                .map((entry) => `${date(entry.date)} · ${entry.description}`)
                .concat(
                    (customer.subscriptions || [])
                        .filter((sub) => sub.terminationDate || sub.status === 'cancelled')
                        .map((sub) => `${date(sub.terminationDate || sub.endDate)} · ${sub.magazine}`)
                )
        ],
        [
            'notes',
            [
                notes.default,
                ...(notes.history || []).map((note) => `${date(note.date)} · ${note.remark}`)
            ].filter(Boolean)
        ]
    ];
    for (const [key, lines] of sections) {
        const block = disclosure(root, overviewLabel(key));
        if (!lines.length) block.append(element('p', overviewLabel('noneRecorded')));
        else for (const line of lines) block.append(element('p', line));
    }
}
function historyText(tag, content, className, sensitive) {
    const node = element(tag, content);
    if (className) node.className = className;
    if (sensitive) node.setAttribute('data-feedback-sensitive', sensitive);
    return node;
}

function historyDateRange(entry) {
    const start = historyDate(entry.start);
    const end = historyDate(entry.end);
    if (!end || end === start) return date(start);
    return date(start) + ' – ' + date(end);
}

function historyDetails(terms, context) {
    const details = historyText('details', null, 'record-timeline-details');
    const summary = element('summary', overviewLabel('historyDetails'));
    summary.setAttribute('aria-label', overviewLabel('historyDetails') + ' · ' + context);
    const list = element('dl');
    for (const [key, value] of Object.entries(terms)) {
        if (!value) continue;
        const term = element('div');
        term.append(element('dt', overviewLabel(key)), element('dd', value));
        list.append(term);
    }
    if (!list.childElementCount) return null;
    details.append(summary, list);
    return details;
}

function timelineCurrent(entry) {
    const summary = historyText('div', null, 'record-timeline-current');
    const range = historyDateRange(entry);
    const terms = historyTerms(entry, overviewLabel);
    const main = element('div');
    main.append(historyText('strong', overviewLabel('historyCurrent')), historyText('span', range));
    const billing = ['payment', 'rhythm']
        .filter((key) => terms[key])
        .map((key) => overviewLabel(key) + ' ' + terms[key]);
    if (billing.length) main.append(historyText('p', billing.join(' · ')));
    summary.append(main);
    const details = historyDetails(terms, overviewLabel('historyCurrent'));
    if (details) summary.append(details);
    return summary;
}

function timelineMemo(text) {
    if (typeof text !== 'string' || !text.trim()) return null;

    const note = historyText('div', null, 'record-timeline-note');
    const heading = historyText('strong', null, 'record-timeline-note-title');
    heading.innerHTML = iconLabel('clipboard', overviewLabel('historyMemo'));
    note.append(heading, historyText('p', text, 'record-timeline-memo', 'opaque-text'));
    return note;
}

function timelineEvent(event, showOrder, consolidated) {
    const row = historyText('li', null, 'record-timeline-event');
    const day = historyText(event.start ? 'time' : 'span', date(event.start), 'record-timeline-date');
    if (event.start) day.dateTime = event.start;
    const body = historyText('div', null, 'record-timeline-event-body');
    const note = timelineMemo(event.entry.memo);
    if (note) body.append(note);
    const kind = note && event.kind === 'historyComplaint' ? 'historyAbelRecord' : event.kind;
    const category = historyText('div', overviewLabel(kind), 'record-timeline-kind');
    if (event.future) category.append(' · ', overviewLabel('future'));
    body.append(category);
    if (showOrder || consolidated) {
        const reference = historyText('p', consolidated ? publicationName(event.order) : '', 'record-timeline-meta');
        const orderNumber = event.order.orderNumber || event.order.id;
        if (orderNumber) {
            if (consolidated) reference.append(' · ');
            reference.append(overviewLabel('historyOrder') + ' ', historyText('span', orderNumber, '', 'id'));
        }
        if (reference.textContent) body.append(reference);
    }
    if (event.terms) {
        for (const change of event.changes) {
            const changeLabel = overviewLabel(change.key) + ' · ' + change.before + ' → ' + change.after;
            body.append(historyText('p', changeLabel, 'record-timeline-event-title'));
        }
        body.append(historyText('p', historyDateRange(event.entry), 'record-timeline-meta'));
        const details = historyDetails(event.terms, overviewLabel(event.kind) + ' · ' + date(event.start));
        if (details) body.append(details);
    } else {
        const { label, start, end } = event.entry;
        if (label) body.append(historyText('p', label, 'record-timeline-event-title', 'opaque-text'));
        if (historyDate(end) && historyDate(end) !== historyDate(start)) {
            body.append(historyText('p', historyDateRange(event.entry), 'record-timeline-meta'));
        }
    }
    row.append(day, body);
    return row;
}

function preserveTimelineNode(previous, next) {
    if (!previous || !next) return next;
    const before = previous.querySelector('details');
    const after = next.querySelector('details');
    if (before && after) after.open = before.open;
    if (previous.hasAttribute('tabindex')) next.tabIndex = previous.tabIndex;
    return previous.isEqualNode(next) ? previous : next;
}

function mountTimeline(parent, periods, activeOrder, sources, loader, today, { consolidated = false, missing = false } = {}) {
    const wrapper = historyText('div', null, consolidated ? 'record-timeline record-timeline-consolidated' : 'record-timeline');
    wrapper.tabIndex = -1;
    const currentRegion = element('div');
    if (!consolidated) wrapper.append(currentRegion, historyText('h4', overviewLabel('historyTimeline'), 'record-timeline-heading'));
    const message = historyText('p', '', 'record-timeline-message');
    message.setAttribute('role', 'status');
    const list = historyText('ol', null, 'record-timeline-list');
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', overviewLabel('historyNewestFirst'));
    const retry = historyText('button', overviewLabel('retry'), 'btn btn-small btn-secondary');
    const scan = historyText('button', overviewLabel('historySearchMore'), 'btn btn-small btn-secondary');
    const more = historyText('button', overviewLabel('historyLoadOlder'), 'btn btn-small btn-secondary');
    retry.type = scan.type = more.type = 'button';
    more.hidden = scan.hidden = retry.hidden = true;
    wrapper.append(message, retry, scan, list, more);
    parent.append(wrapper);

    let events = [];
    let visibleLimit = historyPageSize;
    let lastSourceState;
    let rows = new Map();

    function updateRows() {
        const focused = document.activeElement;
        const focusedSummary = focused?.matches('summary');
        let focusTarget;
        const updated = new Map();
        for (const event of events.slice(0, visibleLimit)) {
            const previous = rows.get(event.key);
            const next = preserveTimelineNode(previous, timelineEvent(event, periods.length > 1, consolidated));
            if (previous?.contains(focused)) focusTarget = focusedSummary ? next.querySelector('summary') : next;
            updated.set(event.key, next);
        }
        let position = list.firstElementChild;
        for (const row of updated.values()) {
            if (row === position) {
                position = position.nextElementSibling;
                continue;
            }
            if (row.parentNode === list && typeof list.moveBefore === 'function') list.moveBefore(row, position);
            else list.insertBefore(row, position);
        }
        while (position) {
            const next = position.nextElementSibling;
            position.remove();
            position = next;
        }
        const hadRowFocus = [...rows.values()].some((row) => row.contains(focused));
        rows = updated;
        if (hadRowFocus && document.activeElement !== focusTarget) {
            (focusTarget || wrapper).focus({ preventScroll: true });
        }
    }

    function updateCurrent(current) {
        const previous = currentRegion.firstElementChild;
        const next = preserveTimelineNode(previous, current ? timelineCurrent(current) : null);
        if (next === previous) return;
        const hadFocus = currentRegion.contains(document.activeElement);
        currentRegion.replaceChildren(...(next ? [next] : []));
        if (hadFocus) (next?.querySelector('summary') || wrapper).focus({ preventScroll: true });
    }

    function setStatus(key) {
        const text = key ? overviewLabel(key) : '';
        if (message.textContent !== text) message.textContent = text;
    }

    function update() {
        if (!consolidated && !parent.open) return;
        const sourceState = sources.map(({ nextPage, pending, done, failed }) =>
            `${nextPage}:${Boolean(pending)}:${Boolean(done)}:${Boolean(failed)}`).join(',');
        if (lastSourceState === sourceState) return;
        lastSourceState = sourceState;
        const loading = sources.some((source) => source.pending);
        const failed = sources.some((source) => source.failed);
        const remaining = sources.some((source) => !source.done && !source.failed);
        const history = subscriptionHistory(periods, activeOrder, sources, today, overviewLabel);
        events = history.events;
        if (!consolidated) updateCurrent(history.current);
        updateRows();

        if (loading) setStatus(events.length ? 'historyProvisional' : 'loading');
        else if (failed || missing || periods.some((period) => !period.historyOrderId)) {
            setStatus(events.length ? 'historyPartial' : 'unavailableHistory');
        } else if (remaining) setStatus('historyUnscanned');
        else setStatus(events.length ? null : 'noneRecorded');

        const focused = document.activeElement;
        retry.hidden = loading || !failed;
        scan.hidden = loading || !remaining;
        more.hidden = loading || remaining || events.length <= visibleLimit;
        if ([retry, scan, more].some((button) => button === focused && button.hidden)) {
            wrapper.focus({ preventScroll: true });
        }
    }

    retry.addEventListener('click', () => loader.load(sources, { retry: true }));
    scan.addEventListener('click', () => loader.load(sources));
    more.addEventListener('click', () => {
        const firstNewRow = events[visibleLimit];
        visibleLimit += historyPageSize;
        updateRows();
        more.hidden = events.length <= visibleLimit;
        const row = rows.get(firstNewRow?.key);
        if (row) {
            row.tabIndex = -1;
            row.focus();
        }
    });
    if (!consolidated) parent.addEventListener('toggle', update);
    return { wrapper, update };
}

function renderHistory(customer, personsUrl, api) {
    const root = document.getElementById('customerRecordHistory');
    if (!root?.replaceChildren) return;
    root.replaceChildren();
    if (customer.sourceSystem !== 'subscription-api') return localHistory(root, customer);
    const sidebar = document.getElementById('contactHistory');
    sidebar?.replaceChildren();
    const orders = customer.subscriptions || [];
    if (customer.ordersState === 'unavailable' || !orders.length) {
        const key = customer.ordersState === 'loaded' ? 'noOrderHistory' : 'unavailableHistory';
        root.append(element('p', overviewLabel(key)));
        sidebar?.append(element('p', overviewLabel(key)));
        return;
    }
    const today = localCalendarDate();
    const sources = historySources(orders, customer, personsUrl);
    const views = [];
    let lifetime;
    let scheduled = false;
    const loader = createHistoryLoader(api, () => lifetime?.isConnected, () => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            if (!lifetime?.isConnected) return;
            for (const view of views) view.update();
        });
    });
    for (const periods of subscriptionPeriods(orders)) {
        const lead = leadingPeriod(periods, today);
        const group = disclosure(root, publicationName(lead));
        group.className = 'record-history-subscription';
        const number = lead.orderNumber || lead.id;
        if (periods.length === 1 && number) {
            group.firstElementChild.append(' · ', historyText('span', number, '', 'id'));
        }
        const activeOrder = publicationStatus(lead, today) === 'active' ? lead : null;
        const groupSources = sources.filter(({ order }) => periods.includes(order));
        views.push(mountTimeline(group, periods, activeOrder, groupSources, loader, today));
    }
    // Both views consume the same customer-scoped pages and retries.
    lifetime = root.firstElementChild;
    if (sidebar) {
        const sidebarView = mountTimeline(sidebar, orders, null, sources, loader, today, {
            consolidated: true, missing: customer.ordersState === 'partial'
        });
        lifetime = sidebarView.wrapper;
        views.push(sidebarView);
    }
    loader.load(sources);
}

export { publications, renderHistory, publicationStatus };
