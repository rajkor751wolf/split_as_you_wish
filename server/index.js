import 'dotenv/config';
import express from 'express';
import cors from 'cors';

import groupRoutes      from './routes/groups.js';
import expenseRoutes    from './routes/expenses.js';
import settlementRoutes from './routes/settlements.js';
import personalRoutes   from './routes/personal.js';

const app  = express();
const PORT = process.env.PORT || 4000;

// ── Middleware ────────────────────────────────────────────────
app.use(cors({
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
}));
app.use(express.json());

// ── Health check ──────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Routes ────────────────────────────────────────────────────
app.use('/api/groups',      groupRoutes);
app.use('/api/expenses',    expenseRoutes);
app.use('/api/settlements', settlementRoutes);
app.use('/api/personal',    personalRoutes);

// ── Global error handler ──────────────────────────────────────
app.use((err, _req, res, _next) => {
    console.error('[Error]', err);
    const status  = err.status  || 500;
    const message = err.message || 'Internal Server Error';
    res.status(status).json({ error: message });
});

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, () => {
    console.log(`✅  Splitwise API running on http://localhost:${PORT}`);
});
