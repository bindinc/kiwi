import { subscriptionCodes, paymentCodes, invoiceCodes } from './abel-order-codes.js';

function sourceText(raw) {
    if (typeof raw !== 'string') return '';
    const text = raw.trim();
    return text.toUpperCase() === 'NULL' ? '' : text;
}

function codeDescription(table, raw, description) {
    const code = sourceText(raw);
    return table.get(code.toUpperCase()) || sourceText(description) || code;
}

function commitmentLabel(code, label) {
    const match = /^(\d+)(ED|MND)$/.exec(code.toUpperCase());
    if (!match) return code;
    const [, count, unit] = match;
    const terms = unit === 'ED' ? ['issue', 'issues'] : ['month', 'months'];
    return count + ' ' + label(terms[count === '1' ? 0 : 1]);
}

export function orderDescriptions(order, label) {
    const code = sourceText(order.subscriptionType);
    const [description, defaultCommitment, stopRule] = subscriptionCodes.get(code.toUpperCase()) || [];
    const commitment = sourceText(order.commitmentCode);
    const commitmentDescription = sourceText(order.commitmentDescription);
    const calculation = sourceText(order.terminationCalculation);
    const stopLabel = (rule) => rule === 'EINDEPROEF' ? label('endOfTrial') : rule;
    return {
        type: description || sourceText(order.subscriptionTypeDescription) || code,
        payment: codeDescription(paymentCodes, order.paymentMethod, order.paymentMethodDescription),
        rhythm: codeDescription(invoiceCodes, order.invoiceFrequency, order.invoiceFrequencyDescription),
        commitment: commitmentDescription || commitmentLabel(commitment || defaultCommitment || '', label),
        usesDefaultCommitment: !commitment && !commitmentDescription,
        defaultStop: stopLabel(stopRule),
        terminationCalculation: sourceText(order.terminationCalculationDescription) || stopLabel(calculation)
    };
}
