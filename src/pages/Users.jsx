import { useState } from 'react';
import {
  UserPlus, ShieldCheck, Users as UsersIcon, UserCheck, Sparkles, Search,
  Zap, KeyRound, Check, X, Download, Pencil, Trash2,
} from 'lucide-react';
import PageHeader from '../components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Avatar from '../components/ui/Avatar.jsx';
import Block from '../components/ui/Block.jsx';
import Stat from '../components/ui/Stat.jsx';
import KpiRow from '../components/ui/KpiRow.jsx';
import MenuButton from '../components/ui/MenuButton.jsx';
import SectionTabs from '../components/ui/SectionTabs.jsx';
import FormModal from '../components/ui/FormModal.jsx';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import UserProfile from '../components/users/UserProfile.jsx';
import RoleBuilder from '../components/users/RoleBuilder.jsx';
import { useApp } from '../store/AppStore.jsx';
import { downloadCsv } from '../lib/csv.js';
import { api } from '../lib/api.js';
import { inr, shortInr } from '../data/mockData.js';
import {
  liveStates, permissionLevels, dataScopes, approvalRights, permissionModules,
  moduleAccess, roleOf, accounts, visibilityRules, hierarchy, approvalFlows,
  roleDashboards, auditLog, userFilters, userQuickActions,
} from '../data/usersData.js';
import Table from '../components/ui/Table.jsx';
import Paged from '../components/ui/Pagination.jsx';

/**
 * Four tabs, not twelve.
 *
 * The module answers four questions and nothing else: who works here, what
 * may they reach, who signs their work off, and how do they get in. Twelve
 * tabs made somebody read a menu to find out which one they wanted, and two
 * of them ("Overview", "Access control") did not name a question at all.
 *
 * Nothing was removed in the regrouping. Every block that existed still
 * renders, under whichever of the four questions it answers.
 */
/**
  * One subject per view.
  *
  * There were four: People held who can sign in, the teams, what
  * everyone is carrying and who turned up — four long tables down one
  * page, and no way to look at any one of them on its own. These are the
  * sections the client's own sheet lists, so each view answers one
  * question and the page ends.
  */
const SECTIONS = [
  'Users',
  'Teams',
  'Roles',
  'Permissions',
  'Data and approvals',
  'Reporting line',
  'Performance',
  'Attendance',
  'Approvals',
  'Audit logs',
];

/** A line under each view's heading, so nobody has to guess what it is. */
const ABOUT = {
  Users: 'Everyone who can sign in, and what they did today',
  Teams: 'Who sits in which desk, and what that desk has brought in',
  Roles: 'The roles that exist, and the dashboard each one opens on',
  Permissions: 'What every role may do, screen by screen',
  'Data and approvals': 'Whose records a role can see, and what it may sign off',
  'Reporting line': 'Who reports to whom, and what each manager carries',
  Performance: 'Target, achievement and where everybody ranks',
  Attendance: 'Who turned up, when they signed in, and the work behind it',
  Approvals: 'Everything waiting on a sign-off',
  'Audit logs': 'Who did what, and when — the panel keeps all of it',
};

/** The table every section here builds with, so they all read the same. */
/** A tick or a cross, for the permission grid. */
function Mark({ on }) {
  return on ? (
    <Check size={15} strokeWidth={3} className="text-emerald-600" />
  ) : (
    <X size={14} strokeWidth={2.5} className="text-ink-300" />
  );
}

/**
 * Users and roles, the way the client's sheet lays the module out: who can
 * sign in, what their role lets them reach, who they report to, what needs
 * approving, and every login and change the panel has kept.
 */
export default function Users() {
  const store = useApp();
  const { team, roles, approvals, enquiries, bookings, memberSignups, create, update, remove, toast } = store;

  /**
   * Switch a module on or off for a role.
   *
   * Sent as the whole list rather than a delta, because that is what the
   * role holds and two people editing at once should not be able to merge
   * into something neither of them chose.
   */
  const toggleModule = (role, moduleName) => {
    if (role.superAdmin) return;
    const had = (role.modules || []).includes(moduleName);
    const modules = had
      ? role.modules.filter((m) => m !== moduleName)
      : [...(role.modules || []), moduleName];
    update('roles', role.id, { modules }, {
      message: had ? `${role.name} can no longer open ${moduleName}` : `${role.name} can now open ${moduleName}`,
    });
  };

  const [section, setSection] = useState(SECTIONS[0]);
  const [viewing, setViewing] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  // The person whose own access is being customised: { id, name, roleName, custom }.
  const [customising, setCustomising] = useState(null);
  /** The role being edited in the builder; null when it is creating one. */
  const [editingRole, setEditingRole] = useState(null);
  const openRole = (role = null) => {
    setEditingRole(role);
    setRoleOpen(true);
  };
  const [query, setQuery] = useState('');
  const [cut, setCut] = useState({
    branch: 'All', department: 'All', role: 'All', manager: 'All',
    status: 'All', live: 'All', performance: 'All',
  });

  /** A user is the team record plus the account the sheet's form collects. */
  /**
   * A person, and everything known about their account.
   *
   * The server's own fields win; the panel's seed map fills the gaps for
   * the demo users, which is the only place it has anything to say.
   */
  const users = team.map((m) => ({
    ...m,
    account: { ...(accounts[m.id] || {}), ...(m.account || {}) },
    roleName: m.roleName || roleOf[m.id] || m.role,
  }));

  const list = (key) => [...new Set(users.map((u) => u[key]).filter((v) => v && v !== '—'))];
  const roleFor = (name) => roles.find((r) => r.name === name);

  const shown = users.filter((u) => {
    if (cut.branch !== 'All' && u.branch !== cut.branch) return false;
    if (cut.department !== 'All' && u.department !== cut.department) return false;
    if (cut.role !== 'All' && u.roleName !== cut.role) return false;
    if (cut.manager !== 'All' && u.manager !== cut.manager) return false;
    if (cut.status !== 'All' && u.status !== cut.status) return false;
    if (cut.live !== 'All' && u.live !== cut.live) return false;
    if (cut.performance === 'Above 75' && Number(u.productivity || 0) < 75) return false;
    if (cut.performance === 'Below 50' && Number(u.productivity || 0) >= 50) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [u.name, u.empId, u.email, u.roleName, u.department, u.branch].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
  });

  // -- What the module opens with -------------------------------------------
  const inactive = users.filter((u) => u.status !== 'Active').length;
  const newJoiners = users.filter((u) => {
    const d = new Date(String(u.account.joined || '').replace(/,.*$/, ''));
    return !Number.isNaN(d.getTime()) && (Date.now() - d.getTime()) / 86400000 <= 90;
  }).length;

  /**
   * Four figures, about accounts rather than presence.
   *
   * There were six, and two of them argued with each other: "Online now 6"
   * beside "Inactive 8" on a desk of eight people reads as a contradiction
   * until you know one counts sessions and the other counts account status.
   * Who is at their desk right now is Team Status's question and it is asked
   * properly there; this page is about who exists and what they may reach.
   */
  const waiting = approvals.filter((a) => a.status === 'Waiting' || a.status === 'Pending').length;

  const kpis = [
    { icon: UsersIcon, label: 'Users', value: users.length, hint: `${users.length - inactive} active` },
    { icon: ShieldCheck, label: 'Roles', value: roles.length, hint: 'sets of permissions' },
    {
      icon: UserCheck,
      label: 'Waiting on approval',
      value: waiting,
      tone: waiting ? 'text-amber-600' : undefined,
    },
    { icon: Sparkles, label: 'New joiners', value: newJoiners, hint: 'in 90 days' },
  ];

  // -- What each person has actually done -----------------------------------
  const workOf = (u) => {
    const first = u.name.split(' ')[0];
    const mine = enquiries.filter((e) => e.owner === first);
    const won = mine.filter((e) => e.status === 'Won');
    const theirBookings = bookings.filter((b) => b.owner === first);
    const theirMemberships = memberSignups.filter((m) => m.expert === first);
    const revenue = Number(u.revenue || 0);
    return {
      leads: mine.length,
      won: won.length,
      conversion: mine.length ? Math.round((won.length / mine.length) * 100) : 0,
      bookings: theirBookings.length,
      bookingValue: theirBookings.reduce((s, b) => s + Number(b.amount || 0), 0),
      cancellations: theirBookings.filter((b) => b.status === 'Cancelled').length,
      memberships: theirMemberships.length,
      revenue,
      target: Number(u.target || 0),
      achievement: u.target ? Math.round((revenue / u.target) * 100) : 0,
    };
  };

  const exportUsers = () => {
    downloadCsv('smira-club-users', shown, [
      { key: 'empId', header: 'Employee ID' },
      { key: 'name', header: 'Name' },
      {
        key: 'roleName',
        header: 'Role',
        render: (u) => (
          <span>
            {u.roleName}
            {u.custom?.on && <span className="ml-1.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">Custom</span>}
          </span>
        ),
      },
      { key: 'department', header: 'Department' },
      { key: 'branch', header: 'Branch' },
      { key: 'manager', header: 'Reports to' },
      { key: 'status', header: 'Status' },
      { key: 'live', header: 'Live' },
      { key: 'email', header: 'Email' },
      { key: 'phone', header: 'Mobile' },
    ]);
    toast('Users exported');
  };

  // -- What the quick actions actually do -----------------------------------
  const act = (label, u) => {
    if (!u) { toast('Open a user first', 'info'); return; }
    if (label === 'Reset password') {
      update('team', u.id, { passwordResetAt: 'just now' }, { message: `Reset link sent to ${u.email}` });
    } else if (label === 'Disable account') {
      update('team', u.id, { status: 'Inactive', live: 'Offline' }, { message: `${u.name} can no longer sign in` });
    } else if (label === 'View profile') {
      setViewing(u);
    } else if (['Change role', 'Assign manager', 'Assign team', 'Edit user'].includes(label)) {
      // These only said their own name back; they are one form now.
      setEditingUser(u);
    } else {
      toast(`${label} — ${u.name}`, 'info');
    }
  };

  /** Somebody who already has this value, so the server's refusal is caught before it is sent. */
  const taken = (key, value) =>
    users.find((u) => String(u[key] || '').trim().toLowerCase() === String(value).trim().toLowerCase());
  const lastTen = (v) => String(v || '').replace(/\D/g, '').slice(-10);
  const takenPhone = (value) => users.find((u) => lastTen(u.phone) && lastTen(u.phone) === lastTen(value));

  /** Where somebody works; the server says Field for Field work, '' for any. */
  const WORK_MODES = ['Office', 'Work from home', 'Field work', 'Any'];
  const workModeValue = (v) => (v === 'Field work' ? 'Field' : v === 'Any' || !v ? '' : v);
  const workModeLabel = (v) => (v === 'Field' ? 'Field work' : v || 'Any');

  /*
   * Role and designation are picked from a list, with "Other" for one that
   * is not there yet: a box opens to type it. A typed role is made on save
   * (CRM, view only, own records) — open it in Roles to give it more.
   */
  const OTHER = 'Other…';
  const DESIGNATIONS = [
    'Travel expert', 'Senior travel expert', 'Sales executive', 'Team lead', 'Branch manager',
    'Operations executive', 'Accounts executive', 'Customer support', 'Field officer', 'Lead generation',
  ];
  const designationOptions = [...new Set([...DESIGNATIONS, ...users.map((u) => u.account?.designation).filter(Boolean)])];
  const designationFields = [
    { name: 'designation', label: 'Designation', type: 'select', options: ['—', ...designationOptions, OTHER] },
    {
      name: 'designationOther', label: 'Type the designation', type: 'text', required: true, minLength: 2,
      showIf: (v) => v.designation === OTHER,
    },
  ];
  const roleFields = [
    { name: 'roleName', label: 'Role', type: 'select', options: [...roles.map((r) => r.name), OTHER], required: true },
    {
      name: 'roleOther', label: 'Type the new role', type: 'text', required: true, minLength: 2,
      showIf: (v) => v.roleName === OTHER,
      help: 'Made with Sales & Leads (view, own leads) — add more in Roles',
      validate: (t) => (roles.some((r) => r.name.toLowerCase() === t.toLowerCase()) ? `${t} is already in the Role list — pick it there` : ''),
    },
  ];
  /** The form's answers with "Other" swapped for what was typed, and a typed role made. */
  const resolveOther = async (values) => {
    const out = { ...values };
    if (out.designation === OTHER) out.designation = String(out.designationOther || '').trim();
    if (out.designation === '—') out.designation = '';
    if (out.roleName === OTHER) {
      const name = String(out.roleOther || '').trim();
      const res = await api.post('/roles', {
        name, modules: ['CRM'], permissions: ['view'], scope: 'own', description: 'Added from Add user',
      });
      out.roleName = name;
      out.roleId = res.data?._id;
      store.pull?.('roles');
    }
    return out;
  };
  const withOther = (save) => async (values) => {
    try {
      save(await resolveOther(values));
    } catch (err) {
      toast(err.message || 'That role could not be made', 'danger');
    }
  };

  const addFields = [
    { name: 'name', label: 'Full name', type: 'text', required: true, minLength: 2, placeholder: 'Priya Sharma' },
    {
      name: 'empId', label: 'Employee ID', type: 'text', required: true, placeholder: 'EMP-102',
      validate: (v) => (taken('empId', v) ? `${v} is already given to ${taken('empId', v).name}` : ''),
    },
    {
      name: 'phone', label: 'Mobile', type: 'tel', required: true, mobile: true, placeholder: '98765 43210',
      help: 'They sign in with this number',
      validate: (v) => (takenPhone(v) ? `This number belongs to ${takenPhone(v).name}` : ''),
    },
    {
      name: 'email', label: 'Email', type: 'email', required: true, placeholder: 'priya@smiraclub.com',
      validate: (v) => (taken('email', v) ? `This email belongs to ${taken('email', v).name}` : ''),
    },
    { name: 'joined', label: 'Date of joining', type: 'date' },
    ...designationFields,
    { name: 'branch', label: 'Branch', type: 'select', options: list('branch') },
    { name: 'manager', label: 'Reporting manager', type: 'select', options: ['—', ...users.map((u) => u.name)] },
    ...roleFields,
    {
      name: 'accessMode', label: 'What they can do', type: 'select',
      options: ['Same as the role', 'Customise for this user'],
      help: 'Customise opens the permissions after the user is created — only this person changes',
    },
    {
      name: 'workMode', label: 'Works from', type: 'select', options: WORK_MODES,
      help: 'Check-in offers only this. "Any" lets them choose each day.',
    },
    { name: 'employment', label: 'Employment status', type: 'select', options: ['Permanent', 'Probation', 'Contract', 'Intern'] },
    { name: 'username', label: 'Username or email to sign in with', type: 'text' },
    { name: 'password', label: 'Password', type: 'text', required: true, minLength: 8, help: 'At least 8 characters' },
    { name: 'twoFactor', label: 'Two-factor authentication', type: 'select', options: ['On', 'Off'] },
    { name: 'access', label: 'Login permission', type: 'select', options: ['Web and mobile', 'Web only', 'Mobile only', 'No access'] },
  ];

  /** A default only if the dropdown holds it, or the box shows one value and submits another. */
  const pick = (name, preferred) => {
    const options = addFields.find((f) => f.name === name)?.options || [];
    return { [name]: options.includes(preferred) ? preferred : options[0] ?? '' };
  };

  /**
   * Editing somebody who already has an account: their details, their role,
   * who they report to and whether they may sign in. The password is not
   * here — the server only changes it through its own reset.
   */
  const [editingUser, setEditingUser] = useState(null);
  /** The person whose deletion is waiting on a yes. */
  const [deleting, setDeleting] = useState(null);
  const lastTenOf = (v) => String(v || '').replace(/\D/g, '').slice(-10);
  const isMe = (u) => Boolean(store.auth?.phone) && lastTenOf(u.phone) === lastTenOf(store.auth.phone);
  const notMe = (found) => found && found.id !== editingUser?.id;
  const editFields = [
    { name: 'name', label: 'Full name', type: 'text', required: true, minLength: 2 },
    {
      name: 'empId', label: 'Employee ID', type: 'text',
      validate: (v) => (notMe(taken('empId', v)) ? `${v} is already given to ${taken('empId', v).name}` : ''),
    },
    {
      name: 'phone', label: 'Mobile', type: 'tel', required: true, mobile: true,
      help: 'They sign in with this number',
      validate: (v) => (notMe(takenPhone(v)) ? `This number belongs to ${takenPhone(v).name}` : ''),
    },
    {
      name: 'email', label: 'Email', type: 'email', required: true,
      validate: (v) => (notMe(taken('email', v)) ? `This email belongs to ${taken('email', v).name}` : ''),
    },
    ...roleFields,
    ...designationFields,
    { name: 'branch', label: 'Branch', type: 'text' },
    {
      name: 'manager', label: 'Reporting manager', type: 'select',
      options: ['—', ...users.filter((x) => x.id !== editingUser?.id).map((x) => x.name)],
    },
    { name: 'joined', label: 'Date of joining', type: 'date' },
    {
      name: 'workMode', label: 'Works from', type: 'select', options: WORK_MODES,
      help: 'Check-in offers only this. "Any" lets them choose each day.',
    },
    { name: 'employment', label: 'Employment status', type: 'select', options: ['Permanent', 'Probation', 'Contract', 'Intern'] },
    { name: 'status', label: 'Account', type: 'select', options: ['Active', 'Inactive'], help: 'Inactive cannot sign in' },
  ];

  const editInitial = (u) => ({
    name: u.name || '',
    empId: u.empId || '',
    phone: u.phone || '',
    email: u.email || '',
    roleName: roles.some((r) => r.name === u.roleName) ? u.roleName : roles[0]?.name || '',
    designation: u.account?.designation || '',
    department: u.department || '',
    branch: u.branch || '',
    manager: u.manager && u.manager !== '—' ? u.manager : '—',
    joined: u.account?.joined || '',
    employment: u.account?.employment || 'Probation',
    workMode: workModeLabel(u.account?.workMode),
    status: u.status === 'Inactive' ? 'Inactive' : 'Active',
  });

  const saveUser = (values) => {
    const u = editingUser;
    update('team', u.id, {
      name: values.name,
      empId: values.empId,
      phone: values.phone,
      email: values.email,
      roleName: values.roleName,
      ...(values.roleId ? { roleId: values.roleId } : {}),
      role: values.designation || values.roleName,
      department: values.department,
      branch: values.branch,
      manager: values.manager !== '—' ? values.manager : '',
      status: values.status,
      account: {
        ...u.account,
        designation: values.designation,
        employment: values.employment,
        workMode: workModeValue(values.workMode),
        joined: values.joined || u.account?.joined,
      },
    }, { message: `${values.name} saved` });
    setEditingUser(null);
  };

  const addUser = (values) => {
    const id = create('team', {
      name: values.name,
      empId: values.empId,
      role: values.designation || values.roleName,
      roleName: values.roleName,
      ...(values.roleId ? { roleId: values.roleId } : {}),
      department: values.department,
      branch: values.branch,
      manager: values.manager && values.manager !== '—' ? values.manager : undefined,
      email: values.email,
      password: values.password,
      phone: values.phone,
      status: 'Active',
      live: 'Offline',
      attendance: 'Not marked',
      activity: 'Just added',
      lastActive: 'never',
      leads: 0, followUps: 0, calls: 0, presentations: 0, visits: 0,
      bookings: 0, enquiries: 0, revenue: 0, target: 0, productivity: 0,
      alerts: [], notices: [],
      account: {
        joined: values.joined || 'today',
        designation: values.designation || values.roleName,
        employment: values.employment || 'Probation',
        workMode: workModeValue(values.workMode),
        aadhaar: values.aadhaar || '—',
        family: values.familyNames ? String(values.familyNames).split(',').map((x) => x.trim()) : [],
        username: values.username || values.email,
        twoFactor: values.twoFactor === 'On',
        webAccess: ['Web and mobile', 'Web only'].includes(values.access),
        mobileAccess: ['Web and mobile', 'Mobile only'].includes(values.access),
        devices: values.devices || 'No restriction',
        lastLogin: 'never', loginTime: '—', logoutTime: '—', ip: '—', browser: '—',
        failedLogins: 0, sessions: 0,
        leadSources: values.leadSources ? String(values.leadSources).split(',').map((x) => x.trim()) : [],
        territory: values.territory || '—',
        segment: values.segment || '—',
        products: values.products ? String(values.products).split(',').map((x) => x.trim()) : [],
        categories: values.categories ? String(values.categories).split(',').map((x) => x.trim()) : [],
      },
    });
    // The store says when it is saved, or why it was not — saying "can sign
    // in" here, before the server had answered, promised something the panel
    // then quietly took back.
    setAddOpen(false);
    if (values.accessMode === 'Customise for this user') {
      setCustomising({ id, name: values.name, roleName: values.roleName, custom: null });
    }
    return id;
  };

  const decide = (row, status) =>
    update('approvals', row.id, { status, decidedAt: 'just now' }, { message: `${row.id} ${status.toLowerCase()}` });

  const parts = {
    Reference: (
      <Block title="Nobody gets the same dashboard" note="What each role opens on">
        <ul className="space-y-3">
          {roleDashboards.map((d) => (
            <li key={d.role} className="rounded-xl border border-ink-900/[0.07] p-3.5">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-ink-900">{d.role}</span>
                <Badge tone="teal">{d.name}</Badge>
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {d.tiles.map((t) => (
                  <span key={t} className="chip text-ink-500">{t}</span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </Block>
    ),

    Users: (
      <Block
        title="Everyone who can sign in"
        note={`${shown.length} of ${users.length} · click a row to open them`}
        wide
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                className="input h-9 w-44 py-0 pl-9 text-sm"
                placeholder="Search user…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {[
              ['branch', 'Every branch', list('branch')],
              ['department', 'Every team', list('department')],
              ['role', 'Every role', [...new Set(users.map((u) => u.roleName))]],
              ['manager', 'Every manager', list('manager')],
              ['status', 'Active and inactive', ['Active', 'Inactive']],
              ['live', 'Online and offline', liveStates.map((s) => s.key)],
              ['performance', 'Any performance', ['Above 75', 'Below 50']],
            ].map(([key, label, options]) => (
              <select
                key={key}
                className="input h-9 w-auto py-0 text-sm"
                value={cut[key]}
                onChange={(e) => setCut({ ...cut, [key]: e.target.value })}
              >
                <option value="All">{label}</option>
                {options.map((o) => <option key={o}>{o}</option>)}
              </select>
            ))}
            <button className="btn-line btn-sm" onClick={exportUsers}>
              <Download size={13} /> Export
            </button>
          </div>
        }
      >
        <Table minWidth={760}
          head={['User', 'Role', 'Department', 'Branch', 'Reports to', 'Joined', 'Status', 'Signs in with', 'Last active', '']}
          empty="Nobody matches this cut."
          onRow={(id) => setViewing(users.find((u) => u.id === id))}
          rows={shown.map((u) => {
            const state = liveStates.find((s) => s.key === u.live);
            return {
              key: u.id,
              cells: [
                <span className="flex items-center gap-2.5">
                  <Avatar name={u.name} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-ink-900">{u.name}</span>
                    <span className="num block truncate text-xs font-normal text-ink-400">{u.empId}</span>
                  </span>
                </span>,
                u.roleName,
                u.department,
                u.branch,
                u.manager,
                <span className="num">{u.account.joined || '—'}</span>,
                <span className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${state?.dot || 'bg-ink-300'}`} />
                  <Badge tone={u.status === 'Active' ? 'green' : 'slate'}>{u.status}</Badge>
                </span>,
                /*
                  The number a code is texted to, and whether it would be.
                  This column used to print the same invented day's work
                  against everybody — seed counters that nothing updates.
                */
                <span>
                  <span className="num block text-ink-800">{u.phone || '—'}</span>
                  {u.phone && !u.account.mobileAccess && !u.account.webAccess && (
                    <span className="block text-xs text-ink-400">cannot sign in</span>
                  )}
                </span>,
                <span className="text-ink-500">{u.lastActive || '—'}</span>,
                // Their own clicks: the row itself opens the profile.
                <span className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="btn-line btn-sm"
                    title={`Edit ${u.name}`}
                    onClick={() => setEditingUser(u)}
                  >
                    <Pencil size={13} /> Edit
                  </button>
                  {/* Not on your own row: nobody deletes the account they are signed in with. */}
                  {!isMe(u) && (
                    <button
                      type="button"
                      className="btn-line-danger btn-sm"
                      title={`Delete ${u.name}`}
                      aria-label={`Delete ${u.name}`}
                      onClick={() => setDeleting(u)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </span>,
              ],
            };
          })}
        />
        <p className="eyebrow mt-4">The list can be cut by</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {userFilters.map((f) => <span key={f} className="chip text-ink-500">{f}</span>)}
        </div>
      </Block>
    ),

    Teams: (
      <Block title="The teams, and who carries them" note="Sales, operations, finance and support" wide>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list('department').map((d) => {
            const mine = users.filter((u) => u.department === d);
            const revenue = mine.reduce((s, u) => s + Number(u.revenue || 0), 0);
            const target = mine.reduce((s, u) => s + Number(u.target || 0), 0);
            return (
              <div key={d} className="rounded-xl border border-ink-900/[0.07] p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-ink-900">{d}</p>
                  <span className="num text-sm font-bold text-ink-900">{mine.length}</span>
                </div>
                <p className="num mt-1 text-sm text-ink-500">
                  {inr(revenue)} of {target ? shortInr(target) : '—'}
                </p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-soft">
                  <span
                    className="block h-full rounded-full bg-brand-500"
                    style={{ width: `${target ? Math.min(100, Math.round((revenue / target) * 100)) : 0}%` }}
                  />
                </div>
                <ul className="mt-3 space-y-1.5">
                  {mine.map((u) => (
                    <li key={u.id}>
                      <button
                        onClick={() => setViewing(u)}
                        className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-surface-soft"
                      >
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${liveStates.find((s) => s.key === u.live)?.dot || 'bg-ink-300'}`} />
                        <span className="min-w-0 flex-1 truncate text-[13px] text-ink-700">{u.name}</span>
                        <span className="num shrink-0 text-[11px] text-ink-400">{u.productivity ?? 0}%</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </Block>
    ),

    Roles: (
      <Block
        title="Roles on the system"
        note="What each one is for, how far it can see, and what it may sign off"
        wide
        action={
          <button className="btn-action btn-sm" onClick={() => openRole()}>
            <ShieldCheck size={14} /> Create role
          </button>
        }
      >
        <Table minWidth={760}
          head={['Role', 'Department', 'Reports to', 'Dashboard', 'People', 'Data access', 'Can approve', 'Modules', '']}
          rows={roles.map((r) => {
            const people = users.filter((u) => u.roleName === r.name).length;
            return {
              key: r.id,
              cells: [
                r.name,
                r.department,
                r.reportsTo,
                <Badge tone="teal">{r.dashboard}</Badge>,
                <span className="num">{people}</span>,
                <Badge tone={r.scope === 'All' ? 'violet' : r.scope === 'Own' ? 'slate' : 'sky'}>{r.scope}</Badge>,
                (r.approvals || []).length ? (r.approvals || []).join(', ') : <span className="text-ink-400">nothing</span>,
                <span className="num text-ink-500">{(r.modules || []).length} of {permissionModules.length}</span>,
                <button
                  type="button"
                  className="btn-line btn-sm"
                  onClick={() => openRole(r)}
                  title={`Edit ${r.name}`}
                >
                  <Pencil size={13} /> Edit
                </button>,
              ],
            };
          })}
        />
      </Block>
    ),

    'Permission matrix': (
      <>
        <Block title="What each role may do" note="The nine levels, against every role" wide>
          <Paged items={roles}>
            {(shown) => (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead>
                    <tr className="border-b border-ink-900/[0.07] text-left">
                      <th className="pb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Role</th>
                      {permissionLevels.map((p) => (
                        <th key={p} className="pb-2 text-center text-xs font-bold uppercase tracking-wide text-ink-400">{p}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-900/[0.07]">
                    {shown.map((r) => (
                      <tr key={r.id} className="hover:bg-surface-soft">
                        <td className="py-2.5 font-bold text-ink-900">{r.name}</td>
                        {permissionLevels.map((p) => (
                          <td key={p} className="py-2.5 text-center">
                            <span className="inline-flex">
                              <Mark on={p === 'Restricted' ? r.scope === 'Own' : (r.can || []).includes(p)} />
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        </Block>

        <Block
          title="Which modules each role can open"
          note="Tap a cell to switch it on or off — it saves as you go"
          wide
        >
          <Paged items={roles}>
            {(shown) => (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead>
                    <tr className="border-b border-ink-900/[0.07] text-left">
                      <th className="pb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Role</th>
                      {permissionModules.map((m) => (
                        <th key={m} className="pb-2 text-center text-xs font-bold uppercase tracking-wide text-ink-400">{m}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-900/[0.07]">
                    {shown.map((r) => (
                      <tr key={r.id} className="hover:bg-surface-soft">
                        <td className="py-2.5 font-bold text-ink-900">{r.name}</td>
                        {permissionModules.map((m) => {
                          const on = (r.modules || []).includes(m);
                          /*
                            The grid was a picture of the permissions. Ticking
                            it does something now: the role goes back to the
                            server, so what the desk sees is what the API
                            actually enforces.
                          */
                          return (
                            <td key={m} className="py-2.5 text-center">
                              <button
                                type="button"
                                disabled={r.superAdmin}
                                title={
                                  r.superAdmin
                                    ? `${r.name} reaches everything — that is not set from here`
                                    : on ? `Take ${m} away from ${r.name}` : `Give ${r.name} ${m}`
                                }
                                onClick={() => toggleModule(r, m)}
                                className="inline-flex rounded-md p-1 transition hover:bg-surface-soft disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                <Mark on={r.superAdmin || on} />
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        </Block>
      </>
    ),

    'Reporting hierarchy': (
      <>
        <Block title="Who reports to whom" note="Top to bottom, the way the sheet draws it">
          <ol className="space-y-1.5">
            {hierarchy.map((level, i) => (
              <li key={level} className="flex items-center gap-3 rounded-xl bg-surface-soft px-4 py-2.5" style={{ marginLeft: i * 14 }}>
                <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-brand-600 text-[11px] font-extrabold text-white">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 text-sm font-semibold text-ink-800">{level}</span>
                <span className="num text-sm font-bold text-ink-900">
                  {users.filter((u) => u.roleName === level || u.roleName?.startsWith(level)).length}
                </span>
              </li>
            ))}
          </ol>
        </Block>

        <Block title="Every manager's team" note="What the people under them are carrying">
          {[...new Set(users.map((u) => u.manager).filter((m) => m && m !== '—'))].map((mg) => {
            const mine = users.filter((u) => u.manager === mg);
            return (
              <div key={mg} className="mb-4 last:mb-0">
                <p className="eyebrow mb-2">{mg} · {mine.length} reporting</p>
                <Table minWidth={680}
                  head={['Member', 'Online', 'Attendance', 'Leads', 'Calls', 'Presentations', 'Visits', 'Closings', 'Revenue', 'Target', 'Achievement', 'Follow-ups', 'Productivity']}
                  onRow={(id) => setViewing(users.find((u) => u.id === id))}
                  rows={mine.map((u) => {
                    const w = workOf(u);
                    return {
                      key: u.id,
                      cells: [
                        u.name,
                        <span className={`h-2 w-2 inline-block rounded-full ${liveStates.find((s) => s.key === u.live)?.dot || 'bg-ink-300'}`} />,
                        u.attendance || '—',
                        <span className="num">{w.leads}</span>,
                        <span className="num">{u.calls ?? 0}</span>,
                        <span className="num">{u.presentations ?? 0}</span>,
                        <span className="num">{u.visits ?? 0}</span>,
                        <span className="num">{u.bookings ?? 0}</span>,
                        <span className="num font-bold text-brand-700">{w.revenue ? inr(w.revenue) : '—'}</span>,
                        <span className="num">{w.target ? shortInr(w.target) : '—'}</span>,
                        <span className={`num font-bold ${w.achievement >= 100 ? 'text-emerald-600' : 'text-ink-700'}`}>
                          {w.target ? `${w.achievement}%` : '—'}
                        </span>,
                        <span className="num">{u.followUps ?? 0}</span>,
                        <span className="num">{u.productivity ?? 0}%</span>,
                      ],
                    };
                  })}
                />
              </div>
            );
          })}
        </Block>
      </>
    ),

    'Access control': (
      <>
        <Block title="Module access" note="Every screen the role system controls" wide>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Object.entries(moduleAccess).map(([group, items]) => (
              <div key={group} className="rounded-xl border border-ink-900/[0.07] p-4">
                <p className="font-bold text-ink-900">{group}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {items.map((i) => <span key={i} className="chip text-ink-500">{i}</span>)}
                </div>
              </div>
            ))}
          </div>
        </Block>

        <Block title="Data access" note="Not every employee should see everything — the sheet calls this critical" wide>
          <Table minWidth={680}
            head={['Role', 'Can see', 'Cannot see']}
            rows={visibilityRules.map((r) => ({
              key: r.role,
              cells: [
                r.role,
                <span className="flex flex-wrap gap-1.5">
                  {r.sees.map((x) => <span key={x} className="chip border-emerald-200 bg-emerald-50 text-emerald-700">{x}</span>)}
                </span>,
                <span className="flex flex-wrap gap-1.5">
                  {r.hidden.map((x) => <span key={x} className="chip border-rose-200 bg-rose-50 text-rose-700">{x}</span>)}
                </span>,
              ],
            }))}
          />
          <p className="eyebrow mt-4">The four scopes a role is given</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {dataScopes.map((d) => (
              <span key={d} className="chip text-ink-600">
                {d} · {roles.filter((r) => r.scope === d).length} role(s)
              </span>
            ))}
          </div>
        </Block>

        <Block title="Approval access" note="Which roles may sign each thing off" wide>
          <Table minWidth={680}
            head={['Right', 'Roles that carry it']}
            rows={approvalRights.map((right) => ({
              key: right,
              cells: [
                right,
                <span className="flex flex-wrap gap-1.5">
                  {roles.filter((r) => (r.approvals || []).includes(right)).map((r) => (
                    <span key={r.id} className="chip text-ink-600">{r.name}</span>
                  ))}
                  {roles.every((r) => !(r.approvals || []).includes(right)) && (
                    <span className="text-ink-400">nobody yet</span>
                  )}
                </span>,
              ],
            }))}
          />
        </Block>
      </>
    ),

    Performance: (
      <Block title="What everyone is carrying" note="Target, achievement, incentive and where they rank" wide>
        <Table minWidth={680}
          head={['Rank', 'User', 'Role', 'Leads', 'Conversion', 'Bookings', 'Booking value', 'Revenue', 'Target', 'Achievement', 'Productivity']}
          onRow={(id) => setViewing(users.find((u) => u.id === id))}
          rows={[...users]
            .sort((a, b) => Number(b.revenue || 0) - Number(a.revenue || 0))
            .map((u, i) => {
              const w = workOf(u);
              return {
                key: u.id,
                cells: [
                  <span className="num font-extrabold text-ink-900">#{i + 1}</span>,
                  <span className="flex items-center gap-2.5"><Avatar name={u.name} size="sm" /> {u.name}</span>,
                  u.roleName,
                  <span className="num">{w.leads}</span>,
                  <span className="num">{w.conversion}%</span>,
                  <span className="num">{w.bookings}</span>,
                  <span className="num">{w.bookingValue ? inr(w.bookingValue) : '—'}</span>,
                  <span className="num font-bold text-brand-700">{w.revenue ? inr(w.revenue) : '—'}</span>,
                  <span className="num">{w.target ? shortInr(w.target) : '—'}</span>,
                  <span className={`num font-bold ${w.achievement >= 100 ? 'text-emerald-600' : 'text-ink-700'}`}>
                    {w.target ? `${w.achievement}%` : '—'}
                  </span>,
                  <span className="num">{u.productivity ?? 0}%</span>,
                ],
              };
            })}
        />
      </Block>
    ),

    'Attendance and activity': (
      <Block title="Who turned up, and what they have done" note="Attendance, login and the work behind it" wide>
        <Table minWidth={680}
          head={['User', 'Attendance', 'Live', 'Last active', 'Signed in', 'Signed out', 'Calls', 'Follow-ups', 'Tasks', 'Activity']}
          onRow={(id) => setViewing(users.find((u) => u.id === id))}
          rows={users.map((u) => ({
            key: u.id,
            cells: [
              u.name,
              <Badge tone={u.attendance === 'On leave' ? 'amber' : u.attendance ? 'green' : 'slate'}>
                {u.attendance || 'Not marked'}
              </Badge>,
              <span className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${liveStates.find((s) => s.key === u.live)?.dot || 'bg-ink-300'}`} />
                {u.live || '—'}
              </span>,
              <span className="text-ink-500">{u.lastActive || '—'}</span>,
              <span className="num">{u.account.loginTime || '—'}</span>,
              <span className="num">{u.account.logoutTime || '—'}</span>,
              <span className="num">{u.calls ?? 0}</span>,
              <span className="num">{u.followUps ?? 0}</span>,
              <span className="num">{u.tasksTotal ? `${u.tasksDone || 0} of ${u.tasksTotal}` : '—'}</span>,
              u.activity || '—',
            ],
          }))}
        />
      </Block>
    ),

    Approvals: (
      <>
        <Block title="Waiting on someone" note="Nothing here happens without a sign-off" wide>
          <Table minWidth={680}
            head={['Request', 'Area', 'What', 'Raised by', 'Approver', 'Value', 'Raised', 'Status', '']}
            empty="Nothing is waiting."
            rows={(approvals || []).map((a) => ({
              key: a.id,
              cells: [
                <span className="num text-brand-700">{a.id}</span>,
                <Badge tone="sky">{a.area}</Badge>,
                a.what,
                a.raisedBy,
                a.approver,
                <span className="num">{a.value ? inr(a.value) : '—'}</span>,
                <span className="num text-ink-500">{a.raised}</span>,
                <Badge tone={a.status === 'Approved' ? 'green' : a.status === 'Rejected' ? 'rose' : 'amber'} dot>
                  {a.status}
                </Badge>,
                a.status === 'Waiting' ? (
                  <span className="flex gap-1.5">
                    <button className="btn-action btn-sm" onClick={() => decide(a, 'Approved')}>Approve</button>
                    <button className="btn-line-danger btn-sm" onClick={() => decide(a, 'Rejected')}>Reject</button>
                  </span>
                ) : (
                  <span className="text-ink-400">{a.decidedAt || 'done'}</span>
                ),
              ],
            }))}
          />
        </Block>

        <Block title="What always needs approving" note="The six flows the sheet lists" wide>
          <Table minWidth={680}
            head={['Area', 'What happens', 'Who signs it off']}
            rows={approvalFlows.map((f) => ({
              key: f.area,
              cells: [f.area, f.flow, <span className="font-semibold text-brand-700">{f.approver}</span>],
            }))}
          />
        </Block>
      </>
    ),

    'Audit logs': (
      <Block title="Everything that has been done" note="Logins, approvals, role changes and edits — newest first" wide>
        <ol className="space-y-3 border-l border-ink-900/[0.07] pl-4">
          {auditLog.map((l) => (
            <li key={l.id} className="relative">
              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500 ring-2 ring-white" />
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-ink-800">{l.what}</span>
                <Badge tone="slate">{l.kind}</Badge>
              </p>
              <p className="text-xs text-ink-500">{l.who} · {l.at}</p>
            </li>
          ))}
        </ol>
      </Block>
    ),
  };

  /**
   * The four questions, each built from the blocks that answer it.
   *
   * The blocks themselves are unchanged — this only decides which question
   * each one sits under, so nobody has to guess whether "who reports to whom"
   * lives under Teams, Hierarchy or Access control.
   */
  const body = {
    Users: parts.Users,
    Teams: parts.Teams,
    Roles: (
      <>
        {parts.Roles}
        {parts.Reference}
      </>
    ),
    Permissions: parts['Permission matrix'],
    'Data and approvals': parts['Access control'],
    'Reporting line': parts['Reporting hierarchy'],
    Performance: parts.Performance,
    Attendance: parts['Attendance and activity'],
    Approvals: parts.Approvals,
    'Audit logs': parts['Audit logs'],
  };

  return (
    <>
      <PageHeader title="Users and roles" subtitle="Who works here, what they may open, who signs their work off, and how they get in">
        <button className="btn-line" onClick={() => openRole()}>
          <ShieldCheck size={16} /> Create role
        </button>
        <button className="btn-action" onClick={() => setAddOpen(true)}>
          <UserPlus size={16} /> Add user
        </button>
      </PageHeader>

      {/* Pick a view, or do something to a user */}
      <section className="card flex flex-wrap items-center gap-3 px-5 py-3.5">
        <h2 className="font-display text-base font-extrabold text-ink-900">The desk</h2>

        <MenuButton
          label={section}
          icon={KeyRound}
          variant="dark"
          value={section}
          width="w-[280px]"
          items={SECTIONS.map((s) => ({ key: s, label: s }))}
          onSelect={setSection}
        />

        <MenuButton
          label="Quick actions"
          icon={Zap}
          variant="action"
          width="w-[260px]"
          items={userQuickActions.map((a) => ({ key: a, label: a }))}
          onSelect={(key) => act(key, viewing || shown[0])}
        />

        <p className="ml-auto text-sm text-ink-500">
          Live presence is on <a href="/team" className="font-semibold text-brand-700 hover:underline">Team Status</a>
        </p>
      </section>

      <div className="mt-4">
        <KpiRow items={kpis} cols={4} />
      </div>

      <SectionTabs className="mt-6" items={SECTIONS} value={section} onChange={setSection} />

      {/* What this view is, so nobody has to open it to find out. */}
      <p className="mt-4 text-sm text-ink-500">{ABOUT[section]}</p>

      <div className="mt-3 grid gap-5 xl:grid-cols-2">{body[section]}</div>

      {viewing && (
        <UserProfile
          user={users.find((u) => u.id === viewing.id) || viewing}
          role={roleFor(viewing.roleName)}
          work={workOf(viewing)}
          log={auditLog.filter((l) => l.who === viewing.name)}
          onClose={() => setViewing(null)}
          onAct={(label) => act(label, viewing)}
          onCustomise={(u) => setCustomising({ id: u.id, name: u.name, roleName: u.roleName, custom: u.custom })}
          onUseRole={(u) => update('team', u.id, { custom: null }, { message: `${u.name} now has ${u.roleName}'s access again` })}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          remove('team', deleting.id);
          setDeleting(null);
          if (viewing?.id === deleting.id) setViewing(null);
        }}
        title={deleting ? `Delete ${deleting.name}?` : 'Delete user?'}
        message={
          deleting
            ? `${deleting.name} will no longer be able to sign in, and this cannot be undone. Their leads and open tasks become unassigned so someone else can pick them up. To stop them signing in but keep their record, use Edit and set Account to Inactive instead.`
            : ''
        }
        confirmLabel="Delete user"
      />

      {editingUser && (
        <FormModal
          open
          onClose={() => setEditingUser(null)}
          onSubmit={withOther(saveUser)}
          title={`Edit ${editingUser.name}`}
          subtitle="Their details, their role, who they report to and whether they can sign in"
          fields={editFields}
          initial={editInitial(editingUser)}
          submitLabel="Save changes"
        />
      )}

      <FormModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSubmit={withOther(addUser)}
        title="Add a user"
        subtitle="Their details, how they sign in, and what they are given to work"
        fields={addFields}
        initial={{
          ...pick('department', 'Sales desk'),
          ...pick('branch', 'Mumbai'),
          ...pick('roleName', 'Travel expert'),
          accessMode: 'Same as the role',
          manager: '—',
          employment: 'Probation', twoFactor: 'Off', access: 'Web and mobile',
        }}
        submitLabel="Create user"
      />

      {customising && (
        <RoleBuilder
          forUser={customising.name}
          // Their own access if they have it, else their role's, to start from.
          role={customising.custom?.on ? { ...customising.custom, name: customising.roleName } : roleFor(customising.roleName)}
          roleNames={roles.map((r) => r.name)}
          onClose={() => setCustomising(null)}
          onSave={(f) => {
            update(
              'team',
              customising.id,
              { custom: { on: true, access: f.access, can: f.can, scope: f.scope, approvals: f.approvals, dashboard: f.dashboard } },
              { message: `${customising.name}'s access saved — it applies the next time they load the panel` }
            );
            setCustomising(null);
          }}
        />
      )}

      {roleOpen && (
        <RoleBuilder
          role={editingRole}
          roleNames={roles.map((r) => r.name)}
          onClose={() => {
            setRoleOpen(false);
            setEditingRole(null);
          }}
          onSave={(role) => {
            if (editingRole) {
              update('roles', editingRole.id, role, { message: `${role.name} saved` });
            } else {
              create('roles', role);
              toast(`${role.name} can now be given to a user`);
            }
            setRoleOpen(false);
            setEditingRole(null);
            setSection('Roles');
          }}
        />
      )}
    </>
  );
}
