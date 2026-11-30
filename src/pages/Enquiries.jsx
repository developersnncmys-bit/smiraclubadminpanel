import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Phone, MessageCircle, FileText, Plus, Upload, Pencil,
  Trash2, UserCheck, Tag, Crown, LayoutGrid, Rows3,
  Search, Download, UserPlus, ArrowRightLeft, CalendarClock, Presentation,
  Route, ClipboardPlus, Flag, Wallet, Clock, SlidersHorizontal,
  X, Filter, Zap, Users, Layers, Trophy,
  IndianRupee, Eye, Mail, Check, FolderInput, Loader2, Settings2,
} from 'lucide-react';
import PageHeader from '../components/ui/PageHeader.jsx';
import { useCan } from '../lib/access.js';
import DataTable from '../components/ui/DataTable.jsx';
import Badge from '../components/ui/Badge.jsx';
import Avatar from '../components/ui/Avatar.jsx';
import RowMenu from '../components/ui/RowMenu.jsx';
import FormModal from '../components/ui/FormModal.jsx';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import Modal from '../components/ui/Modal.jsx';
import KpiRow from '../components/ui/KpiRow.jsx';
import MenuButton from '../components/ui/MenuButton.jsx';
import SectionTabs from '../components/ui/SectionTabs.jsx';
import LeadDetails from '../components/sales/LeadDetails.jsx';
import SalesOverview from '../components/sales/SalesOverview.jsx';
import LeadImport from '../components/sales/LeadImport.jsx';
import LeadListPicker from '../components/sales/LeadListPicker.jsx';
import MoveToFolder from '../components/sales/MoveToFolder.jsx';
import ShareLeads from '../components/sales/ShareLeads.jsx';
import GiveLeads from '../components/sales/GiveLeads.jsx';
import { useLeadFolders } from '../lib/leadFolders.js';
import TeamActions from '../components/team/TeamActions.jsx';
import { useApp, byOwner } from '../store/AppStore.jsx';
import { stageProbability, inr, shortInr, formatDate } from '../data/mockData.js';
import { useLeadStages, stageTone } from '../lib/leadStages.js';
import LeadStagesEditor from '../components/sales/LeadStagesEditor.jsx';
import { downloadCsv } from '../lib/csv.js';
import { usePaged, Pagination } from '../components/ui/Pagination.jsx';
import { api } from '../lib/api.js';
import { fromApi } from '../lib/adapters.js';
import { when } from '../lib/adapters.js';
import { findMembership, membershipBadge, membershipStanding } from '../lib/membership.js';
import { dialable } from '../lib/phone.js';
import { startCall } from '../lib/callTimer.js';

const SOURCES = ['Campaign', 'WhatsApp', 'Website', 'Facebook Ads', 'Instagram', 'Google Ads', 'Referral', 'Walk-in', 'Calling data', 'Partner', 'Existing member', 'Other'];
const LABELS = ['Honeymoon', 'Family', 'Luxury', 'Group', 'Adventure', 'Beach', 'Couple', 'Shopping'];

/**
 * The choices on the website's customised tour form, word for word, so a
 * lead the desk types in reads exactly like one that came from the site.
 * Keep in step with planTrip and intlForm in the website's lib/content.js.
 */
const TRIP = {
  dateModes: ['Exact Date', 'Flexible Window'],
  durations: ['3 Nights / 4 Days', '4 Nights / 5 Days', '5 Nights / 6 Days', '7 Nights / 8 Days', '10 Nights / 11 Days'],
  occasions: ['Birthday', 'Anniversary', 'Honeymoon', 'Family Vacation', 'Other'],
  hotelPreferences: ['Free Stay', '3 Star', '4 Star', '5 Star', 'Villa', 'Resort', 'Homestay', 'Any'],
  mealPlans: ['Breakfast & Dinner', 'Breakfast only', 'All meals', 'No meals'],
  mealTypes: ['Veg', 'Non-Veg', 'Jain', 'Veg & Non-Veg'],
  extras: ['Room on higher floor', 'Near Beach/Sea View', 'Early Check-In', 'Late Check-Out'],
  transport: ['Flight', 'Train', 'Bus', 'Cab'],
  pickupFrom: ['Airport', 'Railway Station', 'Bus Stand', 'Home'],
  pickupTo: ['Hotel/Resort', 'Villa', 'Homestay', 'Other'],
  dropFrom: ['Hotel/Resort', 'Villa', 'Homestay'],
  dropTo: ['Airport', 'Railway Station', 'Bus Stand'],
  support: ['Visa Assistance', 'Currency Exchange', 'Travel Sim (International)', 'Travel Insurance'],
};
const SECTIONS = ['Leads', 'Pipeline', 'Performance', 'Team & sources', 'Today'];
const PERIODS = ['All', 'Today', 'Yesterday', 'This week', 'This month'];

/** Does this lead's created date fall inside the chosen span? */
function inPeriod(created, period) {
  if (period === 'All') return true;
  const d = new Date(created);
  if (Number.isNaN(d.getTime())) return true;
  const now = new Date();
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  if (period === 'Today') return day(d) === day(now);
  if (period === 'Yesterday') {
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    return day(d) === day(y);
  }
  if (period === 'This week') {
    const start = new Date(now);
    start.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    return day(d) >= day(start);
  }
  if (period === 'This month') return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  return true;
}

/** The colour every stage reads by — the board, the rails and the badges agree. */
const STAGE = {
  New: { dot: 'bg-sky-500', rail: 'before:bg-sky-500' },
  Ringing: { dot: 'bg-yellow-400', rail: 'before:bg-yellow-400' },
  Contacted: { dot: 'bg-violet-500', rail: 'before:bg-violet-500' },
  Interested: { dot: 'bg-brand-500', rail: 'before:bg-brand-500' },
  'Not interested': { dot: 'bg-slate-400', rail: 'before:bg-slate-400' },
  'Details sent': { dot: 'bg-amber-400', rail: 'before:bg-amber-400' },
  Presentation: { dot: 'bg-orange-400', rail: 'before:bg-orange-400' },
  'Presentation done': { dot: 'bg-teal-500', rail: 'before:bg-teal-500' },
  'Visit scheduled': { dot: 'bg-indigo-500', rail: 'before:bg-indigo-500' },
  'Future customer': { dot: 'bg-cyan-500', rail: 'before:bg-cyan-500' },
  Closing: { dot: 'bg-emerald-500', rail: 'before:bg-emerald-500' },
  Won: { dot: 'bg-emerald-600', rail: 'before:bg-emerald-600' },
  Lost: { dot: 'bg-rose-400', rail: 'before:bg-rose-400' },
};
const priorityTone = { High: 'rose', Medium: 'amber', Low: 'slate' };

/** One fact on a lead card: the value, then what it is. */
function Fact({ label, value, tone }) {
  return (
    <div className="min-w-0 px-1 text-center">
      <p className={`num truncate font-display text-sm font-extrabold leading-none ${tone || 'text-ink-900'}`}>
        {value}
      </p>
      <p className="mt-1 truncate text-[10px] font-bold uppercase tracking-wide text-ink-400">{label}</p>
    </div>
  );
}

/** How likely this stage is to close, drawn the way the team's score is. */
function Ring({ value, size = 44 }) {
  const r = (size - 7) / 2;
  const c = 2 * Math.PI * r;
  const stroke = value >= 70 ? '#10b981' : value >= 40 ? '#f59e0b' : '#94a3b8';
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eef2f7" strokeWidth="6" />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={stroke} strokeWidth="6"
          strokeLinecap="round" strokeDasharray={c}
          strokeDashoffset={c - (Math.min(100, Math.max(0, value)) / 100) * c}
        />
      </svg>
      <span className="num absolute text-[11px] font-extrabold text-ink-900">{value}%</span>
    </span>
  );
}
const digits = (phone) => String(phone).replace(/[^\d]/g, '');

/**
 * Sales & Leads, laid out the way Team Status is: the stage board and the
 * actions stay on screen, the leads read as cards with a colour rail, and the
 * heavier analysis sits behind its own sections.
 */
export default function Enquiries() {
  // What this person's role allows on Sales & Leads: Add, Edit, Delete.
  const can = useCan();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const store = useApp();
  const enquiryStatuses = useLeadStages();
  const [editStages, setEditStages] = useState(false);
  const {
    enquiries, bookings, invoices, payments, team, memberSignups, memberships,
    owner, create, update, updateMany, retagLeads, remove, toast, leadsProgress,
  } = store;

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [assignFor, setAssignFor] = useState(null);
  const [assignMode, setAssignMode] = useState('one');
  const [giveOpen, setGiveOpen] = useState(false);
  const [statusFor, setStatusFor] = useState(null);
  const [sourceFor, setSourceFor] = useState(null);
  const [followUpFor, setFollowUpFor] = useState(null);
  const [waFor, setWaFor] = useState(null);
  /** The leads being moved into a folder. */
  const [moveFor, setMoveFor] = useState(null);
  const { folders: savedFolders, addFolder } = useLeadFolders();
  const [selected, setSelected] = useState([]);
  const [draft, setDraft] = useState('');
  /*
   * The open lead lives in the address (?lead=LEAD-123). Opening one from
   * the list adds a step to the history, so the phone's Back closes the lead
   * and leaves you on Leads — the history-juggling way kept losing the step
   * and dropped people on the Dashboard. Next/previous lead replaces the
   * step instead of adding one. A link from Call log or Tasks opens it too.
   */
  const location = useLocation();
  const leadId = params.get('lead');
  /*
   * A lead opened from a task that is not in the list on this phone yet —
   * given to this person a minute ago, before the leads refreshed — is
   * fetched on its own, so "Open lead" always opens it.
   */
  const [fetched, setFetched] = useState(null);
  useEffect(() => {
    if (!leadId || enquiries.some((e) => e.id === leadId || e._id === leadId)) return;
    if (fetched && (fetched.id === leadId || fetched._id === leadId)) return;
    let gone = false;
    api.list('/leads', `?q=${encodeURIComponent(leadId)}&limit=5`)
      .then((r) => {
        const doc = (r.rows || []).find((d) => d.code === leadId || d._id === leadId);
        if (doc && !gone) setFetched(fromApi('enquiries', doc));
      })
      .catch(() => {});
    return () => { gone = true; };
  }, [leadId, enquiries, fetched]);
  const viewing = leadId
    ? enquiries.find((e) => e.id === leadId || e._id === leadId)
      || (fetched && (fetched.id === leadId || fetched._id === leadId) ? fetched : null)
    : null;
  const setViewing = (r) => {
    const next = new URLSearchParams(params);
    if (r) {
      next.set('lead', r.id);
      setParams(next, { replace: Boolean(leadId), state: { leadOpen: true } });
    } else if (leadId) {
      if (location.state?.leadOpen) navigate(-1);
      else {
        next.delete('lead');
        setParams(next, { replace: true });
      }
    }
  };
  /** Where the lead panel opens: its activity, or straight on adding a task. */
  const [startOn, setStartOn] = useState('');
  const [section, setSection] = useState('Leads');
  const [stage, setStage] = useState(null);
  const [query, setQuery] = useState('');
  const [layout, setLayout] = useState('cards');
  const [period, setPeriod] = useState('All');
  const [who, setWho] = useState('All');
  const [source, setSource] = useState('All');
  const [priority, setPriority] = useState('All');
  /** The two lists the old filters had no way to pick: an imported or tagged list, and the unassigned. */
  const [tag, setTag] = useState(null);
  const [onlyUnassigned, setUnassigned] = useState(false);
  /** Cards are drawn thirty at a time; hundreds at once made a phone crawl. */
  const [action, setAction] = useState(null);
  const act = (kind, context = {}) => setAction({ kind, context });

  // A ?new=1 deep link opens the create form straight away.
  useEffect(() => {
    if (params.get('new')) {
      setEditing(null);
      setFormOpen(true);
      params.delete('new');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);


  /*
   * One lead per phone number. The same person imported twice, or sent in
   * from the website and typed in by hand, was listed two or three times.
   * The first one (the oldest) stays; the copies are only hidden, never
   * deleted, and "Show them" brings them back.
   */
  const [showDupes, setShowDupes] = useState(false);
  const { unique, dupeCount } = useMemo(() => {
    const seen = new Set();
    const keep = [];
    let dupes = 0;
    const oldestFirst = [...enquiries].sort(
      (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
    );
    const kept = new Set();
    for (const e of oldestFirst) {
      const key = String(e.phone || '').replace(/\D/g, '').slice(-10);
      if (key.length === 10 && seen.has(key)) { dupes += 1; continue; }
      if (key.length === 10) seen.add(key);
      kept.add(e.id);
    }
    // Back in the order the list had.
    for (const e of enquiries) if (kept.has(e.id)) keep.push(e);
    return { unique: keep, dupeCount: dupes };
  }, [enquiries]);
  const all = byOwner(showDupes ? enquiries : unique, owner);
  /** Every folder: the ones made here, and every tag a lead already carries. */
  const folders = [...new Set([...savedFolders, ...all.flatMap((e) => e.tags || [])])];

  /*
   * Into a folder. Each lead keeps its other tags; moving from inside a
   * folder takes it out of that one, so the lead is moved, not copied.
   */
  const fileLeads = (ids, into, outOf) => {
    retagLeads(
      ids,
      { add: into || undefined, remove: outOf || undefined },
      into ? `${ids.length} lead(s) moved to ${into}` : `${ids.length} lead(s) taken out of ${outOf}`
    );
    setMoveFor(null);
    setSelected([]);
  };
  const rows = all.filter(
    (e) =>
      inPeriod(e.created, period) &&
      (who === 'All' || e.owner === who) &&
      (source === 'All' || e.source === source) &&
      (priority === 'All' || e.priority === priority)
  );
  const [showFilters, setShowFilters] = useState(false);
  const activeFilters = [
    period !== 'All' && { label: period, clear: () => setPeriod('All') },
    who !== 'All' && { label: who, clear: () => setWho('All') },
    source !== 'All' && { label: source, clear: () => setSource('All') },
    priority !== 'All' && { label: `${priority} priority`, clear: () => setPriority('All') },
    stage && { label: stage, clear: () => setStage(null) },
    tag && { label: tag, clear: () => setTag(null) },
    onlyUnassigned && { label: 'Unassigned', clear: () => setUnassigned(false) },
    query.trim() && { label: `"${query.trim()}"`, clear: () => setQuery('') },
  ].filter(Boolean);
  const clearAll = () => {
    setPeriod('All');
    setWho('All');
    setSource('All');
    setPriority('All');
    setStage(null);
    setTag(null);
    setUnassigned(false);
    setQuery('');
  };

  const pick = (id) =>
    setSelected((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  /** The six bulk actions the sheet asks for, on whatever is ticked. */
  const bulkActions = [
    { label: 'Bulk assign', icon: UserCheck, run: (ids) => setAssignFor(ids) },
    { label: 'Bulk WhatsApp', icon: MessageCircle, run: (ids) => { setDraft(''); setWaFor(ids); } },
    { label: 'Bulk follow-up', icon: CalendarClock, run: (ids) => { setDraft(''); setFollowUpFor(ids); } },
    { label: 'Bulk change stage', icon: Tag, run: (ids) => setStatusFor(ids) },
    { label: 'Bulk change source', icon: Filter, run: (ids) => setSourceFor(ids) },
    { label: 'Bulk move to folder', icon: FolderInput, run: (ids) => setMoveFor(ids) },
    {
      label: 'Bulk export',
      icon: Download,
      run: (ids) => {
        const chosen = rows.filter((e) => ids.includes(e.id));
        downloadCsv('smira-club-selected-leads', chosen, [
          { key: 'id', header: 'Enquiry' }, { key: 'name', header: 'Client' },
          { key: 'phone', header: 'Phone' }, { key: 'destination', header: 'Destination' },
          { key: 'budget', header: 'Budget' }, { key: 'status', header: 'Status' },
          { key: 'source', header: 'Source' }, { key: 'owner', header: 'Owner' },
        ]);
        toast(`${chosen.length} lead(s) exported`);
      },
    },
    // Last, and in red: it cannot be undone, so it asks first.
    { label: 'Bulk delete', icon: Trash2, danger: true, run: (ids) => setConfirm(ids) },
  ];

  /** The plan this lead already holds, if any, and how long it has left. */
  const planOf = (lead) => {
    const found = findMembership(lead, memberSignups, memberships);
    return found ? { ...found, standing: membershipStanding(found.signup) } : null;
  };

  const matches = (e) => {
    if (stage && e.status !== stage) return false;
    if (tag && !(e.tags || []).includes(tag)) return false;
    if (onlyUnassigned && e.owner && e.owner !== 'Unassigned') return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [e.name, e.phone, e.email, e.destination, e.id, e.owner, e.label].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
  };
  const listRows = rows.filter(matches);
  // The cards come in pages, ten to start with.
  const paged = usePaged(listRows, 10);
  const cardsTop = useRef(null);

  /*
   * The lead lists: everything the other filters leave (time, consultant,
   * priority) — but not the source, which is one of the lists — so the
   * counts in the picker are what each list would show.
   */
  const pickerLeads = all.filter(
    (e) => inPeriod(e.created, period) && (who === 'All' || e.owner === who) && (priority === 'All' || e.priority === priority)
  );
  const currentList = onlyUnassigned
    ? { kind: 'unassigned', label: 'Unassigned' }
    : stage
      ? { kind: 'stage', value: stage, label: stage }
      : source !== 'All'
        ? { kind: 'source', value: source, label: source }
        : tag
          ? { kind: 'tag', value: tag, label: tag }
          : { kind: 'all', label: 'All leads' };
  const pickList = (r) => {
    setStage(r.kind === 'stage' ? r.value : null);
    setSource(r.kind === 'source' ? r.value : 'All');
    setTag(r.kind === 'tag' ? r.value : null);
    setUnassigned(r.kind === 'unassigned');
    setSelected([]);
  };

  // The funnel hands the list a stage; the list says so and can drop it.
  const openStage = (status) => {
    setStage(status);
    setSection('Leads');
  };

  // -- The numbers at the top -----------------------------------------------
  const value = (list) => list.reduce((s, e) => s + Number(e.budget || 0), 0);
  const open = rows.filter((e) => !['Won', 'Lost'].includes(e.status));
  const won = rows.filter((e) => e.status === 'Won');
  const presented = rows.filter((e) => ['Presentation', 'Presentation done', 'Visit scheduled', 'Closing'].includes(e.status));
  const unassigned = rows.filter((e) => !e.owner || e.owner === 'Unassigned');
  const pending = invoices.reduce((s, i) => s + Math.max(0, Number(i.amount || 0) - Number(i.paid || 0)), 0);

  const exportLeads = () =>
    downloadCsv('smira-club-enquiries', rows, [
      { key: 'id', header: 'Enquiry' }, { key: 'name', header: 'Client' },
      { key: 'phone', header: 'Phone' }, { key: 'email', header: 'Email' },
      { key: 'destination', header: 'Destination' }, { key: 'pax', header: 'Travellers' },
      { key: 'travelDate', header: 'Travel date' }, { key: 'budget', header: 'Budget' },
      { key: 'status', header: 'Status' }, { key: 'source', header: 'Source' },
      { key: 'label', header: 'Label' }, { key: 'owner', header: 'Owner' },
      { key: 'priority', header: 'Priority' }, { key: 'lastContact', header: 'Last contact' },
      { key: 'nextFollowUp', header: 'Next follow-up' },
    ]);

  const quickActions = {
    add: () => { setEditing(null); setFormOpen(true); },
    importLeads: () => setImportOpen(true),
    assign: () => {
      const ids = rows.filter((e) => e.owner === 'Unassigned').map((e) => e.id);
      if (!ids.length) return toast('Every lead already has an owner', 'info');
      setAssignFor(ids);
    },
    broadcast: () => toast('WhatsApp blast goes out with the messaging work', 'info'),
    note: (message) => toast(message),
    addCustomer: () => navigate('/customers'),
    recordPayment: () => navigate('/payment'),
    openTeam: () => navigate('/team'),
    showList: () => { setStage(null); setSection('Leads'); },
    exportLeads,
  };

  /** The actions the desk starts work with — the same rail as Team Status. */
  const tiles = [
    can('create') && { label: 'Add lead', icon: UserPlus, run: () => { setEditing(null); setFormOpen(true); } },
    can('create') && { label: 'Import', icon: Upload, run: () => setImportOpen(true) },
    can('edit') && { label: 'Give leads', icon: UserCheck, run: () => setGiveOpen(true) },
    { label: 'Assign lead', icon: UserCheck, run: () => act('assign-lead') },
    { label: 'Reassign', icon: ArrowRightLeft, run: () => act('reassign') },
    { label: 'Follow-up', icon: CalendarClock, run: () => act('task', { type: 'Follow-up', title: 'Schedule a follow-up', suggest: 'Follow-up call' }) },
    { label: 'Presentation', icon: Presentation, run: () => act('task', { type: 'Presentation', title: 'Schedule a presentation', suggest: 'Membership walkthrough' }) },
    { label: 'Visit', icon: Route, run: () => act('task', { type: 'Customer Visit', title: 'Schedule a customer visit', suggest: 'Home visit' }) },
    { label: 'Create task', icon: ClipboardPlus, run: () => act('task', { type: 'Call', title: 'Create task' }) },
    { label: 'Mark priority', icon: Flag, run: () => act('priority') },
    { label: 'Add customer', icon: Plus, run: () => navigate('/customers') },
    { label: 'Payment', icon: Wallet, run: () => navigate('/payment') },
    { label: 'Export', icon: Download, run: exportLeads },
  ];

  const owners = ['Unassigned', ...team.map((t) => t.name.split(' ')[0])];

  const fields = [
    { name: 'name', label: 'Client name', type: 'text', required: true, section: 'Client & enquiry' },
    { name: 'phone', label: 'Phone', type: 'tel', required: true, placeholder: '+91 ', section: 'Client & enquiry' },
    { name: 'email', label: 'Email', type: 'email', section: 'Client & enquiry' },
    { name: 'destination', label: 'Destination', type: 'text', section: 'Client & enquiry' },
    { name: 'trip.hotel', label: 'Hotel or property asked for', type: 'text', placeholder: 'If they named one', section: 'Client & enquiry' },
    { name: 'pax', label: 'Travellers', type: 'number', section: 'Client & enquiry' },
    { name: 'travelDate', label: 'Travel date', type: 'date', section: 'Client & enquiry' },
    { name: 'budget', label: 'Budget (₹)', type: 'number', section: 'Client & enquiry' },
    { name: 'status', label: 'Status', type: 'select', options: enquiryStatuses, section: 'Client & enquiry' },
    { name: 'source', label: 'Source', type: 'select', options: SOURCES, section: 'Client & enquiry' },
    { name: 'campaign', label: 'Campaign (if it came from one)', placeholder: 'e.g. Diwali Goa offer', section: 'Client & enquiry' },
    { name: 'label', label: 'Label', type: 'select', options: LABELS, section: 'Client & enquiry' },
    { name: 'owner', label: 'Assign to', type: 'select', options: owners, section: 'Client & enquiry' },

    // Travel usage: what the desk asks on the first call.
    { name: 'trip.yearlyTrips', label: 'Yearly travel frequency', type: 'select', options: ['', '1', '2', '3', '4', '5 or more'], section: 'Travel usage' },
    { name: 'trip.roomsRequired', label: 'Preferred number of rooms', type: 'number', section: 'Travel usage' },
    { name: 'trip.travelPersons', label: 'Family / group size', type: 'number', section: 'Travel usage' },
    { name: 'trip.lastExpenses', label: 'Last holiday budget (₹)', type: 'number', section: 'Travel usage', help: 'What they spent on their last holiday — the best guide to what they will spend now.' },
    { name: 'trip.nextDestination', label: 'Next holiday destination', type: 'text', placeholder: 'e.g. Kerala, Dubai', section: 'Travel usage' },
    { name: 'trip.nextTripDate', label: 'Expected next trip date', type: 'date', section: 'Travel usage' },

    /*
      Everything the website's customised tour form asks, with the same
      choices, so a lead taken on the phone holds what one from the website
      holds. They were only on the website's leads before, and the desk had
      no way to write them down for a caller.
    */
    { name: 'trip.dateMode', label: 'Dates are', type: 'select', options: ['', ...TRIP.dateModes], section: 'Trip dates' },
    { name: 'trip.duration', label: 'Duration', type: 'select', options: ['', ...TRIP.durations], section: 'Trip dates' },
    { name: 'trip.checkIn', label: 'Check-in', type: 'date', section: 'Trip dates' },
    { name: 'trip.checkOut', label: 'Check-out', type: 'date', section: 'Trip dates' },
    { name: 'trip.adults', label: 'Adults', type: 'number', section: 'Trip dates' },
    { name: 'trip.childAges', label: 'Children’s ages', type: 'text', placeholder: 'e.g. 5, 9', help: 'One age per child, separated by commas', section: 'Trip dates' },
    { name: 'trip.occasion', label: 'Occasion', type: 'select', options: ['', ...TRIP.occasions], section: 'Trip dates' },
    { name: 'trip.pets', label: 'Travelling with pets', type: 'toggle', section: 'Trip dates' },

    { name: 'trip.hotelPreference', label: 'Hotel preference', type: 'select', options: ['', ...TRIP.hotelPreferences], section: 'Stay & meals' },
    { name: 'trip.mealPlan', label: 'Meal plan', type: 'select', options: ['', ...TRIP.mealPlans], section: 'Stay & meals' },
    { name: 'trip.mealType', label: 'Meal type', type: 'select', options: ['', ...TRIP.mealTypes], section: 'Stay & meals' },
    { name: 'trip.extras', label: 'Room requests', type: 'multi', options: TRIP.extras, section: 'Stay & meals' },

    { name: 'trip.transport', label: 'Getting there', type: 'multi', options: TRIP.transport, section: 'Transport' },
    { name: 'trip.pickupFrom', label: 'Pickup from', type: 'select', options: ['', ...TRIP.pickupFrom], section: 'Transport' },
    { name: 'trip.pickupTo', label: 'Pickup to', type: 'select', options: ['', ...TRIP.pickupTo], section: 'Transport' },
    { name: 'trip.dropFrom', label: 'Drop from', type: 'select', options: ['', ...TRIP.dropFrom], section: 'Transport' },
    { name: 'trip.dropTo', label: 'Drop to', type: 'select', options: ['', ...TRIP.dropTo], section: 'Transport' },
    { name: 'trip.returnTransfer', label: 'Return transfer too', type: 'toggle', section: 'Transport' },
    { name: 'trip.sightseeing', label: 'Sightseeing', type: 'textarea', placeholder: 'Places they want to see', full: true, section: 'Transport' },

    { name: 'trip.support', label: 'Support services', type: 'multi', options: TRIP.support, section: 'Support & notes' },
    { name: 'trip.needs', label: 'Special needs', type: 'textarea', placeholder: 'Wheelchair access, dietary needs…', full: true, section: 'Support & notes' },
    { name: 'trip.note', label: 'Anything else they said', type: 'textarea', full: true, section: 'Support & notes' },

    /*
      How they travel. The website's customised tour form fills most of
      this in for itself; these are here because the desk asks the same
      questions on a call, and two of them — how often they travel and
      what they spent last time — the website never asks at all.
    */
  ];

  /**
   * The form writes `trip.rooms` as a flat key; the API wants it nested.
   * Doing it here keeps the form declarative and the adapter honest.
   */
  const nest = (values) => {
    const out = {};
    const trip = {};
    Object.entries(values).forEach(([k, v]) => {
      if (k.startsWith('trip.')) trip[k.slice(5)] = v;
      else out[k] = v;
    });
    // "5, 9" in the box is [5, 9] on the record, and the children are counted from it.
    if (typeof trip.childAges === 'string') {
      trip.childAges = trip.childAges.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 21);
      trip.children = trip.childAges.length;
    }
    return Object.keys(trip).length ? { ...out, trip } : out;
  };

  /** And back the other way, so an open form shows what is already saved. */
  const flatten = (row) => {
    if (!row) return row;
    const out = { ...row };
    Object.entries(row.trip || {}).forEach(([k, v]) => {
      out[`trip.${k}`] = k === 'childAges' && Array.isArray(v) ? v.join(', ') : v ?? '';
    });
    return out;
  };

  const saveEnquiry = (raw) => {
    const values = nest(raw);
    if (editing) update('enquiries', editing.id, values);
    // Today's date, not the fixed one the demo was written on.
    else create('enquiries', { ...values, created: formatDate(new Date()) });
  };

  const makeQuote = (row) => {
    const id = create('quotations', {
      customer: row.name,
      pkg: `${row.destination} package`,
      pax: row.pax,
      amount: row.budget,
      validTill: '30 Sep 2026',
      status: 'Draft',
      source: 'Enquiry',
      owner: row.owner === 'Unassigned' ? 'Sneha' : row.owner,
    });
    update('enquiries', row.id, { status: 'Details sent' }, { silent: true });
    toast(`Quotation ${id} drafted for ${row.name}`);
  };

  /**
   * The things the desk does to a lead without opening it: reach them, read
   * them, take money, write to them. The "⋯" menu keeps the desk's own
   * housekeeping — editing, assigning, deleting — which is a different job.
   */
  const actionsFor = (r) => [
    r.phone && { label: 'Call', icon: Phone, href: `tel:${dialable(digits(r.phone))}`, onClick: () => startCall(r) },
    r.phone && {
      label: 'WhatsApp',
      icon: MessageCircle,
      target: '_blank',
      href: `https://wa.me/${digits(r.phone)}?text=${encodeURIComponent(`Hi ${r.name}, thanks for your ${r.destination} enquiry with Smira Club!`)}`,
    },
    { label: 'Payment', icon: Wallet, onClick: () => navigate('/payment') },
    r.email && {
      label: 'Send email',
      icon: Mail,
      href: `mailto:${r.email}?subject=${encodeURIComponent(`Your ${r.destination || 'Smira Club'} enquiry`)}`,
    },
    { label: 'Edit', icon: Pencil, onClick: () => { setEditing(r); setFormOpen(true); } },
    { label: 'Assign owner', icon: UserCheck, onClick: () => setAssignFor([r.id]) },
    { label: 'Move to folder', icon: FolderInput, onClick: () => setMoveFor([r.id]) },
    // Opens the lead on its Tasks tab with the form ready: what, when, and who does it.
    { label: 'Add task', icon: CalendarClock, onClick: () => { setStartOn('task'); setViewing(r); } },
    { label: 'Create quotation', icon: FileText, onClick: () => makeQuote(r) },
    { label: 'Delete', icon: Trash2, danger: true, onClick: () => setConfirm([r.id]) },
  ];

  const menuFor = (r) => [
    { label: 'Edit', icon: Pencil, onClick: () => { setEditing(r); setFormOpen(true); } },
    { label: 'Assign owner', icon: UserCheck, onClick: () => setAssignFor([r.id]) },
    { label: 'Move to folder', icon: FolderInput, onClick: () => setMoveFor([r.id]) },
    { label: 'Change status', icon: Tag, onClick: () => setStatusFor([r.id]) },
    // Opens the lead on its Tasks tab with the form ready: what, when, and who does it.
    { label: 'Add task', icon: CalendarClock, onClick: () => { setStartOn('task'); setViewing(r); } },
    { label: 'Create quotation', icon: FileText, onClick: () => makeQuote(r) },
    {
      label: 'Send email',
      icon: Mail,
      onClick: () => {
        window.location.href = `mailto:${r.email}?subject=${encodeURIComponent(`Your ${r.destination} trip`)}`;
      },
    },
    { label: 'Delete', icon: Trash2, danger: true, onClick: () => setConfirm([r.id]) },
  ];

  const columns = [
    {
      key: 'name',
      header: 'Client',
      csv: (r) => r.name,
      render: (r) => (
        <div className="flex items-center gap-3">
          <Avatar name={r.name} size="sm" />
          <div className="min-w-0">
            <p className="truncate font-bold text-ink-900">{r.name}</p>
            <p className="truncate text-xs text-ink-500">{r.phone}</p>
          </div>
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <Badge tone={stageTone(r.status)} dot>{r.status}</Badge> },
    {
      key: 'destination',
      header: 'Destination',
      render: (r) => (
        <div>
          <p className="font-semibold text-ink-800">{r.destination}</p>
          <p className="text-xs text-ink-500">{r.pax} pax · {r.travelDate}</p>
        </div>
      ),
    },
    { key: 'budget', header: 'Budget', render: (r) => <span className="font-bold text-ink-900">{inr(r.budget)}</span> },
    {
      key: 'source',
      header: 'Source',
      // The campaign that brought them, under where they came from.
      render: (r) => (
        <span className="block text-ink-600">
          {r.source}
          {r.campaign && <span className="block max-w-[180px] truncate text-[11px] font-semibold text-brand-700" title={r.campaign}>{r.campaign}</span>}
        </span>
      ),
    },
    {
      key: 'owner',
      header: 'Owner',
      render: (r) =>
        r.owner === 'Unassigned' ? (
          <button onClick={() => setAssignFor([r.id])} className="text-xs font-semibold text-orange-600 underline underline-offset-2 hover:text-orange-700">
            Unassigned
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <Avatar name={r.owner} size="sm" />
            <span className="font-semibold text-ink-700">{r.owner}</span>
          </div>
        ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <a href={`tel:${dialable(digits(r.phone))}`} onClick={() => startCall(r)} title="Call" className="icon-btn hover:border-emerald-400 hover:text-emerald-600">
            <Phone size={14} />
          </a>
          <a
            href={`https://wa.me/${digits(r.phone)}?text=${encodeURIComponent(`Hi ${r.name}, thanks for your ${r.destination} enquiry with Smira Club!`)}`}
            target="_blank" rel="noreferrer" title="WhatsApp"
            className="icon-btn hover:border-emerald-400 hover:text-emerald-600"
          >
            <MessageCircle size={14} />
          </a>
          <button onClick={() => makeQuote(r)} title="Create quotation" className="icon-btn hover:border-violet-400 hover:text-violet-600">
            <FileText size={14} />
          </button>
          <RowMenu items={menuFor(r)} />
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Sales & Leads" subtitle={`${rows.length} leads · ${open.length} open · ${unassigned.length} waiting for an owner`}>
        <button className="btn-line" onClick={exportLeads} title="Export"><Download size={16} /> <span className="max-sm:hidden">Export</span></button>
        {can('create') && (
          <>
            <button className="btn-line" onClick={() => setImportOpen(true)} title="Import"><Upload size={16} /> <span className="max-sm:hidden">Import</span></button>
            <button className="btn-action" onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Plus size={16} /> Add lead
            </button>
          </>
        )}
        {can('edit') && (
          <button className="btn-line" onClick={() => setGiveOpen(true)} title="Give a number of leads to one person">
            <UserCheck size={16} /> <span className="max-sm:hidden">Give leads</span>
          </button>
        )}
        {/* On a phone the filters fold away behind this, at the right corner. */}
        <button
          className={`btn-line relative ml-auto lg:hidden ${showFilters ? 'border-brand-500 text-brand-700' : ''}`}
          onClick={() => setShowFilters((v) => !v)}
          title="Filters"
        >
          <SlidersHorizontal size={16} /> Filter
          {activeFilters.length > 0 && (
            <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand-600 px-1 text-[11px] font-bold text-white">
              {activeFilters.length}
            </span>
          )}
        </button>
      </PageHeader>

      {dupeCount > 0 && (
        <p className="-mt-2 mb-3 text-xs text-ink-500">
          {showDupes
            ? `Showing ${dupeCount} duplicate lead(s) with the same phone number. `
            : `${dupeCount} duplicate lead(s) with the same phone number are hidden — one per number is shown. `}
          <button type="button" className="font-bold text-brand-700 underline" onClick={() => setShowDupes((v) => !v)}>
            {showDupes ? 'Hide them' : 'Show them'}
          </button>
        </p>
      )}

      {/* The filters every section below reads from */}
      <div className={`card mb-4 px-4 py-3 ${!showFilters && activeFilters.length === 0 ? 'max-lg:hidden' : ''}`}>
        <div className={`flex flex-wrap items-center gap-2 ${showFilters ? 'max-lg:grid max-lg:grid-cols-2' : 'max-lg:hidden'}`}>
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-700 max-lg:col-span-2">
            <SlidersHorizontal size={15} className="text-ink-400" /> Filters
          </span>
          <select className="input h-9 w-auto py-0 text-sm" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {PERIODS.map((o) => (
              <option key={o} value={o}>{o === 'All' ? 'Any time' : o}</option>
            ))}
          </select>
          <select className="input h-9 w-auto py-0 text-sm" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="All">All consultants</option>
            {[...new Set(all.map((e) => e.owner).filter(Boolean))].map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
          <select className="input h-9 w-auto py-0 text-sm" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="All">All sources</option>
            {SOURCES.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
          <select className="input h-9 w-auto py-0 text-sm" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="All">Any priority</option>
            {['High', 'Medium', 'Low'].map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
          <span className="num ml-auto text-sm text-ink-500 max-lg:col-span-2">
            {rows.length} of {all.length} leads
          </span>
        </div>

        {activeFilters.length > 0 && (
          <div className={`flex flex-wrap items-center gap-1.5 border-ink-900/[0.07] ${showFilters ? 'mt-2.5 border-t pt-2.5' : 'lg:mt-2.5 lg:border-t lg:pt-2.5'}`}>
            {activeFilters.map((f) => (
              <button
                key={f.label}
                onClick={f.clear}
                className="chip border border-brand-200 bg-brand-50 text-brand-700 hover:border-brand-400"
                title="Remove this filter"
              >
                {f.label}
                <X size={12} />
              </button>
            ))}
            <button className="btn-line btn-sm ml-1" onClick={clearAll}>Clear all</button>
          </div>
        )}
      </div>

      {/* Pick a stage, or start something */}
      <section className="card flex flex-wrap items-center gap-3 px-5 py-3.5 max-lg:hidden">
        <h2 className="font-display text-base font-extrabold text-ink-900">Pipeline</h2>

        <MenuButton
          label={stage ? `${stage} · ${rows.filter((e) => e.status === stage).length}` : `All stages · ${rows.length}`}
          icon={Filter}
          value={stage || 'All'}
          width="w-[280px]"
          items={[
            { key: 'All', label: 'All stages', count: rows.length },
            ...enquiryStatuses.map((st) => {
              const list = rows.filter((e) => e.status === st);
              return {
                key: st,
                label: st,
                count: list.length,
                dot: STAGE[st]?.dot || 'bg-ink-400',
                hint: value(list) ? shortInr(value(list)) : null,
              };
            }),
          ]}
          onSelect={(key) => {
            setStage(key === 'All' ? null : key);
            setSection('Leads');
          }}
        />

        <MenuButton
          label="Quick actions"
          icon={Zap}
          variant="action"
          width="w-[250px]"
          items={tiles.filter(Boolean).map((t) => ({ key: t.label, label: t.label, icon: t.icon }))}
          onSelect={(key) => tiles.filter(Boolean).find((t) => t.label === key)?.run()}
        />

        <p className="num ml-auto text-sm text-ink-500">
          {open.length} open · {won.length} won · {inr(value(open))} in play
        </p>
      </section>

      <div className="lg:mt-4">
        <KpiRow
          scroll
          cols={6}
          items={[
            { label: 'Total leads', value: rows.length, hint: `${unassigned.length} unassigned`, icon: Users },
            { label: 'Open pipeline', value: open.length, hint: 'being worked on', icon: Layers, progress: rows.length ? Math.round((open.length / rows.length) * 100) : 0 },
            { label: 'Presentations', value: presented.length, hint: 'sent or scheduled', icon: Presentation, progress: rows.length ? Math.round((presented.length / rows.length) * 100) : 0 },
            { label: 'Won', value: won.length, hint: 'closed as customers', icon: Trophy, progress: rows.length ? Math.round((won.length / rows.length) * 100) : 0, tone: 'text-emerald-600' },
            { label: 'Pipeline value', value: shortInr(value(open)), hint: `${open.length} open leads`, icon: IndianRupee, tone: 'text-brand-700' },
            { label: 'Pending payments', value: shortInr(pending), hint: 'still to collect', icon: Wallet, tone: pending ? 'text-amber-600' : 'text-ink-900' },
          ]}
        />
      </div>

      <SectionTabs
        className="mt-6 max-lg:hidden"
        items={SECTIONS.map((s) => ({ key: s, label: s, count: s === 'Leads' ? listRows.length : null }))}
        value={section}
        onChange={setSection}
      />

      {/* ==================================================================== */}
      {/* Leads                                                                */}
      {/* ==================================================================== */}
      {section === 'Leads' && (
        <>
          {/* While the leads come in, how far along — the list itself changes once, at the end. */}
          {leadsProgress && (
            <div className="card mt-5 flex items-center gap-3 px-4 py-3">
              <Loader2 size={16} className="shrink-0 animate-spin text-brand-600" />
              <p className="text-sm font-semibold text-ink-800">
                Loading leads… {leadsProgress.loaded.toLocaleString('en-IN')} of {leadsProgress.total.toLocaleString('en-IN')}
              </p>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-soft">
                <span
                  className="block h-full rounded-full bg-brand-500 transition-[width]"
                  style={{ width: `${Math.round((leadsProgress.loaded / leadsProgress.total) * 100)}%` }}
                />
              </span>
            </div>
          )}

          {/* Which leads: tap the title to pick a list. */}
          <div className="mt-5">
            <LeadListPicker
              leads={pickerLeads}
              stages={enquiryStatuses}
              current={currentList}
              count={listRows.length}
              onPick={pickList}
              folders={folders}
              onNewFolder={(n) => { addFolder(n); toast(`Folder ${n} created`); }}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input
                className="input pl-10"
                placeholder="Search name, phone, destination or ID…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="seg">
              <button onClick={() => setLayout('cards')} className={`seg-item ${layout === 'cards' ? 'seg-item-on' : ''}`}>
                <LayoutGrid size={13} className="mr-1 inline" /> Cards
              </button>
              <button onClick={() => setLayout('table')} className={`seg-item ${layout === 'table' ? 'seg-item-on' : ''}`}>
                <Rows3 size={13} className="mr-1 inline" /> Table
              </button>
            </div>
          </div>

          {/* Tick the top 10, 20, 50 or 100 of this list in one go, then act
              on them together — ticking a hundred cards one by one is not work. */}
          {listRows.length > 0 && (
            <div ref={cardsTop} className="card mt-3 flex scroll-mt-4 flex-wrap items-center gap-2 px-4 py-2.5">
              <span className="text-xs font-bold uppercase tracking-wide text-ink-500">Select</span>
              {[10, 20, 50, 100].filter((n) => n < listRows.length).map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`btn-line btn-sm ${selected.length === n ? 'ring-2 ring-brand-300' : ''}`}
                  onClick={() => {
                    setSelected(listRows.slice(0, n).map((r) => r.id));
                    // Show them all on one page, so what is ticked is on screen.
                    if (paged.size < n) paged.setSize(n);
                    paged.setPage(1);
                  }}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                className={`btn-line btn-sm ${selected.length === listRows.length ? 'ring-2 ring-brand-300' : ''}`}
                onClick={() => setSelected(listRows.map((r) => r.id))}
              >
                All {listRows.length.toLocaleString('en-IN')}
              </button>

              {selected.length > 0 && (
                <>
                  <p className="num ml-1 text-sm font-bold text-ink-900">{selected.length.toLocaleString('en-IN')} selected</p>
                  <MenuButton
                    label="Bulk actions"
                    icon={Layers}
                    variant="action"
                    width="w-[240px]"
                    items={bulkActions.map((b) => ({ key: b.label, label: b.label, icon: b.icon }))}
                    onSelect={(key) => bulkActions.find((b) => b.label === key)?.run(selected)}
                  />
                  <button className="btn-line btn-sm ml-auto" onClick={() => setSelected([])}>
                    Clear
                  </button>
                </>
              )}
            </div>
          )}

          {layout === 'cards' && (
            <>
            <div className="mt-4 grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
              {paged.pageRows.map((r) => {
                const plan = planOf(r);
                const standing = membershipBadge(plan);
                const chance = Math.round((stageProbability[r.status] || 0) * 100);
                /** What actually happened last, not just when. */
                const last = (r.activities || [])[0];
                return (
                  <article
                    key={r.id}
                    onClick={() => setViewing(r)}
                    className={`card rail ${STAGE[r.status]?.rail || 'before:bg-ink-400'} cursor-pointer p-4 pl-5 transition hover:shadow-raised`}
                  >
                    {/* Who, and where they sit in the pipeline */}
                    <div className="flex items-start gap-3">
                      <button
                        onClick={(e) => { e.stopPropagation(); pick(r.id); }}
                        title="Select this lead"
                        className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-md border transition ${
                          selected.includes(r.id)
                            ? 'border-brand-600 bg-brand-600 text-white'
                            : 'border-ink-900/20 bg-white hover:border-brand-400'
                        }`}
                      >
                        {selected.includes(r.id) && <Check size={13} strokeWidth={3} />}
                      </button>
                      <Avatar name={r.name} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-display text-[15px] font-extrabold leading-tight text-ink-900">
                              {r.name}
                            </p>
                            <p className="num truncate text-xs text-ink-500">{r.id} · {r.phone}</p>
                            {r.email && <p className="truncate text-xs text-ink-400">{r.email}</p>}
                          </div>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Badge tone={stageTone(r.status)} dot>{r.status}</Badge>
                          {/* Member or not, and whether it still runs — the
                              question the desk asks before it quotes. */}
                          <Badge tone={standing.tone}>
                            {standing.member && <Crown size={11} />} {standing.text}
                          </Badge>
                          {r.priority && <Badge tone={priorityTone[r.priority] || 'slate'}>{r.priority}</Badge>}
                          {r.owner === 'Unassigned' && (
                            <button
                              className="chip border border-orange-300 bg-orange-50 text-orange-700"
                              onClick={(e) => { e.stopPropagation(); setAssignFor([r.id]); }}
                            >
                              Unassigned
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* The one line that says what they want */}
                    <p className="mt-3 truncate text-[13px] text-ink-700">
                      <span className="font-bold text-ink-900">{r.destination}</span>
                      {` · ${r.pax} pax · ${r.travelDate || 'dates open'}`}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} /> last contact {r.lastContact || '—'}
                      </span>
                      <span className={r.nextFollowUp ? 'font-semibold text-ink-600' : ''}>
                        next {r.nextFollowUp || 'nothing scheduled'}
                      </span>
                      <span>came in {r.created || '—'}</span>
                    </p>

                    {/* What the last activity actually was. */}
                    <p className="mt-1 truncate text-xs text-ink-500">
                      <span className="font-semibold text-ink-700">Last activity:</span>{' '}
                      {last?.text || 'nothing logged yet'}
                    </p>

                    {/*
                      How this person travels. The booking team has to know
                      the requirement before they can quote it, and until
                      now it was buried in a paragraph of notes.
                    */}
                    {(() => {
                      const t = r.trip || {};
                      const usage = [
                        ['Yearly trips', t.yearlyTrips],
                        ['Rooms', t.roomsRequired],
                        ['Group size', t.travelPersons],
                        ['Last budget', t.lastExpenses ? shortInr(t.lastExpenses) : ''],
                        ['Next destination', t.nextDestination],
                        ['Next trip', t.nextTripDate],
                      ].filter(([, v]) => v || v === 0);
                      if (!usage.length) return null;
                      return (
                        <div className="mt-3 rounded-xl bg-surface-soft px-3 py-2.5">
                          <p className="eyebrow mb-1.5">Travel usage</p>
                          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
                            {usage.map(([label, value]) => (
                              <div key={label} className="min-w-0">
                                <dt className="truncate text-[10px] font-bold uppercase tracking-[0.06em] text-ink-400">
                                  {label}
                                </dt>
                                <dd className="num truncate text-[12px] font-bold text-ink-800">{value}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      );
                    })()}

                    {/* The three facts management reads, and the chance of closing */}
                    <div className="mt-3 flex items-center gap-3 border-t border-ink-900/[0.07] pt-3">
                      <div className="grid min-w-0 flex-1 grid-cols-3 gap-2">
                        <Fact label="Budget" value={r.budget ? shortInr(r.budget) : '—'} tone="text-brand-700" />
                        <Fact label="Source" value={r.campaign ? `${r.source || '—'} · ${r.campaign}` : r.source || '—'} />
                        <Fact label="Owner" value={r.owner === 'Unassigned' ? '—' : r.owner} />
                      </div>
                      <Ring value={chance} />
                    </div>

                    {/*
                      One Actions button, and the stage.

                      Call, WhatsApp, Details, Payment and Send used to sit
                      here as five buttons in a row. On anything narrower
                      than a wide desktop they wrapped onto a second line
                      and pushed Move status — the one thing the desk is on
                      this card to do — below the fold of it.
                    */}
                    <div className="mt-3 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <RowMenu
                        label="Actions"
                        icon={Zap}
                        drop="up"
                        items={actionsFor(r)}
                      />
                      {/* On every lead — a Lost or Won one can be moved back too. */}
                      {can('edit') && (
                        <button className="btn-action btn-sm ml-auto" onClick={() => setStatusFor([r.id])}>
                          <Tag size={13} /> Move status
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
              {listRows.length === 0 && (
                <div className="card border-dashed p-14 text-center text-sm text-ink-500 lg:col-span-2 2xl:col-span-3">
                  No leads match this view.
                </div>
              )}
            </div>
            {/* Pages of 10, 20, 50 or 100 cards, and back to the top on each page. */}
            {paged.needed && (
            <div className="card mt-4 px-4 pb-3">
              <Pagination
                {...paged}
                sizes={[10, 20, 50, 100]}
                setPage={(n) => {
                  paged.setPage(n);
                  cardsTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              />
            </div>
            )}
            </>
          )}

          {layout === 'table' && (
            <div className="mt-4">
              <DataTable
                columns={columns}
                rows={listRows}
                searchKeys={['name', 'phone', 'email', 'destination', 'id']}
                searchPlaceholder="Search by name, phone, email or destination…"
                filters={[
                  { key: 'status', label: 'Status', options: enquiryStatuses },
                  { key: 'source', label: 'Source', options: SOURCES },
                  { key: 'label', label: 'Label', options: LABELS },
                  { key: 'owner', label: 'Owner', options: owners },
                ]}
                exportName="smira-club-enquiries"
                emptyLabel="No enquiries match this view"
                onRowClick={(r) => setViewing(r)}
                bulkActions={[
                  ...bulkActions.map((b) => ({ label: b.label.replace('Bulk ', ''), icon: b.icon, onClick: b.run, danger: b.danger })),
                ]}
              />
            </div>
          )}
        </>
      )}

      {/* The heavier analysis, one section at a time */}
      {section !== 'Leads' && (
        <div className="mt-5">
          <SalesOverview
            view={section}
            rows={rows}
            bookings={bookings}
            invoices={invoices}
            payments={payments}
            team={team}
            signups={memberSignups}
            onPickStatus={openStage}
            onOpen={(lead) => setViewing(lead)}
            actions={quickActions}
          />
        </div>
      )}

      {action && (
        <TeamActions action={action.kind} context={action.context} store={store} onClose={() => setAction(null)} />
      )}

      <FormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={saveEnquiry}
        title={editing ? `Edit ${editing.id}` : 'Add lead'}
        subtitle={editing ? editing.name : 'Capture a new travel enquiry'}
        fields={fields}
        initial={flatten(editing) || { status: 'New', owner: 'Unassigned' }}
        submitLabel={editing ? 'Save changes' : 'Create lead'}
      />

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          remove('enquiries', confirm);
          setSelected([]);
        }}
        title={confirm?.length > 1 ? `Delete ${confirm.length.toLocaleString('en-IN')} leads?` : 'Delete this lead?'}
        message={`This removes ${(confirm?.length || 0).toLocaleString('en-IN')} lead${confirm?.length === 1 ? '' : 's'} from Sales & Leads for good, with their activity. This cannot be undone — export them first if you may need them again.`}
        confirmLabel={confirm?.length > 1 ? `Delete ${confirm.length.toLocaleString('en-IN')} leads` : 'Delete lead'}
      />

      {/* Assign owner: to one person, or shared between several */}
      <Modal
        open={Boolean(assignFor)}
        onClose={() => setAssignFor(null)}
        title="Assign owner"
        subtitle={`${assignFor?.length || 0} lead(s) selected`}
        size="md"
      >
        {(assignFor?.length || 0) > 1 && (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-soft p-1">
            {[['one', 'One person'], ['share', 'Share between team']].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAssignMode(key)}
                className={`rounded-lg py-2 text-sm font-bold transition ${assignMode === key ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-500'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {assignMode === 'share' && (assignFor?.length || 0) > 1 ? (
          <ShareLeads
            ids={assignFor}
            people={owners.filter((o) => o !== 'Unassigned')}
            onShare={(given) => {
              const parts = Object.entries(given).filter(([, list]) => list.length);
              parts.forEach(([o, list]) => updateMany('enquiries', list, { owner: o }, `${list.length} lead(s) to ${o}`));
              toast(`Shared: ${parts.map(([o, list]) => `${o} ${list.length}`).join(', ')}`);
              setAssignFor(null);
              setSelected([]);
            }}
          />
        ) : (
        <div className="space-y-2">
          {owners.map((o) => (
            <button
              key={o}
              onClick={() => {
                updateMany('enquiries', assignFor, { owner: o }, `Assigned to ${o}`);
                setAssignFor(null);
                setSelected([]);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-ink-900/10 px-4 py-3 text-left transition hover:border-brand-400 hover:bg-brand-50"
            >
              <Avatar name={o} size="sm" />
              <span className="font-semibold text-ink-800">{o}</span>
            </button>
          ))}
        </div>
        )}
      </Modal>

      <GiveLeads
        open={giveOpen}
        onClose={() => setGiveOpen(false)}
        people={owners.filter((o) => o !== 'Unassigned')}
        all={all}
        onScreen={rows}
        stages={enquiryStatuses}
        onGive={(who, ids) => {
          updateMany('enquiries', ids, { owner: who }, `${ids.length.toLocaleString('en-IN')} lead(s) given to ${who}`);
          setGiveOpen(false);
        }}
      />

      <MoveToFolder
        open={Boolean(moveFor)}
        count={moveFor?.length || 0}
        folders={folders}
        from={tag}
        onCreate={addFolder}
        onMove={(f) => fileLeads(moveFor, f, tag)}
        onRemove={() => fileLeads(moveFor, null, tag)}
        onClose={() => setMoveFor(null)}
      />

      {/* Change status */}
      <Modal
        open={Boolean(statusFor)}
        onClose={() => setStatusFor(null)}
        title="Move status"
        subtitle={`${statusFor?.length || 0} lead(s) selected`}
        size="sm"
      >
        <div className="space-y-2">
          {enquiryStatuses.map((s) => (
            <button
              key={s}
              onClick={() => {
                updateMany('enquiries', statusFor, { status: s }, `Moved to ${s}`);
                setStatusFor(null);
                setSelected([]);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-ink-900/10 px-4 py-3 text-left transition hover:border-brand-400 hover:bg-brand-50"
            >
              <Badge tone={stageTone(s)} dot>{s}</Badge>
            </button>
          ))}
        </div>
        <button
          className="btn-line btn-sm mt-4 w-full justify-center"
          onClick={() => { setStatusFor(null); setEditStages(true); }}
        >
          <Settings2 size={14} /> Customize statuses
        </button>
        <button
          className="mt-2 flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
          onClick={() => { setStatusFor(null); navigate('/automation'); }}
        >
          <Zap size={13} /> What happens automatically after a status change
        </button>
      </Modal>

      <LeadStagesEditor
        open={editStages}
        onClose={() => setEditStages(false)}
        stages={enquiryStatuses}
        leads={enquiries}
      />

      {/* Bulk change source */}
      <Modal
        open={Boolean(sourceFor)}
        onClose={() => setSourceFor(null)}
        title="Change source"
        subtitle={`${sourceFor?.length || 0} lead(s) selected`}
        size="sm"
      >
        <div className="space-y-2">
          {SOURCES.map((src) => (
            <button
              key={src}
              onClick={() => {
                updateMany('enquiries', sourceFor, { source: src }, `Source set to ${src}`);
                setSourceFor(null);
                setSelected([]);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-ink-900/10 px-4 py-3 text-left transition hover:border-brand-400 hover:bg-brand-50"
            >
              <span className="font-semibold text-ink-800">{src}</span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Bulk follow-up */}
      <Modal
        open={Boolean(followUpFor)}
        onClose={() => setFollowUpFor(null)}
        title="Schedule a follow-up"
        subtitle={`${followUpFor?.length || 0} lead(s) selected`}
        size="sm"
        footer={
          <div className="flex items-center gap-2">
            <button
              className="btn-action"
              disabled={!draft.trim()}
              onClick={() => {
                // A date the server cannot store would only be kept on this
                // screen, so say so rather than pretend it saved.
                if (!when(draft.trim())) {
                  toast('Use a date like "Tomorrow 11:00 am", "In 3 days" or "18 Sep 2026"', 'danger');
                  return;
                }
                updateMany('enquiries', followUpFor, { nextFollowUp: draft.trim() }, `Follow-up set for ${followUpFor.length} lead(s)`);
                setFollowUpFor(null);
                setSelected([]);
              }}
            >
              Set follow-up
            </button>
            <button className="btn-line" onClick={() => setFollowUpFor(null)}>Cancel</button>
          </div>
        }
      >
        <label className="label">When</label>
        <input
          className="input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Tomorrow 11:00 am"
        />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {['Today 4:00 pm', 'Tomorrow 11:00 am', 'In 3 days', 'Next week'].map((w) => (
            <button key={w} className="btn-line btn-sm" onClick={() => setDraft(w)}>{w}</button>
          ))}
        </div>
      </Modal>

      {/* Bulk WhatsApp */}
      <Modal
        open={Boolean(waFor)}
        onClose={() => setWaFor(null)}
        title="Send WhatsApp"
        subtitle={`${waFor?.length || 0} lead(s) selected`}
        size="md"
        footer={
          <div className="flex items-center gap-2">
            <button
              className="btn-action"
              disabled={!draft.trim()}
              onClick={async () => {
                const ids = new Set(waFor);
                const chosen = enquiries.filter((e) => ids.has(e.id) && e.phone);
                const text = draft.trim();
                /*
                 * From the linked number (WhatsApp → Connect number), one by
                 * one on the server. Not linked: the first chat opens in
                 * WhatsApp instead, as before.
                 */
                try {
                  await api.post('/whatsapp/gateway/send-many', {
                    recipients: chosen.map((e) => ({ phone: e.phone, name: e.name })),
                    text,
                  });
                  updateMany('enquiries', waFor, { lastContact: 'just now' }, `Sending WhatsApp to ${chosen.length} lead(s) — a few seconds apart`);
                } catch (err) {
                  const first = chosen[0];
                  if (first) window.open(`https://wa.me/${digits(first.phone)}?text=${encodeURIComponent(text)}`, '_blank');
                  toast(`${err.message || 'WhatsApp is not connected'} — opened the first chat in WhatsApp instead`, 'danger');
                }
                setWaFor(null);
                setSelected([]);
              }}
            >
              Send
            </button>
            <button className="btn-line" onClick={() => setWaFor(null)}>Cancel</button>
          </div>
        }
      >
        <label className="label">Message</label>
        <textarea
          className="input min-h-[110px]"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Hi, thanks for your enquiry with Smira Club…"
        />
        <p className="mt-2 text-xs text-ink-500">
          Goes out from the WhatsApp number linked under WhatsApp → Connect number, one message every few seconds.
          Write <b>{'{name}'}</b> to put each person's first name in.
        </p>
      </Modal>

      {/* Import: a CSV, name and phone required, every other column kept. */}
      <LeadImport
        open={importOpen}
        onClose={() => setImportOpen(false)}
        existing={enquiries}
        folders={folders}
        folder={tag}
        onNewFolder={addFolder}
      />

      <LeadDetails
        // From all leads, not the filtered list: a lead moved out of the
        // status being viewed must still show its new status here.
        lead={viewing && (enquiries.find((r) => r.id === viewing.id) || rows.find((r) => r.id === viewing.id) || viewing)}
        list={rows}
        startOn={startOn}
        onClose={() => { setViewing(null); setStartOn(''); }}
        onJump={(step) => {
          const i = rows.findIndex((r) => r.id === viewing.id);
          const next = rows[i + step];
          if (next) { setStartOn(''); setViewing(next); }
        }}
        onEdit={(lead) => {
          // The form opens over the lead. Closing the lead first took a
          // Back step, and that Back closed the form as soon as it opened.
          setEditing(lead);
          setFormOpen(true);
        }}
      />
    </>
  );
}
