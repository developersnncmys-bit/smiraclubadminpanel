/**
 * Translating between the API and the panel.
 *
 * The two disagree on purpose. The API stores an ObjectId for an owner and an
 * ISO date for a follow-up; the panel's screens were written against a first
 * name and "Today 4:00 pm", and eighteen pages read them that way. Rather
 * than rewrite every screen, each collection gets a pair of small functions:
 * `from` shapes an API document into what the panel already expects, and
 * `to` turns a panel patch back into what the API accepts.
 *
 * Every adapted record keeps `_id`, because that is what a write has to be
 * addressed to, and takes its `id` from the readable code the desk quotes.
 */

// -- Small shared helpers ---------------------------------------------------

/** "04 Aug 2026", the way every screen writes a date. */
const d = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

/** "04 Aug 2026, 09:12 am" — for anything where the time matters. */
const dt = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${d(date)}, ${date
    .toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
    .toLowerCase()}`;
};

/**
 * A reference that was not populated is an id, and an id is not a name.
 *
 * Every one of these helpers passed a plain string straight through, so
 * wherever the API returned a reference it had not populated the panel
 * printed "6a9e67cbf84353e27920996d" where a person's name belongs.
 */
/** A reference the API did not populate comes back as a bare id. */
const isObjectId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));

/** A populated reference down to the first name the panel files things under. */
const who = (ref) => {
  if (!ref) return '—';
  if (typeof ref === 'string') return isObjectId(ref) ? '—' : ref;
  return String(ref.name || '').split(' ')[0] || '—';
};

/** The same reference, but its full name. */
const fullName = (ref) => {
  if (!ref) return '';
  if (typeof ref === 'string') return isObjectId(ref) ? '' : ref;
  return ref.name || '';
};

/** The id a write has to be addressed to. */
const ref = (value) => {
  if (!value) return undefined;
  return typeof value === 'string' ? value : value._id;
};

/** "2026-05-18" — what an <input type="date"> can actually hold. */
const iso = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

/** What every adapted record carries, whatever collection it came from. */
const NEWLINE = String.fromCharCode(10);

const base = (doc) => ({ ...doc, _id: doc._id, id: doc.code || doc._id });

// -- Going the other way: screen values into server values -------------------

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);

/** A number, or nothing — never an empty string the server cannot cast. */
const num = (v) => {
  if (v === '' || v === null || v === undefined) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * A date the way the desk writes it, as the server stores it.
 *
 * Takes what the screens actually produce: "18 Sep 2026", "04 Aug 2026, 09:12
 * am", "Tomorrow 11am", "Today 4:00 pm", "just now", and the yyyy-mm-dd a date
 * picker gives. Anything it cannot read comes back undefined, so a half-typed
 * date is left alone rather than saved as nonsense.
 */
export function when(value, now = new Date()) {
  if (value === null || value === undefined) return undefined;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString();

  const text = String(value).trim();
  if (!text || text === '—' || text === '-') return undefined;
  const lower = text.toLowerCase();
  if (lower === 'just now' || lower === 'now') return now.toISOString();

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    // A bare date is that day, not midnight UTC the day before in India.
    const d = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T09:00:00`) : new Date(text);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }

  let at;
  let rest = '';
  const relative = lower.match(/^(today|tomorrow|yesterday)\b[\s,]*(.*)$/);
  // "In 3 days", "in 2 weeks", "next week", "next month" — the quick picks.
  const ahead = lower.match(/^in\s+(\d{1,3})\s+(day|days|week|weeks)\b[\s,]*(.*)$/);
  const next = lower.match(/^next\s+(week|month)\b[\s,]*(.*)$/);
  if (ahead || next) {
    at = new Date(now);
    at.setHours(9, 0, 0, 0);
    if (ahead) at.setDate(at.getDate() + Number(ahead[1]) * (ahead[2].startsWith('week') ? 7 : 1));
    else if (next[1] === 'week') at.setDate(at.getDate() + 7);
    else at.setMonth(at.getMonth() + 1);
    rest = ahead ? ahead[3] : next[2];
  } else if (relative) {
    at = new Date(now);
    at.setHours(9, 0, 0, 0);
    at.setDate(at.getDate() + { today: 0, tomorrow: 1, yesterday: -1 }[relative[1]]);
    rest = relative[2];
  } else {
    const m = text.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})[\s,]*(.*)$/);
    if (!m) return undefined;
    const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (month < 0) return undefined;
    at = new Date(Number(m[3]), month, Number(m[1]), 9, 0, 0, 0);
    if (at.getDate() !== Number(m[1])) return undefined; // 31 Feb
    rest = m[4];
  }

  const t = rest.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (t) {
    let hour = Number(t[1]);
    const minute = Number(t[2] || 0);
    const half = (t[3] || '').toLowerCase();
    if (half === 'pm' && hour < 12) hour += 12;
    if (half === 'am' && hour === 12) hour = 0;
    if (hour <= 23 && minute <= 59) at.setHours(hour, minute, 0, 0);
  }
  return at.toISOString();
}

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** "Sneha" or "Sneha Kulkarni" → her id. Anyone we cannot place is left out. */
export function userId(value, ctx = {}) {
  if (!value || value === 'Unassigned' || value === '—') return undefined;
  if (isObjectId(value)) return value;
  const member = (ctx.team || []).find(
    (t) => t._id && (same(t.name, value) || same(String(t.name || '').split(' ')[0], value))
  );
  return member?._id;
}

/**
 * "Rohan Bhatt" → his customer id. Also reads the "Name · 1234" label the
 * booking form uses to tell two customers with the same name apart.
 */
export function customerId(value, ctx = {}) {
  if (!value) return undefined;
  if (isObjectId(value)) return value;
  const text = String(value);
  const labelled = text.match(/^(.*?)\s+·\s+(\d{4})$/);
  const list = (ctx.customers || []).filter((c) => c._id);
  const found = labelled
    ? list.find((c) => same(c.name, labelled[1]) && String(c.phone || '').replace(/\D/g, '').endsWith(labelled[2]))
    : list.find((c) => same(c.name, text));
  return found?._id;
}

/** "Gold Voyager" → the plan's id. */
const planId = (value, ctx = {}) => {
  if (!value) return undefined;
  if (isObjectId(value)) return value;
  return (ctx.memberships || []).find((p) => p._id && (p.id === value || same(p.name, value)))?._id;
};

/** "12 months" → 12. */
const months = (v) => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) ? n : undefined;
};

/** An invoice status as the server names it. Overdue is worked out from the due date. */
const INVOICE_STATUS = { Partial: 'Partially paid', Overdue: 'Pending' };

/** A role's permissions and data scope: the server's word, and the screen's. */
const PERMISSION_LABEL = {
  view: 'View', create: 'Create', edit: 'Edit', delete: 'Delete', approve: 'Approve',
  financial: 'Financial access', export: 'Export', assign: 'Assign',
};
const PERMISSION_VALUE = Object.fromEntries(Object.entries(PERMISSION_LABEL).map(([k, v]) => [v, k]));
const SCOPE_LABEL = { own: 'Own', team: 'Own team', branch: 'Own branch', all: 'All' };
const SCOPE_VALUE = Object.fromEntries(Object.entries(SCOPE_LABEL).map(([k, v]) => [v, k]));

// -- One entry per collection the panel shares with the API -----------------

export const ADAPTERS = {
  // -- People --------------------------------------------------------------
  team: {
    path: '/users',
    // Read by every screen that assigns work, so when the Users module is
    // closed to this role we still ask for the directory rather than show an
    // empty desk.
    fallbackPath: '/users/directory',
    from: (u) => ({
      ...base(u),
      name: u.name,
      empId: u.empId,
      role: u.designation || u.role?.name || '',
      roleName: u.role?.name || '',
      roleId: ref(u.role),
      // Their own permissions instead of the role's, when the desk customised them.
      custom: u.custom?.on
        ? {
            on: true,
            access: u.custom.access || {},
            can: (u.custom.permissions || []).map((x) => PERMISSION_LABEL[x]).filter(Boolean),
            scope: SCOPE_LABEL[u.custom.scope] || 'Own',
            approvals: u.custom.approvals || [],
            dashboard: u.custom.dashboard || '',
          }
        : null,
      department: u.department,
      branch: u.branch,
      manager: fullName(u.manager),
      managerId: ref(u.manager),
      email: u.email,
      phone: u.phone,
      status: u.status,
      /*
       * Online means they used the panel in the last 10 minutes. The stored
       * state stays as it was when they closed it, so on its own it said
       * "Online" for days, or "Offline" for somebody at work right now.
       */
      live: (() => {
        const seen = new Date(u.lastActiveAt || 0).getTime();
        const fresh = seen && Date.now() - seen < 10 * 60 * 1000;
        if (fresh) return u.live && u.live !== 'Offline' ? u.live : 'Online';
        return u.live === 'On leave' ? 'On leave' : 'Offline';
      })(),
      attendance: u.attendance,
      /**
       * What they have done today, from the counters the server keeps.
       *
       * This read `u.activity`, which the User model has no field for, so
       * the column was a dash against everybody. The same for the last
       * active time, which read `lastActiveAt` where the record keeps
       * `lastLoginAt`.
       */
      activity:
        u.activity ||
        [
          [u.calls, 'call'],
          [u.presentations, 'presentation'],
          [u.visits, 'visit'],
          [u.followUps, 'follow-up'],
        ]
          .filter(([n]) => n)
          .map(([n, word]) => `${n} ${word}${n === 1 ? '' : 's'}`)
          .join(' · '),
      // The later of the last thing they did and the last time they signed in.
      lastActive: (() => {
        const t = Math.max(new Date(u.lastActiveAt || 0).getTime(), new Date(u.lastLoginAt || 0).getTime());
        return t ? dt(new Date(t)) : 'never';
      })(),

      /**
       * Everything the Security and People screens ask about an account.
       *
       * These were read from a map in the panel's own seed data, keyed by
       * the demo ids, so for a real person every one of them was blank —
       * no joining date, no last login, no address, no device. The record
       * has all of it.
       */
      account: {
        username: u.email || '',
        designation: u.designation || '',
        workMode: u.workMode || '',
        employment: u.employment || '',
        joined: d(u.joinedOn),
        lastLogin: u.lastLoginAt ? dt(u.lastLoginAt) : '',
        loginTime: u.lastLoginAt ? dt(u.lastLoginAt).split(', ')[1] || '' : '',
        logoutTime: u.lastLogoutAt ? dt(u.lastLogoutAt).split(', ')[1] || '' : '',
        ip: u.lastIp || '',
        browser: u.lastAgent || '',
        failedLogins: u.failedLogins ?? 0,
        // Nothing counts concurrent sessions yet; somebody signed in is one.
        sessions: u.live && u.live !== 'Offline' ? 1 : 0,
        twoFactor: Boolean(u.twoFactor),
        webAccess: u.webAccess !== false,
        mobileAccess: u.mobileAccess !== false,
        family: (u.family || []).map((f) => (typeof f === 'string' ? f : f?.name)).filter(Boolean),
        leadSources: u.leadSources || [],
        products: u.products || [],
        categories: u.bookingCategories || [],
      },
      target: u.target ?? 0,
      revenue: u.revenue ?? 0,
      calls: u.calls ?? 0,
      presentations: u.presentations ?? 0,
      visits: u.visits ?? 0,
      followUps: u.followUps ?? 0,
      bookings: u.closings ?? 0,
      productivity: u.productivity ?? 0,
      joined: d(u.joinedOn),
    }),
    /**
     * The server will not make a user without a password and a role id, and
     * the Add user form only knows the role by name — so it was refused
     * every time. The role is looked up by name, the manager by name, and
     * the rest of what the form collects goes with it rather than staying
     * in the browser.
     */
    to: (p, ctx = {}) => {
      const a = p.account || {};
      const roleId =
        p.roleId ||
        (p.roleName ? (ctx.roles || []).find((r) => same(r.name, p.roleName))?._id : undefined);
      const list = (v) => (Array.isArray(v) && v.length ? v : undefined);
      return {
        name: p.name,
        empId: p.empId,
        email: p.email,
        phone: p.phone,
        designation: a.designation || p.role || p.designation,
        department: p.department,
        branch: p.branch,
        status: p.status,
        live: p.live,
        target: p.target,
        revenue: p.revenue,
        // '' means "reports to nobody", which has to reach the server as null.
        manager: p.manager === undefined ? undefined : p.manager ? userId(p.manager, ctx) : null,
        joinedOn: a.joined ? when(a.joined) : undefined,
        employment: a.employment,
        // '' means "any", which has to reach the server as null.
        workMode: a.workMode === undefined ? undefined : a.workMode || null,
        aadhaar: a.aadhaar && a.aadhaar !== '—' ? a.aadhaar : undefined,
        family: list(a.family)?.map((name) => ({ name })),
        twoFactor: a.twoFactor,
        webAccess: a.webAccess,
        mobileAccess: a.mobileAccess,
        deviceNote: a.devices && a.devices !== 'No restriction' ? a.devices : undefined,
        leadSources: list(a.leadSources),
        territory: a.territory && a.territory !== '—' ? a.territory : undefined,
        segment: a.segment && a.segment !== '—' ? a.segment : undefined,
        products: list(a.products),
        bookingCategories: list(a.categories),
        ...(roleId ? { role: roleId } : {}),
        ...(p.password ? { password: p.password } : {}),
        ...(p.custom === undefined
          ? {}
          : {
              custom: p.custom?.on
                ? {
                    on: true,
                    access: p.custom.access || {},
                    permissions: (p.custom.can || []).map((x) => PERMISSION_VALUE[x]).filter(Boolean),
                    scope: SCOPE_VALUE[p.custom.scope] || p.custom.scope || 'own',
                    approvals: p.custom.approvals || [],
                    dashboard: p.custom.dashboard || undefined,
                  }
                : { on: false },
            }),
      };
    },
  },

  /**
   * A role, with what it may actually reach.
   *
   * The adapter used to keep the name and throw the rest away, so the
   * Users screen drew its permission grid from a seed file — the desk
   * could tick boxes all day and the server never heard. Everything the
   * Role model holds now comes through, and goes back.
   */
  roles: {
    path: '/roles',
    from: (r) => ({
      ...base(r),
      id: r._id,
      name: r.name,
      department: r.department || '',
      reportsTo: r.reportsTo || '—',
      dashboard: r.dashboard || '',
      modules: r.modules || [],
      permissions: r.permissions || [],
      // Page by page: { CRM: ['view', 'create'], ... }.
      access: r.access || {},
      // The screens speak "View" and "Own team"; the server stores "view"
      // and "team". Read into the screen's words, write back in the server's.
      can: (r.permissions || []).map((x) => PERMISSION_LABEL[x]).filter(Boolean),
      scope: SCOPE_LABEL[r.scope] || 'Own',
      approvals: r.approvals || [],
      superAdmin: Boolean(r.superAdmin),
      description: r.description || '',
      people: r.people ?? 0,
    }),
    to: (r) => ({
      name: r.name,
      department: r.department,
      reportsTo: r.reportsTo,
      dashboard: r.dashboard,
      modules: r.modules,
      /*
       * The role builder ticks "what it may do" as `can`, in the screen's
       * words. Sent as they were, "View" and "Own team" are not values the
       * server accepts, so creating or editing a role was refused.
       */
      permissions: r.can
        ? r.can.map((x) => PERMISSION_VALUE[x]).filter(Boolean)
        : r.permissions,
      scope: r.scope === undefined ? undefined : SCOPE_VALUE[r.scope] || r.scope,
      approvals: r.approvals,
      access: r.access,
      description: r.description,
      // Not the screen's to grant: one role skips every check and it is
      // set where the database is, not from a form anybody can open.
    }),
  },

  /** What is waiting for somebody senior to say yes to. */
  approvals: {
    path: '/approvals',
    from: (a) => ({
      ...base(a),
      area: a.area,
      what: a.what,
      value: a.value ?? 0,
      raisedBy: who(a.raisedBy),
      raisedById: ref(a.raisedBy),
      approver: who(a.approver),
      approverId: ref(a.approver),
      level: a.level ?? 1,
      levels: a.levels ?? 1,
      status: a.status,
      reason: a.reason || '',
      decidedBy: who(a.decidedBy),
      raised: dt(a.createdAt),
    }),
    to: (a, ctx) => ({
      area: a.area,
      what: a.what,
      value: num(a.value),
      level: num(a.level),
      levels: num(a.levels),
      status: a.status,
      reason: a.reason,
      ...(a.approverId ? { approver: a.approverId } : a.approver ? { approver: userId(a.approver, ctx) } : {}),
    }),
  },

  // -- Sales ---------------------------------------------------------------
  enquiries: {
    path: '/leads',
    from: (l) => ({
      ...base(l),
      name: l.name,
      phone: l.phone,
      email: l.email,
      destination: l.destination,
      pax: l.pax,
      travelDate: d(l.travelDate),
      budget: l.budget ?? 0,
      status: l.status,
      source: l.source,
      campaign: l.campaign || '',
      owner: who(l.owner),
      ownerId: ref(l.owner),
      label: l.label,
      priority: l.priority,
      branch: l.branch,
      created: d(l.createdAt),
      lastContact: l.lastContactAt ? dt(l.lastContactAt) : '—',
      nextFollowUp: l.nextFollowUpAt ? dt(l.nextFollowUpAt) : '—',
      lostReason: l.lostReason,
      // How they travel and what they asked for, as fields rather than
      // buried in the notes the website wrote.
      trip: {
        ...(l.trip || {}),
        checkIn: d(l.trip?.checkIn),
        checkOut: d(l.trip?.checkOut),
        nextTripDate: d(l.trip?.nextTripDate),
      },
      activities: l.activities || [],
    }),
    to: (p, ctx) => ({
      name: p.name,
      phone: p.phone,
      email: p.email,
      destination: p.destination,
      pax: num(p.pax),
      budget: num(p.budget),
      status: p.status,
      source: p.source,
      campaign: p.campaign,
      label: p.label,
      priority: p.priority,
      score: p.score,
      branch: p.branch,
      lostReason: p.lostReason,
      notes: p.notes,
      tags: p.tags,
      // The form's dates read "02 Sep 2026"; the record keeps real dates.
      trip: p.trip
        ? { ...p.trip, checkIn: when(p.trip.checkIn) ?? null, checkOut: when(p.trip.checkOut) ?? null, nextTripDate: when(p.trip.nextTripDate) ?? null }
        : undefined,
      travelDate: has(p, 'travelDate') ? when(p.travelDate) : undefined,
      nextFollowUpAt: has(p, 'nextFollowUp') ? when(p.nextFollowUp) : undefined,
      lastContactAt: has(p, 'lastContact') ? when(p.lastContact) : undefined,
      owner: has(p, 'ownerId') ? p.ownerId || undefined : has(p, 'owner') ? userId(p.owner, ctx) : undefined,
    }),
  },

  tasks: {
    path: '/tasks',
    from: (t) => ({
      ...base(t),
      title: t.title,
      type: t.type,
      customer: t.customerName || fullName(t.customer),
      owner: who(t.owner),
      ownerId: ref(t.owner),
      due: t.dueAt ? dt(t.dueAt) : '—',
      dueAt: t.dueAt,
      lead: ref(t.lead),
      // The lead as the server sent it with the task.
      leadInfo: t.lead && typeof t.lead === 'object'
        ? { id: t.lead.code || t.lead._id, _id: t.lead._id, name: t.lead.name, phone: t.lead.phone, status: t.lead.status, owner: who(t.lead.owner) }
        : undefined,
      priority: t.priority,
      status: t.status,
      bucket: t.bucket,
      lastAction: t.lastAction,
      nextAction: t.nextAction,
      note: t.note,
      repeat: t.repeat || '',
      comments: (t.comments || []).map((c) => ({ text: c.text, by: c.byName || who(c.by), at: c.at })),
      createdBy: t.createdByName,
      created: d(t.createdAt),
    }),
    to: (p, ctx = {}) => ({
      title: p.title,
      type: p.type,
      customerName: p.customer,
      priority: p.priority,
      status: p.status,
      lastAction: p.lastAction,
      nextAction: p.nextAction,
      note: p.note,
      createdByName: p.createdBy,
      repeat: has(p, 'repeat') ? p.repeat || '' : undefined,
      // When it is due, and the lead it is for — so it lands in the right
      // bucket (today, overdue) and shows on that lead's Tasks tab.
      dueAt: p.dueIso || (has(p, 'due') ? when(p.due) : undefined),
      lead: p.leadId || undefined,
      ...(p.status === 'Completed' ? { completedAt: new Date().toISOString() } : {}),
      ...(p.ownerId ? { owner: p.ownerId } : has(p, 'owner') && p.owner ? { owner: userId(p.owner, ctx) } : {}),
    }),
  },

  customers: {
    path: '/customers',
    from: (c) => ({
      ...base(c),
      name: c.name,
      phone: c.phone,
      email: c.email,
      city: c.city,
      address: c.address,
      trips: c.trips ?? 0,
      spend: c.spend ?? 0,
      tier: c.tier,
      expert: who(c.expert),
      expertId: ref(c.expert),
      engagement: c.engagement,
      satisfaction: c.satisfaction,
      dob: d(c.dob),
      special: d(c.anniversary || c.childBirthday),
      specialLabel: c.specialLabel || (c.childBirthday && !c.anniversary ? 'Child birthday' : c.anniversary ? 'Anniversary' : ''),
      source: c.source,
      last: d(c.lastBookingOn),
      notes: c.notes,
      // What they have saved on the website, so the desk can call about it.
      wishlist: (c.wishlist || []).map((w) => ({ ...w, savedAt: d(w.savedAt) })),
      lastBooking: d(c.lastBookingOn),
      lastInteraction: d(c.lastInteractionOn),
      referral: c.referral || {},
      preferences: c.preferences || {},
      family: c.family || [],
      branch: c.branch,
    }),
    to: (p, ctx) => {
      // The form files one special date under whatever it is.
      const child = p.specialLabel === 'Child birthday';
      return {
        name: p.name,
        phone: p.phone,
        email: p.email,
        city: p.city,
        address: p.address,
        tier: p.tier,
        engagement: p.engagement,
        branch: p.branch,
        source: p.source,
        notes: p.notes,
        trips: num(p.trips),
        spend: num(p.spend),
        satisfaction: num(p.satisfaction),
        preferences: p.preferences,
        dob: has(p, 'dob') ? when(p.dob) : undefined,
        // One special date at a time: setting one clears the other, or the
        // old date would keep showing after the label was changed.
        specialLabel: has(p, 'specialLabel') ? p.specialLabel : undefined,
        anniversary: has(p, 'special') ? (child ? null : when(p.special) ?? null) : undefined,
        childBirthday: has(p, 'special') ? (child ? when(p.special) ?? null : null) : undefined,
        lastBookingOn: has(p, 'last') ? when(p.last) : undefined,
        lastInteractionOn: has(p, 'lastInteraction') ? when(p.lastInteraction) : undefined,
        expert: has(p, 'expertId') ? p.expertId || undefined : has(p, 'expert') ? userId(p.expert, ctx) : undefined,
      };
    },
  },

  // -- Membership ----------------------------------------------------------
  memberships: {
    path: '/membership-plans',
    from: (p) => ({
      ...base(p),
      name: p.name,
      shortLabel: p.shortLabel || '',
      tagline: p.tagline,
      blurb: p.blurb || '',
      price: p.price,
      billing: p.billing,
      discount: p.discount ?? 0,
      duration: p.durationMonths ? `${p.durationMonths} months` : '',
      // The number as well as the sentence: the panel's card writes the
      // validity the way the website does ("5 Years"), which needs months.
      durationMonths: p.durationMonths ?? 0,
      persons: p.persons,
      rooms: p.rooms,
      privileges: p.privileges ?? 1,
      freeStay: {
        nights: p.freeStay?.nights ?? 0,
        rooms: p.rooms ?? 1,
        validity: p.freeStay?.note || `${p.freeStay?.validityMonths ?? 12} months from joining`,
      },
      services: p.services || [],
      sharing: {
        price: p.sharing?.price ?? 0,
        label: p.sharing?.label || '',
      },
      gifts: p.gifts || [],
      // ISO, because this one goes straight into a date input.
      giftChoices: p.giftChoices ?? 0,
      features: p.features || [],
      published: p.published,
      popular: p.popular,
      // No invented default: a plan saved without touching the colour must
      // not quietly pick one up and repaint itself on the website.
      accent: p.accent || '',
      members: p.members ?? 0,
    }),
    to: (p) => ({
      name: p.name,
      shortLabel: p.shortLabel,
      tagline: p.tagline,
      blurb: p.blurb,
      price: num(p.price),
      billing: p.billing,
      discount: num(p.discount),
      durationMonths: has(p, 'duration') ? months(p.duration) : undefined,
      persons: num(p.persons),
      rooms: num(p.rooms),
      privileges: num(p.privileges),
      freeStay: p.freeStay
        ? {
            nights: num(p.freeStay.nights) ?? 0,
            validityMonths: months(p.freeStay.validity) ?? 12,
            note: p.freeStay.validity,
          }
        : undefined,
      services: p.services,
      sharing: p.sharing ? { price: num(p.sharing.price) ?? 0, label: p.sharing.label } : undefined,
      gifts: p.gifts,
      // An empty box clears the deadline rather than being ignored.
      giftChoices: num(p.giftChoices),
      features: p.features,
      published: p.published,
      popular: p.popular,
      accent: p.accent,
    }),
  },

  memberSignups: {
    path: '/memberships',
    from: (m) => ({
      ...base(m),
      name: m.name,
      phone: m.phone,
      email: m.email,
      city: m.city,
      branch: m.branch,
      plan: m.planName || fullName(m.plan),
      planId: ref(m.plan),
      members: m.members,
      movement: m.movement,
      source: m.source,
      received: d(m.receivedOn),
      startedOn: d(m.startedOn),
      expiresOn: d(m.expiresOn),
      amount: m.amount ?? 0,
      paid: m.paid ?? 0,
      refund: m.refund ?? 0,
      // What the member says they paid on the website, for the desk to
      // match against the account. Not proof — see the Membership model.
      paymentRef: m.paymentRef || '',
      paidTo: m.paidTo || '',
      // UPI, Card or Netbanking — which link the desk has to send.
      paidVia: m.paidVia || '',
      payRef: m.payRef || '',
      memberId: m.memberId || '',
      customerId: ref(m.customer),
      status: m.status,
      expert: who(m.expert),
      expertId: ref(m.expert),
      activation: m.activation || {},
      renewal: m.renewal || {},
      benefits: m.benefits || [],
      saving: m.saving ?? 0,
      timeline: m.timeline || [],
    }),
    to: (p, ctx) => ({
      customer: has(p, 'customerId') ? p.customerId || undefined : undefined,
      plan: has(p, 'planId') ? planId(p.planId, ctx) : has(p, 'plan') ? planId(p.plan, ctx) : undefined,
      source: p.source,
      branch: p.branch,
      members: num(p.members),
      movement: p.movement,
      status: p.status,
      amount: num(p.amount),
      paid: num(p.paid),
      activation: p.activation,
      renewal: p.renewal,
      expert: has(p, 'expertId') ? p.expertId || undefined : has(p, 'expert') ? userId(p.expert, ctx) : undefined,
    }),
  },

  // -- Booking -------------------------------------------------------------
  bookings: {
    path: '/bookings',
    from: (b) => ({
      ...base(b),
      customer: b.customerName || fullName(b.customer),
      customerId: ref(b.customer),
      /** Their own number and member id, for calling and for the card. */
      customerCode: b.customer?.code || '',
      customerPhone: b.customer?.phone || '',
      customerEmail: b.customer?.email || '',
      /** The booking desk person who handled it, not the lead's owner. */
      expert: who(b.handledBy?.handled),
      membership: b.membershipPlan,
      bookingType: b.bookingType,
      hotel: b.hotel,
      vendor: b.vendorName || fullName(b.vendor),
      vendorId: ref(b.vendor),
      partnerStatus: b.confirmation?.status || '',
      destination: b.destination,
      pkg: b.packageName,
      checkIn: d(b.checkIn),
      checkOut: d(b.checkOut),
      departure: d(b.departureOn),
      nights: b.nights,
      rooms: b.rooms,
      roomType: b.roomType,
      mealPlan: b.mealPlan,
      pax: b.pax,
      adults: b.adults,
      children: b.children,
      amount: b.amount ?? 0,
      paid: b.paid ?? 0,
      refund: b.refund ?? 0,
      status: b.status,
      owner: who(b.owner),
      ownerId: ref(b.owner),
      source: b.source,
      created: d(b.createdAt),
      updated: b.updatedAt ? dt(b.updatedAt) : '',
      activities: b.activities || [],
      charges: b.charges || {},
      confirmation: b.confirmation || {},
      vendorContact: { payable: b.vendorCost ?? 0, paid: b.vendorPaid ?? 0 },
      handledBy: b.handledBy || {},
      documents: b.documents || [],
      specialRequests: b.specialRequests || [],
      occasion: b.occasion,
      freeStay: b.freeStay,
    }),
    to: (p, ctx) => ({
      customer: has(p, 'customerId')
        ? p.customerId || undefined
        : has(p, 'customer')
          ? customerId(p.customer, ctx)
          : undefined,
      bookingType: p.bookingType,
      hotel: p.hotel,
      destination: p.destination,
      packageName: has(p, 'pkg') ? p.pkg : undefined,
      departureOn: has(p, 'departure') ? when(p.departure) : undefined,
      checkIn: has(p, 'checkIn') ? when(p.checkIn) : undefined,
      checkOut: has(p, 'checkOut') ? when(p.checkOut) : undefined,
      nights: num(p.nights),
      rooms: num(p.rooms),
      roomType: p.roomType,
      mealPlan: p.mealPlan,
      pax: num(p.pax),
      adults: num(p.adults),
      children: num(p.children),
      amount: num(p.amount),
      paid: num(p.paid),
      refund: num(p.refund),
      status: p.status,
      charges: p.charges,
      occasion: p.occasion,
      source: p.source,
      owner: has(p, 'ownerId') ? p.ownerId || undefined : has(p, 'owner') ? userId(p.owner, ctx) : undefined,
      // The partner's own answer, when they give it to the desk by phone.
      ...(has(p, 'partnerStatus') ? { 'confirmation.status': p.partnerStatus } : {}),
      // The partner it goes to once confirmed; null unlinks it.
      vendor: has(p, 'vendorId') ? p.vendorId || null : undefined,
    }),
  },

  // -- Support -------------------------------------------------------------
  /** Standing instructions for the reports that go out on a schedule. */
  schedules: {
    path: '/scheduled-reports',
    from: (r) => ({
      ...base(r),
      name: r.name,
      module: r.module,
      frequency: r.frequency,
      at: r.at || '09:00',
      weekday: r.weekday ?? null,
      dayOfMonth: r.dayOfMonth ?? null,
      recipients: r.recipients || [],
      format: r.format || 'PDF',
      active: r.active !== false,
      lastSentOn: d(r.lastSentOn),
    }),
    to: (r) => ({
      name: r.name,
      module: r.module,
      frequency: r.frequency,
      at: r.at,
      weekday: num(r.weekday),
      dayOfMonth: num(r.dayOfMonth),
      recipients: r.recipients,
      format: r.format,
      active: r.active,
    }),
  },

  tickets: {
    path: '/tickets',
    from: (t) => ({
      ...base(t),
      customer: t.customerName || fullName(t.customer),
      customerId: ref(t.customer),
      phone: t.phone,
      membership: t.membershipName || '—',
      membershipExpiry: d(t.membershipExpiry),
      category: t.category,
      subCategory: t.subCategory,
      description: t.description,
      attachments: (t.attachments || []).map((a) => a.name || a),
      booking: t.booking ? '—' : '—',
      hotel: t.hotel || '—',
      executive: who(t.executive),
      executiveId: ref(t.executive),
      department: t.department,
      priority: t.priority,
      stage: t.stage,
      escalation: t.escalation ?? 1,
      created: dt(t.createdAt),
      updated: dt(t.updatedAt),
      firstResponseMins: t.firstResponseAt
        ? Math.round((new Date(t.firstResponseAt) - new Date(t.createdAt)) / 60000)
        : null,
      slaDeadline: dt(t.slaDeadline),
      slaState: t.slaState,
      resolutionMins: t.resolutionMins ?? null,
      rating: t.rating ?? null,
      resolution: t.resolution?.note ? t.resolution : null,
      previousComplaints: t.previousComplaints ?? 0,
      timeline: (t.timeline || []).map((e) => ({ ...e, at: dt(e.at) })),
    }),
    to: (p) => ({
      customerName: p.customer,
      phone: p.phone,
      category: p.category,
      subCategory: p.subCategory,
      description: p.description,
      priority: p.priority,
      stage: p.stage,
      escalation: p.escalation,
      department: p.department,
      resolution: p.resolution,
      rating: p.rating,
      ...(p.executiveId ? { executive: p.executiveId } : {}),
    }),
  },

  // -- Partners and stock ---------------------------------------------------
  partners: {
    path: '/partners',
    from: (p) => ({
      ...base(p),
      name: p.name,
      category: p.category,
      businessType: p.businessType,
      location: p.location,
      contact: p.contact,
      phone: p.phone,
      whatsapp: p.whatsapp,
      email: p.email,
      gst: p.gst,
      pan: p.pan,
      bank: p.bank,
      commission: p.commission,
      submitted: d(p.submittedOn),
      verification: p.verification,
      approval: p.approval,
      stage: p.stage,
      status: p.status,
      bookings: p.bookings ?? 0,
      confirmed: p.confirmed ?? 0,
      cancelled: p.cancelled ?? 0,
      failed: p.failed ?? 0,
      revenue: p.revenue ?? 0,
      commissionEarned: p.commissionEarned ?? 0,
      payable: p.payable ?? 0,
      paid: p.paid ?? 0,
      responseMins: p.responseMins ?? 0,
      rating: p.rating ?? 0,
      listing: p.listing || {},
      documents: p.documents || [],
      activity: (p.activities || []).map((a) => ({ ...a, at: d(a.at) })),
      contractEnds: d(p.contractEndsOn),
    }),
    to: (p) => ({
      name: p.name,
      category: p.category,
      location: p.location,
      contact: p.contact,
      phone: p.phone,
      email: p.email,
      gst: p.gst,
      pan: p.pan,
      commission: p.commission,
      status: p.status,
      // Where the partner is in the review, so the desk can move them along
      // and so a listing the desk filled in is not sent back for filling in.
      stage: p.stage,
      verification: p.verification,
      approval: p.approval,
      submittedOn: p.submittedOn,
      listing: p.listing,
    }),
  },

  inventory: {
    path: '/inventory',
    from: (i) => ({
      ...base(i),
      category: i.category,
      name: i.name,
      code: i.reference || i.code,
      destination: i.destination,
      grade: i.grade,
      vendor: i.vendorName || fullName(i.partner),
      units: i.units ?? 0,
      booked: i.booked ?? 0,
      blocked: i.blocked ?? 0,
      baseRate: i.baseRate ?? 0,
      markup: i.markup ?? 0,
      memberDiscount: i.memberDiscount ?? 0,
      status: i.status,
      confirmation: i.confirmation,
      contractEnds: d(i.contractEndsOn),
      rateEnds: d(i.rateEndsOn),
      address: i.address,
      gps: i.gps,
      checkIn: i.checkIn,
      checkOut: i.checkOut,
      contact: i.contact,
      amenities: i.amenities || [],
      description: i.description,
      rooms: (i.rooms || []).map((r) => ({ ...r, child: r.childPolicy, meal: r.mealPlan })),
      allocation: i.allocation || { tiers: {}, channels: {}, buffer: 0 },
    }),
    to: (p, ctx) => ({
      name: p.name,
      category: p.category,
      destination: p.destination,
      grade: p.grade,
      address: p.address,
      gps: p.gps,
      // The supplier behind the stock, by name and by record.
      vendorName: p.vendor || undefined,
      partner: has(p, 'vendor') ? (ctx?.partners || []).find((x) => x.name === p.vendor)?._id || null : undefined,
      contractEndsOn: has(p, 'contractEnds') ? when(p.contractEnds) : undefined,
      rateEndsOn: has(p, 'rateEnds') ? when(p.rateEnds) : undefined,
      units: p.units,
      booked: p.booked,
      blocked: p.blocked,
      baseRate: p.baseRate,
      markup: p.markup,
      memberDiscount: p.memberDiscount,
      status: p.status,
      confirmation: p.confirmation,
    }),
  },

  // -- Money ---------------------------------------------------------------
  invoices: {
    path: '/invoices',
    from: (i) => ({
      ...base(i),
      customer: i.customerName || fullName(i.customer),
      customerId: ref(i.customer),
      booking: i.bookingCode || (i.booking ? '—' : '—'),
      bookingId: ref(i.booking),
      issued: d(i.issuedOn),
      due: d(i.dueOn),
      amount: i.amount ?? 0,
      paid: i.paid ?? 0,
      status: i.status === 'Partially paid' ? 'Partial' : i.status,
    }),
    to: (p, ctx) => ({
      customer: has(p, 'customerId')
        ? p.customerId || undefined
        : has(p, 'customer')
          ? customerId(p.customer, ctx)
          : undefined,
      booking: has(p, 'bookingId') ? p.bookingId || undefined : undefined,
      forWhat: p.forWhat,
      issuedOn: has(p, 'issued') ? when(p.issued) : undefined,
      dueOn: has(p, 'due') ? when(p.due) : undefined,
      amount: num(p.amount),
      paid: num(p.paid),
      status: has(p, 'status') ? INVOICE_STATUS[p.status] || p.status : undefined,
    }),
  },

  /**
   * A payment, whole.
   *
   * This used to hand over six fields — who, when, how, how much, its
   * status and a dash where the invoice should be. Everything else the
   * Payment page shows was reconstructed on the other side: the product
   * by hunting the invoice for a booking, the tax and discount off that
   * booking rather than off the payment, and the gateway and branch
   * invented outright from the mode and the owner's first name. All of
   * it was already stored here and none of it was being read.
   */
  payments: {
    path: '/payments',
    from: (p) => ({
      ...base(p),
      customer: p.customerName || fullName(p.customer),
      customerCode: p.customer?.code || '',
      customerPhone: p.customer?.phone || '',

      // What the money was for, and the record it settled.
      product: p.product || '',
      bookingCode: p.booking?.code || '',
      bookingType: p.booking?.bookingType || '',
      bookingName: p.booking?.hotel || p.booking?.packageName || '',
      membershipCode: p.membership?.code || '',
      planName: p.membership?.planName || '',
      // The reference the gateway was given — see withPayRef on the API.
      payRef: p.booking?.payRef || p.membership?.payRef || '',

      invoice: ref(p.invoice) || '',
      date: d(p.paidOn),
      mode: p.mode,
      gateway: p.gateway && p.gateway !== '—' ? p.gateway : '',
      txnId: p.gatewayTxnId || '',
      gatewayFee: p.gatewayFee ?? 0,
      settlement: p.settlementStatus || '',
      settledOn: p.settlementOn ? d(p.settlementOn) : '',

      amount: p.amount ?? 0,
      tax: p.tax ?? 0,
      discount: p.discount ?? 0,

      collectedBy: who(p.collectedBy),
      branch: p.branch || '',
      reference: p.reference || '',
      note: p.note || '',
      status: p.status,
    }),
    to: (p) => ({
      amount: num(p.amount),
      mode: p.mode,
      status: p.status,
      gateway: p.gateway,
      gatewayTxnId: p.txnId,
      branch: p.branch,
      reference: p.reference,
      note: p.note,
    }),
  },

  approvals: {
    path: '/approvals',
    from: (a) => ({
      ...base(a),
      area: a.area,
      what: a.what,
      value: a.value ?? 0,
      raisedBy: who(a.raisedBy),
      approver: fullName(a.approver),
      raised: dt(a.createdAt),
      status: a.status,
      decidedAt: a.decidedAt ? dt(a.decidedAt) : '',
    }),
    to: (p) => ({ status: p.status, remark: p.remark }),
  },

  // -- WhatsApp and automation ---------------------------------------------
  conversations: {
    path: '/whatsapp/conversations',
    from: (c) => ({
      ...base(c),
      name: c.name,
      phone: c.phone,
      category: c.category,
      score: c.score,
      source: c.source,
      membership: c.membershipName,
      plan: c.planName,
      owner: who(c.owner),
      ownerId: ref(c.owner),
      handledBy: c.handledBy,
      unread: c.unread ?? 0,
      lastAt: c.lastMessageAt ? dt(c.lastMessageAt) : '',
      followUp: c.followUpAt ? d(c.followUpAt) : '—',
      tags: c.tags || [],
      note: c.note,
      leadId: ref(c.lead),
      messages: (c.messages || []).map((m) => ({ ...m, at: dt(m.at), atIso: m.at })),
    }),
    to: (p) => ({
      category: p.category,
      score: p.score,
      note: p.note,
      tags: p.tags,
      ...(p.ownerId ? { owner: p.ownerId } : {}),
      ...(p.leadId ? { lead: p.leadId } : {}),
    }),
  },

  botFlows: {
    path: '/whatsapp/flows',
    from: (f) => ({ ...base(f), name: f.name, trigger: f.trigger, status: f.status, steps: f.steps || [], sessions: f.sessions ?? 0 }),
    to: (p) => ({ name: p.name, trigger: p.trigger, status: p.status, steps: p.steps }),
  },

  automations: {
    path: '/automations',
    from: (a) => ({
      ...base(a),
      name: a.name,
      when: a.when,
      conditions: a.conditions || [],
      steps: a.steps || [],
      otherwise: a.otherwise,
      status: a.status,
      runs: a.runs ?? 0,
      completed: a.completed ?? 0,
      errors: a.errorCount ?? 0,
      lastRun: a.lastRunAt ? dt(a.lastRunAt) : 'never',
    }),
    to: (p) => ({
      name: p.name,
      when: p.when,
      conditions: p.conditions,
      steps: p.steps,
      otherwise: p.otherwise,
      status: p.status,
    }),
  },

  // -- Rewards -------------------------------------------------------------
  rewardGrants: {
    path: '/rewards',
    from: (r) => ({
      ...base(r),
      customer: r.customerName || fullName(r.customer),
      gift: r.gift,
      kind: r.kind,
      value: r.value ?? 0,
      eligibility: r.eligibility,
      assigned: d(r.assignedOn),
      due: d(r.dueOn),
      fieldOfficer: who(r.fieldOfficer),
      proof: r.proof,
      stage: r.stage,
    }),
    to: (p) => ({ gift: p.gift, kind: p.kind, value: p.value, stage: p.stage, proof: p.proof }),
  },

  referrals: {
    path: '/referrals',
    from: (r) => ({
      ...base(r),
      referrer: r.referrerName || fullName(r.referrer),
      referred: r.referredName,
      date: d(r.createdAt),
      status: r.status,
      reward: r.reward ?? 0,
      rewardKind: r.rewardKind,
      paid: r.paid,
    }),
    to: (p) => ({ status: p.status, reward: p.reward, paid: p.paid }),
  },

  /**
   * An offer, which is also how a coupon code is held.
   *
   * Everything but the name, code, kind, value and status used to be
   * dropped on the way out, so an offer saved from the panel had no dates,
   * no cap and no minimum spend — it was live for ever, to everyone, as
   * often as they liked. The website checks all of those before it takes a
   * code, so they have to survive the trip.
   */
  offers: {
    path: '/offers',
    from: (o) => ({
      ...base(o),
      name: o.name,
      code: o.couponCode,
      description: o.description,
      kind: o.kind,
      value: o.value ?? 0,
      maxDiscount: o.maxDiscount ?? 0,
      minSpend: o.minSpend ?? 0,
      appliesTo: o.appliesTo || [],
      plans: o.plans || [],
      startsOn: d(o.startsOn),
      endsOn: d(o.endsOn),
      used: o.used ?? 0,
      usageLimit: o.usageLimit ?? 0,
      status: o.status,
      flash: Boolean(o.flash),
      // Everyone, or Given: only the customers Sales gives it to from their lead.
      audience: o.audience || 'Everyone',
      givenCount: (o.givenTo || []).length,
    }),
    to: (p) => ({
      name: p.name,
      couponCode: p.code,
      audience: p.audience,
      description: p.description,
      kind: p.kind,
      value: num(p.value),
      maxDiscount: num(p.maxDiscount),
      minSpend: num(p.minSpend),
      appliesTo: p.appliesTo,
      plans: p.plans,
      startsOn: when(p.startsOn),
      endsOn: when(p.endsOn),
      usageLimit: num(p.usageLimit),
      status: p.status,
    }),
  },

  /**
   * Blog posts, as the website reads them.
   *
   * The body is the awkward part: the site draws a heading, then
   * paragraphs, then a bulleted list, per section. The panel's writing
   * screen works in plain text a person can type, so paragraphs and list
   * items are lines here and arrays on the server.
   */
  blogs: {
    path: '/blogs',
    from: (b) => ({
      ...base(b),
      title: b.title,
      slug: b.slug || '',
      category: b.category || 'guide',
      tag: b.tag || '',
      excerpt: b.excerpt || '',
      cover: b.coverUrl || '',
      readMins: b.readMins ?? 5,
      author: b.author || '',
      published: d(b.publishedOn),
      publishedOn: iso(b.publishedOn),
      latest: Boolean(b.latest),
      popular: Boolean(b.popular),
      views: b.views ?? 0,
      status: b.status || 'Draft',
      body: (b.body || []).map((sec) => ({
        h: sec.h || '',
        p: (sec.p || []).join('\n\n'),
        list: (sec.list || []).join('\n'),
      })),
      updated: dt(b.updatedAt),
    }),
    to: (p) => ({
      title: p.title,
      slug: p.slug,
      category: p.category,
      tag: p.tag,
      excerpt: p.excerpt,
      coverUrl: p.cover,
      readMins: num(p.readMins),
      author: p.author,
      publishedOn: when(p.publishedOn),
      latest: p.latest,
      popular: p.popular,
      status: p.status,
      body: Array.isArray(p.body)
        ? p.body.map((sec) => ({
            h: String(sec.h || '').trim(),
            p: String(sec.p || '')
              .split(/\n\s*\n/)
              .map((x) => x.trim())
              .filter(Boolean),
            list: String(sec.list || '')
              .split('\n')
              .map((x) => x.trim())
              .filter(Boolean),
          }))
        : undefined,
    }),
  },

  /**
   * The Grab Offers strip on the website's home page.
   *
   * A banner, not a coupon — see the model. The two bullet points are
   * one per line in the panel and an array on the server, the same way
   * a blog post's list is.
   */
  /**
   * The banner carousel at the top of the website.
   *
   * The figure is its own field because the design draws it enormous
   * and the words around it small; one sentence could not be drawn
   * that way, so the panel asks for the parts separately.
   */
  homeBanners: {
    path: '/home-banners',
    from: (b) => ({
      ...base(b),
      eyebrow: b.eyebrow || '',
      headline: b.headline || '',
      figure: b.figure || '',
      unit: b.unit || '',
      suffix: b.suffix || '',
      copy: b.copy || '',
      ctaLabel: b.ctaLabel || 'Book now',
      ctaHref: b.ctaHref || '/membership',
      cover: b.imageUrl || '',
      alt: b.alt || '',
      order: b.order ?? 0,
      status: b.status || 'Hidden',
      updated: dt(b.updatedAt),
    }),
    to: (p) => ({
      eyebrow: p.eyebrow,
      headline: p.headline,
      figure: p.figure,
      unit: p.unit,
      suffix: p.suffix,
      copy: p.copy,
      ctaLabel: p.ctaLabel,
      ctaHref: p.ctaHref,
      imageUrl: p.cover,
      alt: p.alt,
      order: num(p.order),
      status: p.status,
    }),
  },

  homeOffers: {
    path: '/home-offers',
    from: (o) => ({
      ...base(o),
      tab: o.tab,
      badge: o.badge || '',
      title: o.title,
      points: (o.points || []).join(NEWLINE),
      href: o.href || '/offers',
      cover: o.imageUrl || '',
      tone: o.tone || 'indigo',
      order: o.order ?? 0,
      status: o.status || 'Hidden',
      updated: dt(o.updatedAt),
    }),
    to: (p) => ({
      tab: p.tab,
      badge: p.badge,
      title: p.title,
      points:
        p.points === undefined
          ? undefined
          : String(p.points).split(NEWLINE).map((x) => x.trim()).filter(Boolean),
      href: p.href,
      imageUrl: p.cover,
      tone: p.tone,
      order: num(p.order),
      status: p.status,
    }),
  },
};

/** Collections the API knows about. Anything else stays on seed data. */
export const LIVE_COLLECTIONS = Object.keys(ADAPTERS);

export function fromApi(collection, doc) {
  const adapter = ADAPTERS[collection];
  return adapter ? adapter.from(doc) : doc;
}

export function toApi(collection, patch, ctx = {}) {
  const adapter = ADAPTERS[collection];
  if (!adapter) return patch;
  const body = adapter.to(patch, ctx);
  // Never send a key the caller did not actually set.
  Object.keys(body).forEach((k) => body[k] === undefined && delete body[k]);
  return body;
}

export function pathFor(collection) {
  return ADAPTERS[collection]?.path;
}

/** Where to look when the main path is closed to this role. */
export function fallbackPathFor(collection) {
  return ADAPTERS[collection]?.fallbackPath;
}
