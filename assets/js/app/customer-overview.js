import { orderDescriptions } from './order-descriptions.js';
import { subscriptionPeriods } from './subscription-periods.js';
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
            sub.terminationReason || (sub.status === 'cancelled' || sub.terminationDate ? null : '—')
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
function periodLabel(entry, today) {
    if (entry.start && entry.start.slice(0, 10) > today) return overviewLabel('future');
    if (entry.end && entry.end.slice(0, 10) < today) return overviewLabel('past');
    return entry.start ? overviewLabel('current') : '';
}

function remoteSection(root, label, url, api) {
    const block = disclosure(root, label);
    const content = element('div');
    const button = element('button', overviewLabel('more'));
    button.type = 'button';
    button.className = 'btn btn-small btn-secondary';
    button.hidden = true;
    const message = element('p');
    message.hidden = true;
    message.setAttribute('role', 'status');
    block.append(content, message, button);
    let page = 0;
    let loading = false;
    async function load() {
        if (loading || !block.isConnected) return;
        loading = true;
        button.disabled = true;
        message.textContent = overviewLabel('loading');
        message.hidden = false;
        try {
            const result = await api.get(`${url}&page=${page}`);
            if (!block.isConnected) return;
            message.hidden = true;
            for (const entry of result.items) {
                const state = periodLabel(entry, localCalendarDate());
                const descriptions = orderDescriptions({ ...entry, subscriptionType: entry.subscriptionType ?? entry.type }, overviewLabel);
                const text = [
                    state,
                    `${date(entry.start)} – ${date(entry.end)}`,
                    entry.label,
                    descriptions.type,
                    entry.priceGroup && `${overviewLabel('price')} ${entry.priceGroup}`,
                    descriptions.payment && `${overviewLabel('payment')} ${descriptions.payment}`,
                    descriptions.rhythm && `${overviewLabel('rhythm')} ${descriptions.rhythm}`,
                    descriptions.commitment && `${overviewLabel(descriptions.usesDefaultCommitment ? 'defaultCommitment' : 'orderCommitment')} ${descriptions.commitment}`,
                    descriptions.defaultStop && `${overviewLabel('defaultStop')} ${descriptions.defaultStop}`,
                    descriptions.terminationCalculation && `${overviewLabel('terminationCalculation')} ${descriptions.terminationCalculation}`,
                    entry.memo
                ]
                    .filter(Boolean)
                    .join(' · ');
                content.append(element('p', text));
            }
            if (!content.children.length && !result.hasMore) content.append(element('p', overviewLabel('noneRecorded')));
            page++;
            button.textContent = overviewLabel('more');
            button.hidden = !result.hasMore;
        } catch {
            message.textContent = overviewLabel('unavailableHistory');
            button.hidden = false;
            button.textContent = overviewLabel('retry');
        } finally {
            button.disabled = false;
            loading = false;
        }
    }
    button.addEventListener('click', load);
    block.addEventListener('toggle', () => {
        if (block.open && !content.children.length) void load();
    });
}
function renderHistory(customer, personsUrl, api) {
    const root = document.getElementById('customerRecordHistory');
    if (!root?.replaceChildren) return;
    root.replaceChildren();
    if (customer.sourceSystem !== 'subscription-api') return localHistory(root, customer);
    const orders = customer.subscriptions || [];
    if (customer.ordersState === 'unavailable' || !orders.length) {
        root.append(
            element('p', overviewLabel(customer.ordersState === 'loaded' ? 'noOrderHistory' : 'unavailableHistory'))
        );
        return;
    }
    for (const periods of subscriptionPeriods(orders)) {
        const lead = leadingPeriod(periods, localCalendarDate());
        const name = publicationName(lead);
        const label = periods.length > 1 ? name : name + ' · ' + (lead.orderNumber || lead.id);
        const group = disclosure(root, label);
        periods.forEach((sub, index) => {
            const periodName = overviewLabel(index === 0 ? 'firstPeriod' : 'followupPeriod');
            const section = periods.length === 1 ? group : disclosure(group, periodName + ' · ' + (sub.orderNumber || sub.id));
            renderOrderHistory(section, sub, customer, personsUrl, api);
        });
    }
}
function renderOrderHistory(group, sub, customer, personsUrl, api) {
    if (sub.terminationDate)
        group.append(
            element(
                'p',
                `${overviewLabel('termination')} · ${date(sub.terminationDate)} · ${value(sub.terminationReason)}`
            )
        );
    if (!sub.historyOrderId) {
        group.append(element('p', overviewLabel('unavailableHistory')));
        return;
    }
    const base = `${personsUrl}/${encodeURIComponent(customer.personId)}/orders/${encodeURIComponent(sub.historyOrderId)}`;
    for (const [section, label] of [
        ['revisions', 'revisions'],
        ['complaints', 'complaintNotes'],
        ['intermissions', 'intermissionNotes']
    ]) {
        remoteSection(
            group,
            overviewLabel(label),
            `${base}/${section}?credentialKey=${encodeURIComponent(customer.credentialKey)}`,
            api
        );
    }
}

export { publications, renderHistory, publicationStatus };
