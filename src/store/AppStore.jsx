import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as seed from '../data/mockData.js';
import * as extra from '../data/modulesData.js';
import * as support from '../data/supportData.js';
import * as partnerSeed from '../data/partnersData.js';
import * as usersSeed from '../data/usersData.js';
import * as waSeed from '../data/whatsappData.js';
import * as autoSeed from '../data/automationData.js';
import * as inventorySeed from '../data/inventoryData.js';
import { api, isLive, getToken, setToken } from '../lib/api.js';
import { readLeads, writeLeads, clearLeads } from '../lib/leadCache.js';
import { ADAPTERS, LIVE_COLLECTIONS, fromApi, toApi, pathFor, fallbackPathFor } from '../lib/adapters.js';
import { canDo, COLLECTION_MODULE } from '../lib/access.js';
import * as reportsSeed from '../data/reportsData.js';

/**
 * Why the server said no, in words somebody can act on.
 *
 * "Some fields are not right" on its own told the desk nothing — the row
 * disappeared and nobody knew which field. The server sends the list, so say it.
 */
function whyNot(err, fallback) {
  const fields = (err?.details || []).map((d) => d.message).filter(Boolean);
  if (fields.length) return `${err.message || fallback}: ${fields.join(', ')}`;
  return err?.message || fallback;
}

/**
 * Single client-side store for the whole panel.
 *
 * Every screen reads and writes through here, so buttons genuinely mutate
 * state instead of being decorative. State is mirrored into localStorage so a
 * demo survives a page refresh, and `resetDemo()` puts the seed data back.
 */

// Bump whenever the seed changes shape or size, so a saved snapshot cannot
// keep showing records the demo no longer has.
// v40: homeBanners is a new collection, so a v39 snapshot has no key for
// it and the Homepage view would list nothing until a hard reload.
// v39: homeOffers is a new collection, so a v38 snapshot has no key for
// it and the Homepage view reads undefined.
// v38: the blog is live, so the two invented posts in the seed are gone;
// a saved v37 snapshot would keep showing them on the new Blog page.
// v37: the offers, rewards, revenue and automation seeds were removed, so
// a snapshot saved before that holds rows in a shape those pages no longer
// read. Bumping the key drops it rather than crashing on it.
const KEY = 'smira-club-admin:v40';
// Session lives under its own key so "Reset demo data" never signs the user out.
const AUTH_KEY = 'smira-club-admin:auth';

const PREFIX = {
  enquiries: 'ENQ',
  bookings: 'BKG',
  packages: 'PKG',
  customers: 'CUS',
  tasks: 'TSK',
  quotations: 'QUO',
  invoices: 'INV',
  payments: 'PAY',
  suppliers: 'SUP',
  campaigns: 'CMP',
  team: 'USR',
  memberships: 'MEM',
  memberSignups: 'MSU',
  rewardGrants: 'RWD',
  tickets: 'TCK',
  schedules: 'RPT',
  inventory: 'INV',
  partners: 'PTR',
  lifestyle: 'LIF',
  automations: 'AUT',
  notificationRules: 'NTF',
  offers: 'OFR',
  homeOffers: 'HOF',
  roles: 'ROL',
  referrals: 'REF',
  forms: 'FRM',
  blogs: 'BLG',
  banners: 'BNR',
  seoPages: 'SEO',
  apiKeys: 'API',
  activities: 'ACT',
  approvals: 'APR',
  conversations: 'CHT',
  botFlows: 'FLW',
};

export const SINGULAR = {
  enquiries: 'Enquiry',
  bookings: 'Booking',
  packages: 'Package',
  customers: 'Customer',
  tasks: 'Task',
  quotations: 'Quotation',
  invoices: 'Invoice',
  payments: 'Payment',
  suppliers: 'Supplier',
  campaigns: 'Campaign',
  team: 'Team member',
  memberships: 'Membership plan',
  memberSignups: 'Membership signup',
  rewardGrants: 'Reward',
  tickets: 'Ticket',
  schedules: 'Scheduled report',
  inventory: 'Inventory item',
  partners: 'Partner',
  lifestyle: 'Add-on',
  automations: 'Automation',
  notificationRules: 'Notification rule',
  offers: 'Offer',
  homeOffers: 'Homepage offer',
  roles: 'Role',
  referrals: 'Referral',
  forms: 'Form',
  blogs: 'Post',
  banners: 'Banner',
  seoPages: 'SEO entry',
  apiKeys: 'API key',
  activities: 'Activity',
  approvals: 'Approval request',
  conversations: 'Conversation',
  botFlows: 'Chatbot journey',
};

const seedState = () => ({
  enquiries: seed.enquiries,
  bookings: seed.bookings,
  packages: seed.packages,
  customers: seed.customers,
  tasks: seed.tasks,
  quotations: seed.quotations,
  invoices: seed.invoices,
  payments: seed.payments,
  suppliers: seed.suppliers,
  campaigns: seed.campaigns,
  team: seed.team,
  memberships: seed.memberships,
  memberSignups: seed.memberSignups,
  rewardGrants: seed.rewardGrants,
  tickets: support.tickets,
  schedules: reportsSeed.scheduledReports,
  inventory: inventorySeed.inventory,
  partners: partnerSeed.partners,
  lifestyle: extra.lifestyle,
  // The seeded rules went when the automation seed did; the page reads
  // whatever the API holds.
  automations: [],
  notificationRules: extra.notificationRules,
  offers: extra.offers,
  // The Grab Offers strip is live; the website keeps its own cards for
  // when the desk has arranged none.
  homeOffers: [],
  roles: usersSeed.roles,
  approvals: usersSeed.pendingApprovals,
  conversations: waSeed.conversations,
  botFlows: waSeed.botFlows,
  referrals: extra.referrals,
  forms: extra.forms,
  blogs: extra.blogs,
  banners: extra.banners,
  seoPages: extra.seoPages,
  apiKeys: extra.apiKeys,
  activities: extra.activities,
  settings: {
    membership: { autoQuote: true, validityDays: 7 },
    agency: {
      name: 'Smira Club Pvt. Ltd.',
      email: 'hello@smiraclub.com',
      phone: '+91 98337 33477',
      gstin: '27AABCV1234M1ZQ',
      licence: 'IATA-14-3-9981',
      currency: 'INR — Indian Rupee',
      address: '304, Pinnacle Business Park, Andheri East, Mumbai 400093, Maharashtra',
    },
    notifications: {
      newEnquiry: true,
      payment: true,
      departure: true,
      digest: false,
      marketing: false,
    },
    integrations: {
      'WhatsApp Business API': true,
      Razorpay: true,
      'Amadeus GDS': false,
      'Google Calendar': false,
      Tally: true,
    },
    security: { twoFactor: true, restrictExport: true, sessionTimeout: false },
  },
});

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return seedState();
    const saved = JSON.parse(raw);
    const base = seedState();
    // Signed in to the real server: an old copy of the leads (often partial,
    // since tens of thousands do not fit in the browser) is never shown —
    // the real list loads instead.
    if (isLive && getToken()) saved.enquiries = [];
    // Shallow merge so newly added collections still appear for old snapshots.
    return { ...base, ...saved, settings: { ...base.settings, ...(saved.settings || {}) } };
  } catch {
    return seedState();
  }
}

function loadAuth() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY)) || null;
  } catch {
    return null;
  }
}

/** Keeps only the digits of a phone number so "+91 98200 11223" === "9820011223". */
export const phoneDigits = (v = '') => String(v).replace(/\D/g, '').slice(-10);

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [db, setDb] = useState(load);

  /**
   * The latest data, readable synchronously. A write reads the record it is
   * about to change from here rather than from inside a state updater, which
   * React may run later than the line that needs the answer.
   */
  const dbRef = useRef(db);
  dbRef.current = db;

  /** What the adapters need to turn a name on screen into an id on the server. */
  const lookups = () => ({
    team: dbRef.current.team || [],
    customers: dbRef.current.customers || [],
    memberships: dbRef.current.memberships || [],
    enquiries: dbRef.current.enquiries || [],
    partners: dbRef.current.partners || [],
    roles: dbRef.current.roles || [],
  });
  const [toasts, setToasts] = useState([]);

  /**
   * What was just saved, for the dialog that says so.
   *
   * Separate from the toasts: a toast is a note you may read, this is a
   * confirmation somebody has to dismiss, which is what the desk asked
   * for after adding a partner and not being sure it had worked.
   */
  const [saved, setSaved] = useState(null);
  const [owner, setOwner] = useState('All team members');
  const [range, setRange] = useState('Last 7 days');
  const [auth, setAuth] = useState(loadAuth);
  // Whose copy of the leads this browser keeps (each person sees their own).
  const leadsKey = useRef('');
  leadsKey.current = `leads:${auth?.id || auth?._id || auth?.phone || auth?.email || 'me'}`;
  /** Live once a server is configured and somebody is signed in to it. */
  const [live, setLive] = useState(() => isLive && Boolean(getToken()));
  const [loading, setLoading] = useState(false);
  /** Leads loading in pages: { loaded, total } until every page is in. */
  const [leadsProgress, setLeadsProgress] = useState(null);
  const [apiError, setApiError] = useState(null);
  const issued = useRef(new Set());
  const leadsInFlight = useRef(false);
  /*
   * Lead changes made on this screen, by lead id, with when. The full leads
   * reload takes a while (tens of thousands, in pages); a status changed
   * while it ran was overwritten by the older copy when it finished, so the
   * change looked as though it had not happened. These are laid back on top.
   */
  const leadEdits = useRef(new Map());
  const noteLeadEdit = (id, patch) => {
    const was = leadEdits.current.get(id);
    leadEdits.current.set(id, { patch: { ...(was?.patch || {}), ...patch }, at: Date.now() });
  };

  /*
   * The same protection for every other list (tasks, bookings, members…).
   * The background refresh runs every 15 seconds; one that left before a
   * save reached the server came back with the old list and wiped the new
   * task or put the old value back — so people pressed Save three or four
   * times. Changes and new rows made since a refresh left are laid back on
   * top, and only the most recently started refresh of a list is applied.
   */
  const localEdits = useRef({}); // collection -> Map(id -> { at, patch })
  const localCreates = useRef({}); // collection -> Map(id -> { at, row })
  const pullStarted = useRef({}); // collection -> time the newest refresh left
  const mapFor = (store, name) => (store.current[name] = store.current[name] || new Map());
  const noteEdit = (name, id, patch) => {
    const m = mapFor(localEdits, name);
    const was = m.get(id);
    m.set(id, { patch: { ...(was?.patch || {}), ...patch }, at: Date.now() });
  };
  const noteCreate = (name, row) => mapFor(localCreates, name).set(row.id, { at: Date.now(), row });
  const forgetCreate = (name, id) => mapFor(localCreates, name).delete(id);
  const withLocal = (name, rows, startedAt) => {
    const since = startedAt - 10000;
    const edits = mapFor(localEdits, name);
    const creates = mapFor(localCreates, name);
    for (const [id, e] of edits) if (e.at < since) edits.delete(id);
    for (const [id, c] of creates) if (c.at < since) creates.delete(id);
    const merged = rows.map((r) => {
      const e = edits.get(r.id);
      return e ? { ...r, ...e.patch } : r;
    });
    const missing = [...creates.values()]
      .map((c) => c.row)
      .filter((row) => !merged.some((r) => r.id === row.id || (row._id && r._id === row._id)));
    return [...missing, ...merged];
  };

  useEffect(() => {
    try {
      // The leads are left out when live: tens of thousands do not fit, and
      // writing them on every change made the whole panel lag.
      localStorage.setItem(KEY, JSON.stringify(live ? { ...db, enquiries: [] } : db));
    } catch {
      /* storage full or blocked — the demo still works in memory */
    }
  }, [db, live]);

  useEffect(() => {
    try {
      if (auth) localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
      else localStorage.removeItem(AUTH_KEY);
    } catch {
      /* storage blocked — session simply lasts until refresh */
    }
  }, [auth]);

  /**
   * Fills the store from the API. Each collection is adapted into the shape
   * the screens already read, so nothing downstream has to know where the
   * data came from. A collection that fails keeps its seed rows rather than
   * emptying a page.
   */
  const pull = useCallback(async (only) => {
    if (!isLive || !getToken()) return;
    // One collection, a few (a quiet background refresh), or all of them.
    // The leads take a while; a second load of them while one is running
    // only piles requests up until nothing else can get through.
    const wanted = (Array.isArray(only) ? only : only ? [only] : LIVE_COLLECTIONS).filter(
      (n) => n !== 'enquiries' || !leadsInFlight.current
    );
    if (!wanted.length) return {};
    if (wanted.includes('enquiries')) leadsInFlight.current = true;
    if (!only) setLoading(true);

    const results = await Promise.allSettled(
      wanted.map(async (name) => {
        // Leads run to tens of thousands: one request for all of them took
        // minutes and the server gave up, so the screen showed nothing (or
        // an old copy). They come in pages, a few at a time, and fill in.
        if (name === 'enquiries') {
          const PAGE = 2000;
          const startedAt = Date.now();
          leadsSyncedAt.current = startedAt;
          // While pages arrive, the list on screen only ever grows: a reload
          // must not drop 33,000 leads back to the first 2,000 for a minute.
          // The list changes once, when every page is in — no 2,000 → 10,000
          // → 33,000 flicker; the page shows how far along it is meanwhile.
          const first = await api.list(pathFor(name), `?limit=${PAGE}&page=1`);
          let rows = (first.rows || []).map((doc) => fromApi(name, doc));
          const total = first.total || rows.length;
          const grow = (sofar) => setLeadsProgress(sofar.length < total ? { loaded: sofar.length, total } : null);
          grow(rows);
          // Nothing on screen yet (first visit): show the leads as they come
          // rather than an empty page for a minute.
          const empty = !(dbRef.current.enquiries || []).length;
          if (empty) setDb((prev) => ({ ...prev, [name]: rows }));
          const pages = first.pages || 1;
          // Two pages at a time: four at once filled every connection the
          // browser has, and a task being saved waited behind them.
          for (let p = 2; p <= pages; p += 2) {
            const batch = await Promise.all(
              [p, p + 1]
                .filter((n) => n <= pages)
                .map((n) => api.list(pathFor(name), `?limit=${PAGE}&page=${n}`))
            );
            rows = rows.concat(...batch.map((r) => (r.rows || []).map((doc) => fromApi(name, doc))));
            grow(rows);
            if (empty) setDb((prev) => ({ ...prev, [name]: rows }));
          }
          // Every page is in: this is the list now, deletions included —
          // with any change made here since the reload began laid on top.
          const all = rows.map((r) => {
            const e = leadEdits.current.get(r.id);
            return e && e.at >= startedAt - 10000 ? { ...r, ...e.patch } : r;
          });
          for (const [id, e] of leadEdits.current) if (e.at < startedAt - 10000) leadEdits.current.delete(id);
          setDb((prev) => ({ ...prev, [name]: all }));
          setLeadsProgress(null);
          writeLeads(leadsKey.current, all, startedAt);
          return [name, all];
        }

        const startedAt = Date.now();
        pullStarted.current[name] = startedAt;
        let res;
        try {
          res = await api.list(pathFor(name));
        } catch (err) {
          // Closed to this role, but there may be a lesser view of it.
          const fallback = fallbackPathFor(name);
          if (err.status === 403 && fallback) res = await api.list(fallback);
          else throw err;
        }
        // A newer refresh of this list has left since: let that one win.
        if ((pullStarted.current[name] || 0) > startedAt) return [name, null];
        const rows = withLocal(name, (res.rows || res.data || []).map((doc) => fromApi(name, doc)), startedAt);
        // On screen as soon as it is here: tens of thousands of leads take a
        // while, and the team, members and the rest should not wait for them.
        setDb((prev) => ({ ...prev, [name]: rows }));
        return [name, rows];
      })
    );
    // Done, or failed part-way: either way nothing is loading any more.
    if (wanted.includes('enquiries')) {
      leadsInFlight.current = false;
      setLeadsProgress(null);
    }

    const next = {};
    const failed = [];
    results.forEach((r, i) => {
      const name = wanted[i];
      if (r.status === 'fulfilled') {
        if (r.value[1]) next[name] = r.value[1];
        return;
      }
      // Forbidden is an answer, not a failure: this role cannot open that
      // module, so the screen shows nothing rather than seed rows pretending
      // to be real.
      if (r.reason?.status === 403) next[name] = [];
      else failed.push(name);
    });

    if (Object.keys(next).length) setDb((prev) => ({ ...prev, ...next }));
    if (!only) setLoading(false);
    setApiError(failed.length ? `Could not load: ${failed.join(', ')}` : null);
    return next;
  }, []);

  /*
   * Only what changed.
   *
   * The panel used to re-download every busy list every 15 seconds, all
   * 35,000 leads every two minutes, and everything again each time the
   * window got focus. Now it asks the server, cheaply, which lists changed
   * (a count and the newest change per list) and fetches just those; the
   * leads fetch only the leads changed since last time.
   */
  const versions = useRef({}); // path -> "count:newest"
  const leadsSyncedAt = useRef(0);
  const askVersions = useCallback(async (names) => {
    const paths = [...new Set(names.map((n) => pathFor(n)).filter(Boolean))];
    if (!paths.length) return null;
    try {
      const res = await api.get(`/sync/versions?paths=${encodeURIComponent(paths.join(','))}`);
      return res?.data || null;
    } catch {
      return null; // an older server: fall back to fetching
    }
  }, []);

  /** Leads changed since the last look, laid over the list (no full reload). */
  const pullLeadsSince = useCallback(async () => {
    if (!leadsSyncedAt.current || leadsInFlight.current) return pull('enquiries');
    const since = new Date(leadsSyncedAt.current - 60000).toISOString();
    const startedAt = Date.now();
    try {
      const res = await api.list(pathFor('enquiries'), `?limit=all&updatedAt[gte]=${encodeURIComponent(since)}`);
      const fresh = (res.rows || []).map((doc) => fromApi('enquiries', doc));
      leadsSyncedAt.current = startedAt;
      if (!fresh.length) return undefined;
      const byId = new Map(fresh.map((r) => [String(r._id), r]));
      setDb((d) => {
        const seen = new Set();
        const kept = d.enquiries.map((r) => {
          const f = r._id && byId.get(String(r._id));
          if (!f) return r;
          seen.add(String(r._id));
          const e = leadEdits.current.get(f.id);
          return e && e.at >= startedAt - 10000 ? { ...f, ...e.patch } : f;
        });
        const added = fresh.filter((r) => !seen.has(String(r._id)));
        return { ...d, enquiries: [...added, ...kept] };
      });
    } catch {
      /* next time */
    }
    return undefined;
  }, [pull]);

  /** Fetch the named lists, but only those the server says have changed. */
  const pullChanged = useCallback(async (names) => {
    const v = await askVersions(names);
    if (!v) return pull(names.filter((n) => n !== 'enquiries'));
    const changed = [];
    let leadsChanged = false;
    let leadsShrank = false;
    for (const n of names) {
      const path = pathFor(n);
      const now = v[path];
      if (now === undefined) {
        if (n !== 'enquiries') changed.push(n); // not tracked: fetch as before
        continue;
      }
      const was = versions.current[path];
      versions.current[path] = now;
      if (was === now) continue;
      if (n === 'enquiries') {
        leadsChanged = true;
        leadsShrank = was !== undefined && Number(now.split(':')[0]) < Number(was.split(':')[0]);
      } else changed.push(n);
    }
    if (changed.length) pull(changed);
    if (leadsChanged) {
      if (leadsShrank) pull('enquiries'); // some were deleted: the whole list once
      else pullLeadsSince();
    }
    return undefined;
  }, [askVersions, pull, pullLeadsSince]);

  // Sign in, refresh, or arrive with a token already in hand: everything once,
  // with the server's versions noted first so nothing in between is missed.
  useEffect(() => {
    if (!live) return;
    (async () => {
      const [v, kept] = await Promise.all([askVersions(LIVE_COLLECTIONS), readLeads(leadsKey.current)]);
      if (v) versions.current = { ...v };
      if (!kept || !kept.rows.length) {
        leadsSyncedAt.current = Date.now();
        pull();
        return;
      }
      // The leads this browser already has, on screen at once; then only the
      // leads changed since they were kept. Everything else loads as before.
      setDb((d) => ({ ...d, enquiries: kept.rows }));
      leadsSyncedAt.current = kept.at;
      pull(LIVE_COLLECTIONS.filter((n) => n !== 'enquiries'));
      await pullLeadsSince();
      // Some deleted elsewhere (the server has fewer): the full list once,
      // in the background — the kept copy stays on screen meanwhile.
      const serverCount = Number(String(v?.[pathFor('enquiries')] || '').split(':')[0]);
      if (serverCount && serverCount < (dbRef.current.enquiries || []).length) pull('enquiries');
    })();
  }, [live, pull, askVersions, pullLeadsSince]);

  // The kept copy follows the list (a few seconds after it settles).
  useEffect(() => {
    if (!live || !db.enquiries.length || leadsInFlight.current) return undefined;
    const t = setTimeout(() => {
      if (!leadsInFlight.current) writeLeads(leadsKey.current, dbRef.current.enquiries, leadsSyncedAt.current || Date.now());
    }, 5000);
    return () => clearTimeout(t);
  }, [live, db.enquiries]);

  /**
   * Keep up with what happens elsewhere — a booking made on the website, a
   * partner accepting, a colleague changing a status — without a reload:
   * the busy lists are checked every 15 seconds, the leads every minute,
   * everything when the tab comes back — and only changed lists download.
   */
  useEffect(() => {
    if (!live) return undefined;
    const BUSY = ['bookings', 'memberSignups', 'customers', 'partners', 'tickets', 'tasks', 'team', 'conversations'];
    let ticks = 0;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      ticks += 1;
      pullChanged(ticks % 4 === 0 ? [...BUSY, 'enquiries'] : BUSY);
    };
    let lastBack = 0;
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      // Focus and visibility fire together, and focus fires on every click
      // back into the window: once a minute at most.
      if (Date.now() - lastBack < 60000) return;
      lastBack = Date.now();
      pullChanged(LIVE_COLLECTIONS);
    };
    const timer = setInterval(tick, 15000);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [live, pullChanged]);

  // The API says the token is no longer good.
  useEffect(() => {
    const dropped = () => {
      setLive(false);
      setAuth(null);
    };
    window.addEventListener('smira:signed-out', dropped);
    return () => window.removeEventListener('smira:signed-out', dropped);
  }, []);

  const toast = useCallback((message, tone = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const nextId = useCallback(
    (collection) => {
      const rows = db[collection] || [];
      let max = rows.reduce((m, r) => {
        const n = Number(String(r.id).split('-')[1]);
        return Number.isFinite(n) && n > m ? n : m;
      }, 1000);
      // `db` is one render behind when several records are created in the same
      // tick (bulk actions), so remember what was handed out and skip past it.
      let id = `${PREFIX[collection] || 'REC'}-${max + 1}`;
      while (issued.current.has(id)) {
        max += 1;
        id = `${PREFIX[collection] || 'REC'}-${max + 1}`;
      }
      issued.current.add(id);
      return id;
    },
    [db]
  );

  const clearSaved = useCallback(() => setSaved(null), []);

  /**
   * Say it was saved.
   *
   * `code` is whatever the record is called once the server has made
   * one — PRT-012 rather than the placeholder the browser invented
   * while it waited.
   */
  const showSaved = useCallback((title, detail, code) => {
    setSaved({ title, detail, code });
  }, []);

  /*
   * The role's View / Add / Edit / Delete, page by page. A button the role
   * may not use is hidden; this is the backstop for any that is not, so the
   * screen never shows a change the server is about to refuse.
   */
  const authRef = useRef(auth);
  authRef.current = auth;
  const denied = useCallback((collection, action) => {
    const module = COLLECTION_MODULE[collection];
    if (!module || canDo(authRef.current, module, action)) return false;
    const words = { create: 'add', edit: 'edit', delete: 'delete' };
    toast(`Your role cannot ${words[action] || action} here. Ask an admin to allow it in Users & Roles.`, 'danger');
    return true;
  }, [toast]);

  const create = useCallback(
    (collection, item, { silent = false } = {}) => {
      if (denied(collection, 'create')) return null;
      const id = item.id || nextId(collection);

      // Show it straight away, then let the server confirm the real record.
      // A password goes to the server only, never into a row on screen.
      const { password: _password, ...shown } = item;
      setDb((d) => ({ ...d, [collection]: [{ ...shown, id }, ...d[collection]] }));
      if (collection !== 'enquiries') noteCreate(collection, { ...shown, id });
      if (!silent) toast(`${SINGULAR[collection]} ${id} created`);

      const what = SINGULAR[collection] || 'Record';
      // Nothing to wait for when the panel is on its own data.
      if (!silent && !(live && ADAPTERS[collection])) {
        showSaved(`${what} created`, item.name || undefined, id);
      }

      if (live && ADAPTERS[collection]) {
        api
          .post(pathFor(collection), toApi(collection, item, lookups()))
          .then((res) => {
            const row = fromApi(collection, res.data);
            if (collection !== 'enquiries') {
              forgetCreate(collection, id);
              noteCreate(collection, row);
            }
            setDb((d) => ({
              ...d,
              [collection]: d[collection].map((r) => (r.id === id ? row : r)),
            }));
            // Now it exists, and the code is the server's.
            if (!silent) showSaved(`${what} created`, row.name || item.name || undefined, row.id || id);
          })
          .catch((err) => {
            // Put the optimistic row back where it came from.
            forgetCreate(collection, id);
            setDb((d) => ({ ...d, [collection]: d[collection].filter((r) => r.id !== id) }));
            toast(whyNot(err, `That ${what.toLowerCase()} could not be saved`), 'danger');
          });
      }

      return id;
    },
    [nextId, toast, live, showSaved, denied]
  );

  /**
   * Leads an automation rule changed on the server, read again so the
   * screen shows what the rule did (a new status, owner or folder). Only
   * those leads — never the whole list of forty thousand.
   */
  const refreshLeads = useCallback(async (serverIds = []) => {
    const ids = [...new Set(serverIds)].slice(0, 100);
    if (!ids.length) return;
    const got = await Promise.allSettled(ids.map((id) => api.get(`/leads/${id}`)));
    const fresh = new Map(
      got.filter((r) => r.status === 'fulfilled' && r.value?.data).map((r) => [String(r.value.data._id), fromApi('enquiries', r.value.data)])
    );
    if (!fresh.size) return;
    setDb((d) => ({
      ...d,
      enquiries: d.enquiries.map((e) => (e._id && fresh.has(String(e._id)) ? { ...e, ...fresh.get(String(e._id)) } : e)),
    }));
    toast(`Automation ran on ${serverIds.length} lead(s)`, 'info');
  }, [toast]);

  const update = useCallback(
    (collection, id, patch, { silent = false, message, record } = {}) => {
      if (denied(collection, 'edit')) return;
      /*
       * `record`: the row as the screen has it, for one not in the loaded
       * list (a lead opened from a task, the bell or a search). It is added
       * to the list so the change shows, and the change still goes to the
       * server — before, it went nowhere and the screen said it had.
       */
      const found = (dbRef.current[collection] || []).find((r) => r.id === id) || null;
      const before = found || (record && record.id === id ? record : null);
      if (collection === 'enquiries') noteLeadEdit(id, patch);
      else noteEdit(collection, id, patch);
      setDb((d) => ({
        ...d,
        [collection]: found
          ? d[collection].map((r) => (r.id === id ? { ...r, ...patch } : r))
          : before ? [...d[collection], { ...before, ...patch }] : d[collection],
      }));
      if (!silent) toast(message || `${SINGULAR[collection]} ${id} updated`);

      const what = SINGULAR[collection] || 'Record';
      const sayItSaved = () =>
        showSaved(`${what} updated`, message || before?.name || undefined, id);

      if (live && ADAPTERS[collection] && before?._id) {
        const body = toApi(collection, patch, lookups());
        if (Object.keys(body).length) {
          api.patch(`${pathFor(collection)}/${before._id}`, body).then((res) => {
            if (!silent) sayItSaved();
            if (collection === 'enquiries' && res?.automated?.length) refreshLeads(res.automated);
          }).catch((err) => {
            if (collection === 'enquiries') leadEdits.current.delete(id);
            else mapFor(localEdits, collection).delete(id);
            setDb((d) => ({
              ...d,
              [collection]: d[collection].map((r) => (r.id === id ? before : r)),
            }));
            toast(whyNot(err, 'That change did not save'), 'danger');
          });
        } else if (!silent) {
          // Nothing the server holds changed — a screen-only field.
          sayItSaved();
        }
      } else if (!silent) {
        sayItSaved();
      }
    },
    [toast, live, showSaved, refreshLeads, denied]
  );

  /*
   * Leads change in bulk with one request (POST /leads/bulk) — a thousand
   * PATCHes at once hung the browser. A server without that route yet gets
   * the old one-per-record way.
   */
  const bulkLeads = useCallback(
    (targets, payload, onePatch) => {
      const ids = targets.filter((t) => t._id).map((t) => t._id);
      if (!ids.length) return;
      const perRecord = () =>
        Promise.allSettled(targets.filter((t) => t._id).map((t) => api.patch(`/leads/${t._id}`, onePatch(t)))).then((rs) => {
          const failed = rs.filter((r) => r.status === 'rejected').length;
          if (failed) {
            toast(`${failed} of ${targets.length} did not save`, 'danger');
            pull('enquiries');
          }
        });
      api.post('/leads/bulk', { ids, ...payload }).then((res) => {
        if (res?.automated?.length) refreshLeads(res.automated);
      }).catch((err) => {
        if (err?.status === 404) return perRecord();
        toast(whyNot(err, 'That change did not save'), 'danger');
        pull('enquiries');
      });
    },
    [toast, pull, refreshLeads]
  );

  const updateMany = useCallback(
    (collection, ids, patch, message) => {
      if (denied(collection, 'edit')) return;
      const chosen = new Set(ids);
      const targets = (dbRef.current[collection] || []).filter((r) => chosen.has(r.id));
      if (collection === 'enquiries') ids.forEach((id) => noteLeadEdit(id, patch));
      else ids.forEach((id) => noteEdit(collection, id, patch));
      setDb((d) => ({
        ...d,
        [collection]: d[collection].map((r) => (chosen.has(r.id) ? { ...r, ...patch } : r)),
      }));
      toast(message || `${ids.length} ${ids.length === 1 ? 'record' : 'records'} updated`);

      if (live && ADAPTERS[collection]) {
        const body = toApi(collection, patch, lookups());
        if (Object.keys(body).length) {
          if (collection === 'enquiries') {
            bulkLeads(targets, { set: body }, () => body);
            return;
          }
          Promise.allSettled(
            targets.filter((t) => t._id).map((t) => api.patch(`${pathFor(collection)}/${t._id}`, body))
          ).then((rs) => {
            const failed = rs.filter((r) => r.status === 'rejected').length;
            if (failed) {
              toast(`${failed} of ${targets.length} did not save`, 'danger');
              pull(collection);
            }
          });
        }
      }
    },
    [toast, live, pull, bulkLeads]
  );

  /** File leads in a folder (a tag), out of one, or both — a move. */
  const retagLeads = useCallback(
    (ids, { add, remove: drop } = {}, message) => {
      const chosen = new Set(ids);
      const retag = (tags = []) => {
        const kept = tags.filter((t) => t !== drop && t !== add);
        return add ? [...kept, add] : kept;
      };
      const targets = (dbRef.current.enquiries || []).filter((r) => chosen.has(r.id));
      setDb((d) => ({
        ...d,
        enquiries: d.enquiries.map((r) => (chosen.has(r.id) ? { ...r, tags: retag(r.tags) } : r)),
      }));
      if (message) toast(message);
      if (live) bulkLeads(targets, { addTag: add || undefined, removeTag: drop || undefined }, (t) => ({ tags: retag(t.tags) }));
    },
    [toast, live, bulkLeads]
  );

  const remove = useCallback(
    (collection, ids) => {
      if (denied(collection, 'delete')) return;
      const list = Array.isArray(ids) ? ids : [ids];
      const chosen = new Set(list);
      const gone = (dbRef.current[collection] || []).filter((r) => chosen.has(r.id));
      setDb((d) => ({ ...d, [collection]: d[collection].filter((r) => !chosen.has(r.id)) }));

      // Many leads go in one request; a server without that route yet gets one per lead.
      const oneByOne = () =>
        Promise.allSettled(gone.filter((g) => g._id).map((g) => api.del(`${pathFor(collection)}/${g._id}`))).then((rs) => {
          const failed = rs.filter((r) => r.status === 'rejected');
          if (failed.length) {
            toast(failed[0].reason?.message || 'That could not be deleted', 'danger');
            pull(collection);
          }
        });
      if (live && collection === 'enquiries' && gone.length > 1) {
        api.post('/leads/bulk-delete', { ids: gone.filter((g) => g._id).map((g) => g._id) }).catch((err) => {
          if (err?.status === 404) return oneByOne();
          toast(whyNot(err, 'Those leads could not be deleted'), 'danger');
          pull(collection);
        });
      } else if (live && ADAPTERS[collection]) {
        Promise.allSettled(
          gone.filter((g) => g._id).map((g) => api.del(`${pathFor(collection)}/${g._id}`))
        ).then((rs) => {
          const failed = rs.filter((r) => r.status === 'rejected');
          if (failed.length) {
            toast(failed[0].reason?.message || 'That could not be deleted', 'danger');
            pull(collection);
          }
        });
      }
      toast(
        list.length === 1
          ? `${SINGULAR[collection]} ${list[0]} deleted`
          : `${list.length} records deleted`,
        'danger'
      );
    },
    [toast, live, pull]
  );

  const duplicate = useCallback(
    (collection, id) => {
      const row = db[collection].find((r) => r.id === id);
      if (!row) return;
      const newId = nextId(collection);
      const copy = { ...row, id: newId, name: row.name ? `${row.name} (copy)` : row.name };
      setDb((d) => ({ ...d, [collection]: [copy, ...d[collection]] }));
      toast(`Duplicated as ${newId}`);
    },
    [db, nextId, toast]
  );

  const saveSettings = useCallback(
    (patch) => {
      setDb((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
    },
    []
  );

  const resetDemo = useCallback(() => {
    setDb(seedState());
    toast('Demo data restored');
  }, [toast]);

  const refresh = useCallback(() => {
    toast('Data refreshed just now');
  }, [toast]);

  /**
   * Signs a mobile number into the panel. If the number belongs to a team
   * member we adopt that profile, otherwise the session falls back to the
   * agency owner so the demo is usable with any valid number.
   */
/** Turns the API's user into the session the panel carries. */
  const sessionFrom = (u) => ({
    id: u.id,
    name: u.name,
    role: u.role?.name || u.designation || 'User',
    email: u.email,
    phone: u.phone,
    branch: u.branch,
    department: u.department,
    scope: u.role?.scope,
    modules: u.role?.modules || [],
    permissions: u.role?.permissions || [],
    access: u.role?.access || {},
    superAdmin: Boolean(u.role?.superAdmin),
    initials: (u.name || 'SC')
      .split(' ')
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase(),
    since: new Date().toISOString(),
  });

  /*
   * The role is read again each time the panel opens, so a change made in
   * Users & Roles (a page given or taken away, how far they can see) takes
   * effect on the next refresh instead of only at the next sign-in.
   */
  useEffect(() => {
    if (!live || !getToken()) return;
    api
      .me()
      .then((r) => {
        if (r?.data) setAuth((a) => (a ? { ...a, ...sessionFrom(r.data), since: a.since } : a));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  /** Asks the API to text a code to a registered number. */
  const requestOtp = useCallback((phone) => api.requestOtp(phone), []);

  /** Checks the code, and signs in on the strength of it. */
  const signInWithOtp = useCallback(async (phone, code) => {
    const res = await api.verifyOtp(phone, code);
    setToken(res.token);
    const session = sessionFrom(res.data);
    setAuth(session);
    setLive(true);
    return session;
  }, []);

  /** Email and password, against the real API. */
  const signInWithPassword = useCallback(
    async (email, password) => {
      const res = await api.login(email, password);
      setToken(res.token);

      const u = res.data;
      const session = {
        id: u.id,
        name: u.name,
        role: u.role?.name || u.designation || 'User',
        email: u.email,
        phone: u.phone,
        branch: u.branch,
        department: u.department,
        scope: u.role?.scope,
        modules: u.role?.modules || [],
        permissions: u.role?.permissions || [],
        access: u.role?.access || {},
        superAdmin: Boolean(u.role?.superAdmin),
        initials: (u.name || 'SC')
          .split(' ')
          .map((w) => w[0])
          .slice(0, 2)
          .join('')
          .toUpperCase(),
        since: new Date().toISOString(),
      };

      setAuth(session);
      setLive(true);
      return session;
    },
    []
  );

  const signIn = useCallback(
    (phone) => {
      const digits = phoneDigits(phone);
      const member =
        db.team.find((t) => phoneDigits(t.phone) === digits) ||
        db.team.find((t) => t.role === 'Owner') ||
        db.team[0];
      const session = {
        phone: digits,
        name: member?.name || 'Smira Club user',
        role: member?.role || 'Owner',
        email: member?.email || '',
        initials: (member?.name || 'SC')
          .split(' ')
          .map((w) => w[0])
          .slice(0, 2)
          .join('')
          .toUpperCase(),
        since: new Date().toISOString(),
      };
      setAuth(session);
      return session;
    },
    [db.team]
  );

  /**
   * Turns a website membership signup into a quotation.
   *
   * The plan's features are copied onto the quotation so the proposal keeps
   * showing what was promised even if the plan is edited later.
   */
  const generateMembershipQuote = useCallback(
    (signup) => {
      const plan =
        db.memberships.find((p) => p.id === signup.planId) ||
        db.memberships.find((p) => p.name === signup.plan);
      if (!plan) {
        toast(`No plan found for ${signup.name} — quotation not generated`, 'danger');
        return null;
      }
      if (signup.quote) {
        toast(`${signup.id} already has quotation ${signup.quote}`, 'info');
        return signup.quote;
      }

      const { subtotal, tax, total } = seed.membershipAmount(plan, signup.members);
      const validDays = db.settings.membership?.validityDays ?? 7;
      const validTill = new Date(Date.now() + validDays * 86400000).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      const consultant = db.team.find((t) => t.bookings > 0);

      const quoteId = create(
        'quotations',
        {
          customer: signup.name,
          pkg: `${plan.name} membership (${plan.billing})`,
          pax: Number(signup.members) || 1,
          amount: total,
          subtotal,
          tax,
          validTill,
          status: 'Draft',
          owner: consultant ? consultant.name.split(' ')[0] : 'Sneha',
          source: 'Membership',
          planId: plan.id,
          inclusions: [...plan.features],
        },
        { silent: true }
      );

      update('memberSignups', signup.id, { quote: quoteId, status: 'Quoted' }, { silent: true });
      toast(`Quotation ${quoteId} generated for ${signup.name} · ${plan.name}`);
      return quoteId;
    },
    [db.memberships, db.settings, db.team, create, update, toast]
  );

  /**
   * Entry point for a signup arriving from the public website. With
   * auto-quote enabled the proposal is raised the moment it lands.
   */
  const receiveMemberSignup = useCallback(
    (payload) => {
      const id = nextId('memberSignups');
      const signup = { ...payload, id, status: 'New', quote: '' };

      /**
       * Against the server a membership has to belong to a customer, so the
       * customer comes first — found by their number, or created — and the
       * membership is made against them. Doing both at once, as the offline
       * demo does, sent a membership with nobody attached and it was refused.
       */
      if (live) {
        (async () => {
          try {
            let customer = (dbRef.current.customers || []).find(
              (c) => c._id && phoneDigits(c.phone) === phoneDigits(signup.phone)
            );
            if (!customer) {
              const made = await api.post(
                '/customers',
                toApi(
                  'customers',
                  { name: signup.name, phone: signup.phone, email: signup.email, city: signup.city || '', source: 'Website', tier: 'Silver' },
                  lookups()
                )
              );
              customer = fromApi('customers', made.data);
              setDb((d) => ({ ...d, customers: [customer, ...d.customers] }));
            }

            const sold = await api.post(
              '/memberships',
              toApi(
                'memberSignups',
                { customerId: customer._id, planId: signup.planId || signup.plan, source: 'Website', members: signup.members },
                lookups()
              )
            );
            const saved = fromApi('memberSignups', sold.data);
            setDb((d) => ({ ...d, memberSignups: [saved, ...d.memberSignups] }));
            toast(`${saved.name} selected ${saved.plan} on the website`, 'info');
            if (dbRef.current.settings?.membership?.autoQuote) generateMembershipQuote(saved);
          } catch (err) {
            toast(err.message || 'That sign-up could not be saved', 'danger');
          }
        })();
        return signup;
      }

      create('memberSignups', signup, { silent: true });

      // Anyone who signs up on the website becomes a traveller record too, so
      // the desk has one profile per person rather than two half-profiles.
      const known = db.customers.some((c) => phoneDigits(c.phone) === phoneDigits(signup.phone));
      if (!known) {
        create(
          'customers',
          {
            name: signup.name,
            phone: signup.phone,
            email: signup.email,
            city: signup.city || '',
            trips: 0,
            spend: 0,
            tier: 'Silver',
            last: '—',
            dob: '',
            special: '',
            specialLabel: 'Anniversary',
            address: '',
            giftsGiven: [],
            source: 'Website',
          },
          { silent: true }
        );
      }

      toast(`${signup.name} selected ${signup.plan} on the website`, 'info');
      if (db.settings.membership?.autoQuote) generateMembershipQuote(signup);
      return signup;
    },
    [nextId, create, toast, db.settings, db.customers, generateMembershipQuote, live]
  );

  /**
   * Records a membership gift as handed over, or takes it back if it was
   * ticked by mistake. Stamped with the day it was given so the desk can see
   * what was done and when.
   */
  const toggleGift = useCallback(
    (customerId, gift) => {
      const customer = db.customers.find((c) => c.id === customerId);
      if (!customer) return;
      const list = customer.giftsGiven || [];
      const already = list.some((g) => seed.giftKey(g.gift) === seed.giftKey(gift));

      if (already) {
        update(
          'customers',
          customerId,
          { giftsGiven: list.filter((g) => seed.giftKey(g.gift) !== seed.giftKey(gift)) },
          { silent: true }
        );
        toast(`“${gift}” marked as not given yet`, 'info');
        return;
      }

      const date = new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      update('customers', customerId, { giftsGiven: [...list, { gift, date }] }, { silent: true });
      toast(`“${gift}” given to ${customer.name}`);
    },
    [db.customers, update, toast]
  );

  /** Adds a line to a lead's activity trail. */
  const logActivity = useCallback(
    (leadId, text, kind = 'note', meta, record) => {
      const now = new Date();
      const inList = (dbRef.current.enquiries || []).find((e) => e.id === leadId);
      const lead = inList || (record && record.id === leadId ? record : null);
      if (!inList && lead) setDb((d) => (d.enquiries.some((e) => e.id === leadId) ? d : { ...d, enquiries: [...d.enquiries, lead] }));

      // Against the server the trail lives on the lead itself.
      if (live && lead?._id) {
        // The server's kinds: an assignment is recorded as a status change.
        const serverKind = ['note', 'call', 'whatsapp', 'email', 'meeting', 'status', 'visit'].includes(kind)
          ? kind
          : 'status';
        const entry = {
          kind: serverKind,
          text,
          byName: auth?.name || 'You',
          at: now.toISOString(),
          pending: true,
          ...(serverKind === 'call' && meta?.seconds != null ? { seconds: meta.seconds, outcome: meta.outcome } : {}),
        };
        setDb((d) => ({
          ...d,
          enquiries: d.enquiries.map((e) =>
            e.id === leadId ? { ...e, activities: [...(e.activities || []), entry], lastContact: 'just now' } : e
          ),
        }));
        api
          .post(`/leads/${lead._id}/activity`, {
            kind: serverKind,
            text,
            ...(serverKind === 'call' && meta ? { seconds: meta.seconds, outcome: meta.outcome } : {}),
          })
          .then((res) => {
            const saved = fromApi('enquiries', res.data);
            setDb((d) => ({
              ...d,
              // Only the trail: a status saved at the same moment must not be undone by an older copy.
              enquiries: d.enquiries.map((e) => (e.id === leadId ? { ...e, activities: saved.activities, lastContact: saved.lastContact ?? e.lastContact } : e)),
            }));
          })
          .catch((err) => {
            setDb((d) => ({
              ...d,
              enquiries: d.enquiries.map((e) =>
                e.id === leadId ? { ...e, activities: (e.activities || []).filter((a) => a !== entry) } : e
              ),
            }));
            toast(err.message || 'That note did not save', 'danger');
          });
        return;
      }

      create(
        'activities',
        {
          lead: leadId,
          kind,
          text,
          meta,
          who: auth?.name?.split(' ')[0] || 'You',
          at: `${now.toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })}, ${now
            .toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
            .toLowerCase()}`,
        },
        { silent: true }
      );
    },
    [create, auth, live, toast]
  );

  const signOut = useCallback(() => {
    if (isLive) api.logout();
    clearLeads();
    setToken(null);
    setLive(false);
    setAuth(null);
    toast(isLive ? 'Signed out' : 'Signed out — verify your mobile number to continue', 'info');
  }, [toast]);

  /** Records the payment and pushes the amount onto the invoice + booking. */
  const recordPayment = useCallback(
    (payment) => {
      const id = create('payments', payment, { silent: true });
      setDb((d) => ({
        ...d,
        invoices: d.invoices.map((inv) => {
          if (inv.id !== payment.invoice) return inv;
          const paid = Math.min(inv.amount, inv.paid + Number(payment.amount || 0));
          return { ...inv, paid, status: paid >= inv.amount ? 'Paid' : 'Partial' };
        }),
      }));
      toast(`Payment ${id} recorded`);
      return id;
    },
    [create, toast]
  );

  const value = useMemo(
    () => ({
      ...db,
      db,
      toasts,
      toast,
      saved,
      showSaved,
      clearSaved,
      dismissToast,
      create,
      update,
      updateMany,
      retagLeads,
      remove,
      duplicate,
      recordPayment,
      saveSettings,
      resetDemo,
      refresh,
      nextId,
      owner,
      setOwner,
      range,
      setRange,
      auth,
      signIn,
      signInWithPassword,
      requestOtp,
      signInWithOtp,
      signOut,
      live,
      loading,
      leadsProgress,
      apiError,
      pull,
      generateMembershipQuote,
      receiveMemberSignup,
      toggleGift,
      logActivity,
    }),
    [
      db,
      toasts,
      toast,
      saved,
      clearSaved,
      dismissToast,
      create,
      update,
      updateMany,
      retagLeads,
      remove,
      duplicate,
      recordPayment,
      saveSettings,
      resetDemo,
      refresh,
      nextId,
      owner,
      range,
      auth,
      signIn,
      signInWithPassword,
      requestOtp,
      signInWithOtp,
      signOut,
      live,
      loading,
      leadsProgress,
      apiError,
      pull,
      generateMembershipQuote,
      receiveMemberSignup,
      toggleGift,
      logActivity,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

/** Filters a list by the team-member picker in the top bar. */
export function byOwner(rows, owner, key = 'owner') {
  if (!owner || owner === 'All team members') return rows;
  const first = owner.split(' ')[0];
  return rows.filter((r) => r[key] === first || r[key] === owner);
}
