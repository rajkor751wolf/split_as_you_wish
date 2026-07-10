/**
 * Split calculation utilities for the Splitwise Clone backend.
 *
 * Exports:
 *   calculateBalances(expenses, settlements, members)
 *     → { balances, netByUser }
 *
 *   simplifyDebts(netByUser)
 *     → Array<{ from, to, amount }>
 *
 *   calculateExpenseSplits(totalAmount, splitType, participants, splitsInput)
 *     → Array<{ user_id, amount, percentage?, shares? }>
 */

/**
 * Build a net-balance map for every member of a group.
 *
 * @param {Array}  expenses    - expense rows joined with expense_splits
 * @param {Array}  settlements - settlement rows
 * @param {Array}  members     - profile rows of group members
 * @returns {{ netByUser: Object, owedToUser: Object, owedByUser: Object }}
 */
export function calculateBalances(expenses, settlements, members) {
    // Initialize net balance to 0 for every member
    const net = {};
    members.forEach(m => { net[m.id] = 0; });

    // Process expenses
    for (const expense of expenses) {
        const payerId = expense.paid_by;
        if (!(payerId in net)) net[payerId] = 0;

        for (const split of expense.expense_splits ?? []) {
            const uid = split.user_id;
            if (!(uid in net)) net[uid] = 0;

            if (uid === payerId) {
                // Payer paid for themselves – no net change from this split
                continue;
            }
            // payer is owed money → positive balance
            net[payerId] += Number(split.amount);
            // debtor owes money → negative balance
            net[uid]     -= Number(split.amount);
        }
    }

    // Process settlements (payer→payee reduces payer's debt and payee's credit)
    for (const s of settlements) {
        const amt = Number(s.amount);
        if (!(s.payer_id in net)) net[s.payer_id] = 0;
        if (!(s.payee_id in net)) net[s.payee_id] = 0;

        net[s.payer_id] += amt;  // payer now owes less (or is owed more)
        net[s.payee_id] -= amt;  // payee received money
    }

    // Build per-user owed/owes summaries
    const owedToUser = {};
    const owedByUser = {};
    for (const [uid, balance] of Object.entries(net)) {
        owedToUser[uid] = balance > 0 ? balance : 0;
        owedByUser[uid] = balance < 0 ? Math.abs(balance) : 0;
    }

    return { netByUser: net, owedToUser, owedByUser };
}

/**
 * Greedy debt-simplification algorithm.
 * Given a map of userId → netBalance (positive = is owed, negative = owes),
 * produce the minimum number of transactions to settle all debts.
 *
 * @param {Object} netByUser  - { userId: number }
 * @returns {Array<{ from: string, to: string, amount: number }>}
 */
export function simplifyDebts(netByUser) {
    const creditors = []; // owed money  (balance > 0)
    const debtors   = []; // owe money   (balance < 0)

    for (const [uid, balance] of Object.entries(netByUser)) {
        const rounded = Math.round(balance * 100) / 100;
        if (rounded > 0.005)  creditors.push({ uid, amount:  rounded });
        if (rounded < -0.005) debtors.push({   uid, amount: -rounded });
    }

    // Sort descending by amount for greedy matching
    creditors.sort((a, b) => b.amount - a.amount);
    debtors.sort(  (a, b) => b.amount - a.amount);

    const transactions = [];
    let ci = 0;
    let di = 0;

    while (ci < creditors.length && di < debtors.length) {
        const c = creditors[ci];
        const d = debtors[di];

        const transferAmt = Math.min(c.amount, d.amount);
        const rounded     = Math.round(transferAmt * 100) / 100;

        if (rounded > 0) {
            transactions.push({ from: d.uid, to: c.uid, amount: rounded });
        }

        c.amount -= transferAmt;
        d.amount -= transferAmt;

        if (c.amount < 0.005) ci++;
        if (d.amount < 0.005) di++;
    }

    return transactions;
}

/**
 * Validate that split amounts sum to the total expense amount.
 * Accepts a small floating-point tolerance.
 *
 * @param {number}  total
 * @param {Array}   splits  - [{ amount }]
 * @returns {boolean}
 */
export function validateSplitTotal(total, splits) {
    const sum = splits.reduce((acc, s) => acc + Number(s.amount), 0);
    return Math.abs(sum - total) < 0.02;
}

/**
 * Validate that percentage splits sum to 100.
 *
 * @param {Array}  splits  - [{ percentage }]
 * @returns {boolean}
 */
export function validatePercentages(splits) {
    const sum = splits.reduce((acc, s) => acc + Number(s.percentage), 0);
    return Math.abs(sum - 100) < 0.01;
}

/**
 * Calculate the exact monetary breakdown per user.
 * 
 * @param {number} totalAmount - The total amount of the expense
 * @param {string} splitType - 'equal', 'exact', 'percentage', 'shares', 'adjustment'
 * @param {Array} participants - Array of participant user IDs (fallback for equal if no splits provided)
 * @param {Array} splitsInput - Array of split objects from the request: [{ user_id, amount, percentage, shares }]
 * @returns {Array} - Array of computed splits: [{ user_id, amount, percentage?, shares? }]
 * @throws {Error} - Throws error if validation fails
 */
export function calculateExpenseSplits(totalAmount, splitType, participants, splitsInput) {
    const total = Number(totalAmount);
    let computedSplits = [];

    if (splitType === 'equal') {
        const uids = splitsInput?.length ? splitsInput.map(s => s.user_id) : participants;
        if (!uids || uids.length === 0) throw new Error('No participants provided for equal split');
        
        const share = Math.round((total / uids.length) * 100) / 100;
        computedSplits = uids.map((uid, i) => {
            const isLast = i === uids.length - 1;
            const others = uids.slice(0, -1).reduce((a) => a + share, 0);
            return {
                user_id: uid,
                amount: isLast ? Math.round((total - others) * 100) / 100 : share,
            };
        });
    } else if (splitType === 'exact') {
        if (!splitsInput?.length) throw new Error('Exact splits must be provided');
        if (!validateSplitTotal(total, splitsInput)) {
            throw new Error('Split amounts do not sum to the total expense amount');
        }
        computedSplits = splitsInput.map(s => ({ user_id: s.user_id, amount: Number(s.amount) }));
    } else if (splitType === 'percentage') {
        if (!splitsInput?.length) throw new Error('Percentage splits must be provided');
        if (!validatePercentages(splitsInput)) {
            throw new Error('Percentages do not sum to 100%');
        }
        computedSplits = splitsInput.map(s => ({
            user_id: s.user_id,
            amount: Math.round(total * Number(s.percentage) / 100 * 100) / 100,
            percentage: Number(s.percentage),
        }));
        
        // Fix rounding errors for percentage by adjusting the last person's amount
        const computedTotal = computedSplits.reduce((acc, s) => acc + s.amount, 0);
        if (Math.abs(computedTotal - total) > 0.005) {
            computedSplits[computedSplits.length - 1].amount = Math.round((computedSplits[computedSplits.length - 1].amount + (total - computedTotal)) * 100) / 100;
        }
    } else if (splitType === 'shares') {
        if (!splitsInput?.length) throw new Error('Shares splits must be provided');
        const totalShares = splitsInput.reduce((acc, s) => acc + Number(s.shares || 0), 0);
        if (totalShares <= 0) throw new Error('Total shares must be greater than 0');
        
        const amountPerShare = total / totalShares;
        // First pass: compute all amounts proportionally
        computedSplits = splitsInput.map(s => ({
            user_id: s.user_id,
            amount: Math.round(Number(s.shares) * amountPerShare * 100) / 100,
            shares: Number(s.shares),
        }));
        // Second pass: fix rounding error on the last person
        const othersSum = computedSplits.slice(0, -1).reduce((a, x) => a + x.amount, 0);
        computedSplits[computedSplits.length - 1].amount = Math.round((total - othersSum) * 100) / 100;
    } else if (splitType === 'adjustment') {
        if (!splitsInput?.length) throw new Error('Adjustment splits must be provided');
        const totalAdjustments = splitsInput.reduce((acc, s) => acc + Number(s.amount || 0), 0);
        const baseAmount = total - totalAdjustments;
        
        const share = Math.round((baseAmount / splitsInput.length) * 100) / 100;
        computedSplits = splitsInput.map((s, i) => {
            const isLast = i === splitsInput.length - 1;
            const basePortion = isLast 
                ? Math.round((baseAmount - (share * (splitsInput.length - 1))) * 100) / 100 
                : share;
            return {
                user_id: s.user_id,
                amount: basePortion + Number(s.amount || 0),
            };
        });
    } else {
        throw new Error('Invalid split_type – use equal, exact, percentage, shares, or adjustment');
    }

    return computedSplits;
}
