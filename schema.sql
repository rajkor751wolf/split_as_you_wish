-- ============================================================
-- Splitwise Clone - Supabase PostgreSQL Schema
-- IDEMPOTENT: safe to run multiple times without errors
-- ============================================================

-- ============================================================
-- EXTENSIONS
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- TABLE: profiles
-- Mirrors auth.users; auto-created via trigger on signup
-- ============================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email       TEXT NOT NULL UNIQUE,
    full_name   TEXT,
    avatar_url  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.profiles IS 'Public user profiles, synced from auth.users';

-- ============================================================
-- TABLE: groups
-- ============================================================
CREATE TABLE IF NOT EXISTS public.groups (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name        TEXT NOT NULL,
    description TEXT,
    category    TEXT NOT NULL DEFAULT 'other',  -- home, trip, couple, other
    image_url   TEXT,
    created_by  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.groups IS 'Expense-sharing groups';

-- ============================================================
-- TABLE: group_members
-- ============================================================
CREATE TABLE IF NOT EXISTS public.group_members (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id    UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role        TEXT NOT NULL DEFAULT 'member',  -- admin, member
    joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (group_id, user_id)
);

COMMENT ON TABLE public.group_members IS 'Members belonging to a group';

-- ============================================================
-- TABLE: expenses
-- ============================================================
CREATE TABLE IF NOT EXISTS public.expenses (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id        UUID REFERENCES public.groups(id) ON DELETE CASCADE,
    description     TEXT NOT NULL,
    total_amount    NUMERIC(12, 2) NOT NULL CHECK (total_amount > 0),
    currency        TEXT NOT NULL DEFAULT 'USD',
    category        TEXT NOT NULL DEFAULT 'general',  -- food, transport, accommodation, utilities, entertainment, general
    split_type      TEXT NOT NULL DEFAULT 'equal',    -- equal, exact, percentage, shares, adjustment
    paid_by         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    expense_date    DATE NOT NULL DEFAULT CURRENT_DATE,
    notes           TEXT,
    receipt_url     TEXT,
    created_by      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.expenses IS 'Expenses recorded within a group';

-- ============================================================
-- TABLE: expense_splits
-- ============================================================
CREATE TABLE IF NOT EXISTS public.expense_splits (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    expense_id  UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount      NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    percentage  NUMERIC(5, 2),
    is_settled  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (expense_id, user_id)
);

COMMENT ON TABLE public.expense_splits IS 'Individual split shares per user for an expense';

-- ============================================================
-- TABLE: settlements
-- ============================================================
CREATE TABLE IF NOT EXISTS public.settlements (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id    UUID REFERENCES public.groups(id) ON DELETE CASCADE,
    payer_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    payee_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    amount      NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency    TEXT NOT NULL DEFAULT 'USD',
    notes       TEXT,
    settled_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.settlements IS 'Recorded payments between users within a group';

-- ============================================================
-- TABLE: activities
-- ============================================================
CREATE TABLE IF NOT EXISTS public.activities (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    group_id      UUID REFERENCES public.groups(id) ON DELETE CASCADE,
    expense_id    UUID REFERENCES public.expenses(id) ON DELETE CASCADE,
    settlement_id UUID REFERENCES public.settlements(id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    action        TEXT NOT NULL,
    details       TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.activities IS 'Activity ledger for expenses and settlements';

-- ============================================================
-- INDEXES (IF NOT EXISTS)
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_group_members_group_id  ON public.group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_group_members_user_id   ON public.group_members(user_id);
CREATE INDEX IF NOT EXISTS idx_expenses_group_id       ON public.expenses(group_id);
CREATE INDEX IF NOT EXISTS idx_expenses_paid_by        ON public.expenses(paid_by);
CREATE INDEX IF NOT EXISTS idx_expense_splits_expense  ON public.expense_splits(expense_id);
CREATE INDEX IF NOT EXISTS idx_expense_splits_user     ON public.expense_splits(user_id);
CREATE INDEX IF NOT EXISTS idx_settlements_group_id    ON public.settlements(group_id);
CREATE INDEX IF NOT EXISTS idx_settlements_payer       ON public.settlements(payer_id);
CREATE INDEX IF NOT EXISTS idx_settlements_payee       ON public.settlements(payee_id);

-- ============================================================
-- FUNCTIONS (CREATE OR REPLACE = always safe)
-- ============================================================

-- Trigger function: auto-create profile on new auth user
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, avatar_url)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO NOTHING;  -- safe if profile already exists
    RETURN NEW;
END;
$$;

-- Trigger function: auto-update updated_at timestamps
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- Helper: is the current user a member of a group?
CREATE OR REPLACE FUNCTION public.is_group_member(p_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.group_members
        WHERE group_id = p_group_id AND user_id = auth.uid()
    );
$$;

-- Helper: is the current user an admin of a group?
CREATE OR REPLACE FUNCTION public.is_group_admin(p_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.group_members
        WHERE group_id = p_group_id AND user_id = auth.uid() AND role = 'admin'
    );
$$;

-- Helper: is the current user a participant in an expense?
CREATE OR REPLACE FUNCTION public.is_expense_participant(p_expense_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.expense_splits
        WHERE expense_id = p_expense_id AND user_id = auth.uid()
    );
$$;

-- ============================================================
-- TRIGGERS
-- Drop before recreating so the script is re-runnable
-- ============================================================
DROP TRIGGER IF EXISTS on_auth_user_created      ON auth.users;
DROP TRIGGER IF EXISTS set_profiles_updated_at   ON public.profiles;
DROP TRIGGER IF EXISTS set_groups_updated_at     ON public.groups;
DROP TRIGGER IF EXISTS set_expenses_updated_at   ON public.expenses;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TRIGGER set_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER set_groups_updated_at
    BEFORE UPDATE ON public.groups
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER set_expenses_updated_at
    BEFORE UPDATE ON public.expenses
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
ALTER TABLE public.profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities     ENABLE ROW LEVEL SECURITY;

-- ── Drop all policies before recreating (idempotent) ─────────
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update" ON public.profiles;

DROP POLICY IF EXISTS "groups_select" ON public.groups;
DROP POLICY IF EXISTS "groups_insert" ON public.groups;
DROP POLICY IF EXISTS "groups_update" ON public.groups;
DROP POLICY IF EXISTS "groups_delete" ON public.groups;

DROP POLICY IF EXISTS "group_members_select" ON public.group_members;
DROP POLICY IF EXISTS "group_members_insert" ON public.group_members;
DROP POLICY IF EXISTS "group_members_delete" ON public.group_members;

DROP POLICY IF EXISTS "expenses_select" ON public.expenses;
DROP POLICY IF EXISTS "expenses_insert" ON public.expenses;
DROP POLICY IF EXISTS "expenses_update" ON public.expenses;
DROP POLICY IF EXISTS "expenses_delete" ON public.expenses;

DROP POLICY IF EXISTS "expense_splits_select" ON public.expense_splits;
DROP POLICY IF EXISTS "expense_splits_insert" ON public.expense_splits;
DROP POLICY IF EXISTS "expense_splits_update" ON public.expense_splits;
DROP POLICY IF EXISTS "expense_splits_delete" ON public.expense_splits;

DROP POLICY IF EXISTS "settlements_select" ON public.settlements;
DROP POLICY IF EXISTS "settlements_insert" ON public.settlements;
DROP POLICY IF EXISTS "settlements_delete" ON public.settlements;

DROP POLICY IF EXISTS "activities_select" ON public.activities;
DROP POLICY IF EXISTS "activities_insert" ON public.activities;

-- ── PROFILES ─────────────────────────────────────────────────
-- Users can see any profile, but only update their own
CREATE POLICY "profiles_select" ON public.profiles
    FOR SELECT USING (TRUE);

CREATE POLICY "profiles_insert" ON public.profiles
    FOR INSERT WITH CHECK (id = auth.uid());

CREATE POLICY "profiles_update" ON public.profiles
    FOR UPDATE USING (id = auth.uid());

-- ── GROUPS ───────────────────────────────────────────────────
CREATE POLICY "groups_select" ON public.groups
    FOR SELECT USING (public.is_group_member(id));

CREATE POLICY "groups_insert" ON public.groups
    FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "groups_update" ON public.groups
    FOR UPDATE USING (public.is_group_admin(id) OR created_by = auth.uid());

CREATE POLICY "groups_delete" ON public.groups
    FOR DELETE USING (created_by = auth.uid());

-- ── GROUP MEMBERS ─────────────────────────────────────────────
CREATE POLICY "group_members_select" ON public.group_members
    FOR SELECT USING (public.is_group_member(group_id));

CREATE POLICY "group_members_insert" ON public.group_members
    FOR INSERT WITH CHECK (public.is_group_admin(group_id) OR user_id = auth.uid());

CREATE POLICY "group_members_delete" ON public.group_members
    FOR DELETE USING (public.is_group_admin(group_id) OR user_id = auth.uid());

-- ── EXPENSES ─────────────────────────────────────────────────
CREATE POLICY "expenses_select" ON public.expenses
    FOR SELECT USING (
        (group_id IS NOT NULL AND public.is_group_member(group_id))
        OR (group_id IS NULL AND public.is_expense_participant(id))
        OR created_by = auth.uid()
    );

CREATE POLICY "expenses_insert" ON public.expenses
    FOR INSERT WITH CHECK (
        (group_id IS NOT NULL AND public.is_group_member(group_id))
        OR (group_id IS NULL AND created_by = auth.uid())
    );

CREATE POLICY "expenses_update" ON public.expenses
    FOR UPDATE USING (created_by = auth.uid() OR (group_id IS NOT NULL AND public.is_group_admin(group_id)));

CREATE POLICY "expenses_delete" ON public.expenses
    FOR DELETE USING (created_by = auth.uid() OR (group_id IS NOT NULL AND public.is_group_admin(group_id)));

-- ── EXPENSE SPLITS ────────────────────────────────────────────
CREATE POLICY "expense_splits_select" ON public.expense_splits
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.expenses e
            WHERE e.id = expense_id AND (
                (e.group_id IS NOT NULL AND public.is_group_member(e.group_id))
                OR (e.group_id IS NULL AND (e.created_by = auth.uid() OR public.is_expense_participant(e.id)))
            )
        )
    );

CREATE POLICY "expense_splits_insert" ON public.expense_splits
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.expenses e
            WHERE e.id = expense_id AND (
                (e.group_id IS NOT NULL AND public.is_group_member(e.group_id))
                OR (e.group_id IS NULL AND e.created_by = auth.uid())
            )
        )
    );

CREATE POLICY "expense_splits_update" ON public.expense_splits
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM public.expenses e
            WHERE e.id = expense_id AND (e.created_by = auth.uid() OR (e.group_id IS NOT NULL AND public.is_group_admin(e.group_id)))
        )
    );

CREATE POLICY "expense_splits_delete" ON public.expense_splits
    FOR DELETE USING (
        EXISTS (
            SELECT 1 FROM public.expenses e
            WHERE e.id = expense_id AND (e.created_by = auth.uid() OR (e.group_id IS NOT NULL AND public.is_group_admin(e.group_id)))
        )
    );

-- ── SETTLEMENTS ───────────────────────────────────────────────
CREATE POLICY "settlements_select" ON public.settlements
    FOR SELECT USING (
        (group_id IS NOT NULL AND public.is_group_member(group_id))
        OR (group_id IS NULL AND (payer_id = auth.uid() OR payee_id = auth.uid()))
    );

CREATE POLICY "settlements_insert" ON public.settlements
    FOR INSERT WITH CHECK (
        (group_id IS NOT NULL AND public.is_group_member(group_id))
        OR (group_id IS NULL AND payer_id = auth.uid())
    );

CREATE POLICY "settlements_delete" ON public.settlements
    FOR DELETE USING (created_by = auth.uid() OR (group_id IS NOT NULL AND public.is_group_admin(group_id)));

-- ── ACTIVITIES ────────────────────────────────────────────────
CREATE POLICY "activities_select" ON public.activities
    FOR SELECT USING (
        (group_id IS NOT NULL AND public.is_group_member(group_id))
        OR (group_id IS NULL AND (
            (expense_id IS NOT NULL AND public.is_expense_participant(expense_id))
            OR (settlement_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.settlements s WHERE s.id = settlement_id AND (s.payer_id = auth.uid() OR s.payee_id = auth.uid())))
        ))
    );

CREATE POLICY "activities_insert" ON public.activities
    FOR INSERT WITH CHECK (user_id = auth.uid());

-- ============================================================
-- TABLE: personal_accounts
-- Personal bank/wallet accounts for individual finance tracking
-- ============================================================
CREATE TABLE IF NOT EXISTS public.personal_accounts (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    type            TEXT NOT NULL DEFAULT 'Savings',
    initial_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
    theme_id        TEXT NOT NULL DEFAULT 'default',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.personal_accounts IS 'Personal bank/wallet accounts for finance tracking';

-- ============================================================
-- TABLE: personal_transactions
-- Income/expense records linked to personal accounts
-- ============================================================
CREATE TABLE IF NOT EXISTS public.personal_transactions (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    type        TEXT NOT NULL CHECK (type IN ('credit', 'debit')),
    amount      NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    source_dest TEXT NOT NULL,
    category    TEXT NOT NULL DEFAULT 'Other',
    account_id  UUID NOT NULL REFERENCES public.personal_accounts(id) ON DELETE CASCADE,
    date        DATE NOT NULL DEFAULT CURRENT_DATE,
    semester    TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.personal_transactions IS 'Personal income/expense transactions';

-- ============================================================
-- TABLE: personal_budgets
-- Category-wise monthly spending limits
-- ============================================================
CREATE TABLE IF NOT EXISTS public.personal_budgets (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    category      TEXT NOT NULL,
    monthly_limit NUMERIC(12, 2) NOT NULL CHECK (monthly_limit > 0),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, category)
);

COMMENT ON TABLE public.personal_budgets IS 'Monthly budget limits per category';

-- ============================================================
-- TABLE: personal_lend_borrows
-- Track money lent to or borrowed from others
-- ============================================================
CREATE TABLE IF NOT EXISTS public.personal_lend_borrows (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    type        TEXT NOT NULL CHECK (type IN ('lend', 'borrow')),
    person      TEXT NOT NULL,
    amount      NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    date        DATE NOT NULL DEFAULT CURRENT_DATE,
    status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'settled')),
    account_id  UUID NOT NULL REFERENCES public.personal_accounts(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.personal_lend_borrows IS 'Personal lending and borrowing records';

-- ============================================================
-- INDEXES for personal finance tables
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_personal_accounts_user     ON public.personal_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_personal_transactions_user ON public.personal_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_personal_transactions_acc  ON public.personal_transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_personal_transactions_date ON public.personal_transactions(date DESC);
CREATE INDEX IF NOT EXISTS idx_personal_budgets_user      ON public.personal_budgets(user_id);
CREATE INDEX IF NOT EXISTS idx_personal_lend_borrows_user ON public.personal_lend_borrows(user_id);

-- ============================================================
-- RLS for personal finance tables
-- ============================================================
ALTER TABLE public.personal_accounts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_transactions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_budgets       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_lend_borrows  ENABLE ROW LEVEL SECURITY;

-- Drop before recreating (idempotent)
DROP POLICY IF EXISTS "pa_select" ON public.personal_accounts;
DROP POLICY IF EXISTS "pa_insert" ON public.personal_accounts;
DROP POLICY IF EXISTS "pa_delete" ON public.personal_accounts;

DROP POLICY IF EXISTS "pt_select" ON public.personal_transactions;
DROP POLICY IF EXISTS "pt_insert" ON public.personal_transactions;
DROP POLICY IF EXISTS "pt_delete" ON public.personal_transactions;

DROP POLICY IF EXISTS "pb_select" ON public.personal_budgets;
DROP POLICY IF EXISTS "pb_insert" ON public.personal_budgets;
DROP POLICY IF EXISTS "pb_update" ON public.personal_budgets;
DROP POLICY IF EXISTS "pb_delete" ON public.personal_budgets;

DROP POLICY IF EXISTS "plb_select" ON public.personal_lend_borrows;
DROP POLICY IF EXISTS "plb_insert" ON public.personal_lend_borrows;
DROP POLICY IF EXISTS "plb_update" ON public.personal_lend_borrows;
DROP POLICY IF EXISTS "plb_delete" ON public.personal_lend_borrows;

-- Personal Accounts: users can only access their own
CREATE POLICY "pa_select" ON public.personal_accounts FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "pa_insert" ON public.personal_accounts FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "pa_delete" ON public.personal_accounts FOR DELETE USING (user_id = auth.uid());

-- Personal Transactions: users can only access their own
CREATE POLICY "pt_select" ON public.personal_transactions FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "pt_insert" ON public.personal_transactions FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "pt_delete" ON public.personal_transactions FOR DELETE USING (user_id = auth.uid());

-- Personal Budgets: users can only access their own
CREATE POLICY "pb_select" ON public.personal_budgets FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "pb_insert" ON public.personal_budgets FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "pb_update" ON public.personal_budgets FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "pb_delete" ON public.personal_budgets FOR DELETE USING (user_id = auth.uid());

-- Personal Lend/Borrows: users can only access their own
CREATE POLICY "plb_select" ON public.personal_lend_borrows FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "plb_insert" ON public.personal_lend_borrows FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "plb_update" ON public.personal_lend_borrows FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "plb_delete" ON public.personal_lend_borrows FOR DELETE USING (user_id = auth.uid());

-- ============================================================
-- REALTIME PUBLICATION
-- ============================================================
DO $$
BEGIN
    -- Add tables to the existing supabase_realtime publication if not already present
    BEGIN
        ALTER PUBLICATION supabase_realtime ADD TABLE
            public.expenses,
            public.expense_splits,
            public.settlements,
            public.activities,
            public.group_members,
            public.personal_accounts,
            public.personal_transactions,
            public.personal_budgets,
            public.personal_lend_borrows;
    EXCEPTION WHEN others THEN
        -- Publication may not exist or tables already added — safe to ignore
        NULL;
    END;
END $$;

-- ============================================================
-- FIX PERMISSIONS FOR NEW SUPABASE PROJECTS
-- ============================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
