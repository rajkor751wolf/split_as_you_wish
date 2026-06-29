/**
 * Split calculation utilities for the Splitwise Clone backend.
 *
 * Exports:
 *   calculateBalances(expenses, settlements, members)
 *     → { balances, netByUser }
 *
 *   simplifyDebts(netByUser)
 *     → Array<{ from, to, amount }>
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
