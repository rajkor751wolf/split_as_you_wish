import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import Avatar from '../components/ui/Avatar';
import Modal from '../components/ui/Modal';
import { PageLoader, EmptyState, ErrorAlert } from '../components/ui/Feedback';
import {
    Plus, Users, TrendingUp, TrendingDown,
    Wallet, ArrowRight, LayoutGrid
} from 'lucide-react';

const CATEGORY_ICONS = {
    home:   '🏠',
    trip:   '✈️',
    couple: '💑',
    other:  '👥',
};

const GROUP_CATEGORIES = ['other', 'home', 'trip', 'couple'];

function StatCard({ label, amount, trend, color }) {
    const isPositive = trend === 'positive';
    const colorMap = {
        green:  'from-emerald-900/40 to-emerald-800/20 border-emerald-700/30 text-emerald-400',
        red:    'from-red-900/40    to-red-800/20    border-red-700/30    text-red-400',
        purple: 'from-brand-900/40  to-brand-800/20  border-brand-700/30  text-brand-400',
        gray:   'from-surface-muted to-surface-card  border-surface-border text-white/60',
    };
    return (
        <div className={`glass-card p-5 bg-gradient-to-br ${colorMap[color]}`}>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/40 mb-2">{label}</p>
            <p className={`text-2xl font-bold ${colorMap[color].split(' ').at(-1)}`}>
                ₹{Math.abs(amount).toFixed(2)}
            </p>
            {trend && (
                <div className="flex items-center gap-1 mt-1">
                    {isPositive
                        ? <TrendingUp  className="w-3.5 h-3.5 text-emerald-400" />
                        : <TrendingDown className="w-3.5 h-3.5 text-red-400" />}
                    <span className="text-xs text-white/40">
                        {isPositive ? 'You are owed' : 'You owe'}
                    </span>
                </div>
            )}
        </div>
    );
}

function GroupCard({ group }) {
    const emoji = CATEGORY_ICONS[group.category] || '👥';
    return (
        <Link
            to={`/groups/${group.id}`}
            className="glass-card p-5 hover:border-brand-600/50 hover:shadow-glow
                       transition-all duration-200 group block hover-lift"
        >
            <div className="flex items-start justify-between mb-4">
                <div className="w-12 h-12 rounded-xl bg-surface-muted border border-surface-border
                                flex items-center justify-center text-2xl">
                    {emoji}
                </div>
                <ArrowRight className="w-4 h-4 text-white/20 group-hover:text-brand-400
                                       group-hover:translate-x-1 transition-all duration-200" />
            </div>
            <h3 className="font-semibold text-white text-base mb-1 truncate">{group.name}</h3>
            {group.description && (
                <p className="text-white/40 text-xs mb-3 line-clamp-2">{group.description}</p>
            )}
            <div className="flex items-center gap-2">
                <span className="badge-gray capitalize">{group.category}</span>
                <span className="badge-purple">{group.role}</span>
            </div>
        </Link>
    );
}

export default function Dashboard() {
    const { profile } = useAuth();
    const navigate    = useNavigate();

    const [groups,       setGroups]       = useState([]);
    const [loading,      setLoading]      = useState(true);
    const [error,        setError]        = useState('');
    const [showModal,    setShowModal]    = useState(false);
    const [newGroup,     setNewGroup]     = useState({ name: '', description: '', category: 'other', emails: '' });
    const [creating,     setCreating]     = useState(false);
    const [createError,  setCreateError]  = useState('');

    async function loadGroups() {
        try {
            setLoading(true);
            const { data } = await api.get('/api/groups');
            setGroups(data);
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to load groups');
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { loadGroups(); }, []);

    async function handleCreateGroup(e) {
        e.preventDefault();
        setCreateError('');
        if (!newGroup.name.trim()) {
            setCreateError('Group name is required');
            return;
        }
        try {
            setCreating(true);
            const { data } = await api.post('/api/groups', {
                name: newGroup.name,
                description: newGroup.description,
                category: newGroup.category
            });
            
            // Invite members if emails provided
            const emails = newGroup.emails.split(',').map(e => e.trim()).filter(Boolean);
            for (const email of emails) {
                try {
                    await api.post(`/api/groups/${data.id}/members`, { email });
                } catch (e) {
                    console.error('Failed to invite', email, e);
                }
            }

            setGroups(prev => [data, ...prev]);
            setShowModal(false);
            setNewGroup({ name: '', description: '', category: 'other', emails: '' });
            navigate(`/groups/${data.id}`);
        } catch (err) {
            setCreateError(err.response?.data?.error || 'Failed to create group');
        } finally {
            setCreating(false);
        }
    }

    const firstName = profile?.full_name?.split(' ')[0] || 'there';

    if (loading) return <PageLoader message="Loading your dashboard…" />;

    return (
        <div className="animate-fade-in">
            {/* Header */}
            <div className="flex items-start justify-between mb-8 flex-wrap gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-white mb-1">
                        Hey, {firstName} 👋
                    </h1>
                    <p className="text-white/50">Here's a summary of your shared expenses.</p>
                </div>
                <button
                    id="create-group-btn"
                    onClick={() => setShowModal(true)}
                    className="btn-primary"
                >
                    <Plus className="w-4 h-4" />
                    New Group
                </button>
            </div>

            <ErrorAlert message={error} onRetry={loadGroups} />

            {/* Stats row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
                <StatCard label="Total Groups"   amount={groups.length}  color="purple" />
                <StatCard label="Groups (Admin)" amount={groups.filter(g => g.role === 'admin').length} color="gray" />
                <StatCard label="As Member"      amount={groups.filter(g => g.role === 'member').length} color="gray" />
                <div className="glass-card p-5 flex flex-col justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wider text-white/40 mb-2">
                        Profile
                    </p>
                    <div className="flex items-center gap-3">
                        <Avatar profile={profile} size="sm" />
                        <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">{profile?.full_name}</p>
                            <p className="text-xs text-white/40 truncate">{profile?.email}</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Groups grid */}
            <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Users className="w-5 h-5 text-brand-400" />
                    Your Groups
                </h2>
                <span className="text-white/40 text-sm">{groups.length} groups</span>
            </div>

            {groups.length === 0 ? (
                <EmptyState
                    icon={LayoutGrid}
                    title="No groups yet"
                    description="Create your first group to start splitting expenses with friends."
                    action={
                        <button onClick={() => setShowModal(true)} className="btn-primary">
                            <Plus className="w-4 h-4" /> Create Group
                        </button>
                    }
                />
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {groups.map(g => <GroupCard key={g.id} group={g} />)}
                </div>
            )}

            {/* Create group modal */}
            <Modal
                isOpen={showModal}
                onClose={() => { setShowModal(false); setCreateError(''); }}
                title="Create New Group"
                size="sm"
            >
                <form onSubmit={handleCreateGroup} className="space-y-4">
                    <ErrorAlert message={createError} />

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                            Group Name *
                        </label>
                        <input
                            id="group-name-input"
                            type="text"
                            className="input-field"
                            placeholder="e.g. Barcelona Trip 🌊"
                            value={newGroup.name}
                            onChange={e => setNewGroup(p => ({ ...p, name: e.target.value }))}
                            required
                            autoFocus
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                            Description
                        </label>
                        <textarea
                            id="group-desc-input"
                            className="input-field resize-none"
                            rows={2}
                            placeholder="What's this group for?"
                            value={newGroup.description}
                            onChange={e => setNewGroup(p => ({ ...p, description: e.target.value }))}
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                            Category
                        </label>
                        <select
                            id="group-category-select"
                            className="select-field"
                            value={newGroup.category}
                            onChange={e => setNewGroup(p => ({ ...p, category: e.target.value }))}
                        >
                            {GROUP_CATEGORIES.map(c => (
                                <option key={c} value={c}>
                                    {CATEGORY_ICONS[c]} {c.charAt(0).toUpperCase() + c.slice(1)}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-white/50 mb-1.5">
                            Invite Members (Emails)
                        </label>
                        <input
                            id="group-emails-input"
                            type="text"
                            className="input-field"
                            placeholder="friend1@example.com, friend2@example.com"
                            value={newGroup.emails}
                            onChange={e => setNewGroup(p => ({ ...p, emails: e.target.value }))}
                        />
                        <p className="text-xs text-white/30 mt-1.5">
                            Comma-separated emails of users who already have an account.
                        </p>
                    </div>

                    <div className="flex gap-3 pt-2">
                        <button
                            type="button"
                            onClick={() => setShowModal(false)}
                            className="btn-secondary flex-1 justify-center"
                        >
                            Cancel
                        </button>
                        <button
                            id="create-group-submit"
                            type="submit"
                            disabled={creating}
                            className="btn-primary flex-1 justify-center"
                        >
                            {creating ? 'Creating…' : 'Create Group'}
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
