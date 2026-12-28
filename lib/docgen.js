// Builds the Word handover document in the browser (uses the global `docx`
// from vendor/docx.iife.js). Can also run in Node by passing the docx module.

import { KINDS, WHO, YESNO, PAID_BY, DOMAIN_STATUS, REPO_ACCESS, PASSWORD_METHODS, TWO_FACTOR, BACKUP_METHODS, BACKUP_TESTED, BACKUP_WHERE, BACKUP_FREQUENCY, BACKUP_KEEP, contactOf } from './model.js';
import { POLICY } from './policy.js';
import { groupRisks } from './risks.js';

const NAVY = '1F3A5F';
const GREY = '5A6472';
const FONT = 'Arial';
const W = 9026; // A4 text width with 2.54 cm margins

const IF_UNPAID = {
  registration: 'The website, email and every address on the domain stop working. After a short grace period anyone can buy the name.',
  dns: 'Usually nothing immediately, but no one can change where the domain points.',
  website: 'The website goes offline.',
  email: 'Email stops arriving, and stored messages may be lost.',
  sending: 'Newsletters, notifications or outgoing mail stop being sent.',
  database: 'The app stops working and its content may be lost.',
  code: 'Usually nothing at first, but changes to the site may become impossible.',
  cms: 'No one can edit the site’s content, and stored content may be lost.',
  analytics: 'Visit counts stop. The site keeps working.',
  api: 'The feature that uses it stops working.',
};
const HELPER = {
  registration: 'Domain names can be moved to another customer account at the same registrar, or transferred to another registrar. Whoever holds the account, or their executor, has to authorise it. Put the domains in the client’s own name and turn on auto-renew.',
  dns: 'If the domain settings are moved, every record must be copied across, especially the email (MX) records, or email stops.',
  website: 'Most hosts can transfer a site or project to another account. Keep a copy of the code and content somewhere the client controls.',
  email: 'Set up a mail service in the client’s own name, recreate the addresses, copy existing mail across, then change the domain’s MX records to point at the new service.',
  sending: 'Transfer the sending account, or open a new one and update the domain’s SPF and DKIM records.',
  database: 'Export the data regularly and keep a copy outside the hosting account. Most services can transfer a project to another account.',
  code: 'The code is what a new developer needs first. It should be in a repository the client owns or can reach, such as a GitHub organisation, with the builder as a member rather than the owner.',
  cms: 'Make sure the client has their own login to edit content, and that the CMS account is in their name.',
  analytics: 'Move the analytics account into the client’s name, or close it if no one looks at it.',
  api: 'Each key belongs to an account. Move the account into the client’s name, record when the key expires, and keep the key itself in the shared password vault, not in this document.',
};

const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export async function buildHandover(inv, risks, lib = globalThis.docx, asBuffer = false) {
  if (!lib) throw new Error('The Word library has not loaded yet. Try again in a moment.');
  const {
    Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType,
    ShadingType, BorderStyle, AlignmentType, LevelFormat, Footer, PageNumber,
  } = lib;

  const builder = inv.builder.name || 'your web builder';
  const clientName = inv.client.name || inv.client.organisation || 'the client';
  const orgTitle = inv.client.organisation || inv.client.name || 'Your website and email';

  // "text [[gap]] **bold**" -> runs; gaps are shaded yellow for the builder to fill in
  const runs = (text, base = {}) => {
    const out = [];
    const re = /(\[\[.+?\]\]|\*\*.+?\*\*)/g;
    let last = 0; let m;
    const t = String(text ?? '');
    while ((m = re.exec(t))) {
      if (m.index > last) out.push(new TextRun({ text: t.slice(last, m.index), ...base }));
      const tok = m[0];
      if (tok.startsWith('[[')) out.push(new TextRun({ text: `[${tok.slice(2, -2)}]`, shading: { type: ShadingType.CLEAR, fill: 'FFF200', color: 'auto' }, ...base }));
      else out.push(new TextRun({ text: tok.slice(2, -2), ...base, bold: true }));
      last = m.index + tok.length;
    }
    if (last < t.length) out.push(new TextRun({ text: t.slice(last), ...base }));
    return out;
  };
  const gap = (v, what) => (v && String(v).trim() ? v : `[[${what}]]`);
  // Every paragraph uses one of a few named styles (Title, Subtitle, Heading 1, Heading 2, Normal,
  // List Paragraph, Table Text), defined once below, so the document can be restyled in Word.
  const P = (t) => new Paragraph({ style: 'Normal', children: runs(t) });
  const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] });
  const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
  const numConfigs = [];
  let nref = 0;
  const numbered = (items) => {
    const ref = `n${nref++}`;
    numConfigs.push({ reference: ref, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 460, hanging: 320 } } } }] });
    return items.map((t) => new Paragraph({ style: 'ListParagraph', numbering: { reference: ref, level: 0 }, children: runs(t) }));
  };
  const bullet = (t) => new Paragraph({ style: 'ListParagraph', numbering: { reference: 'bullets', level: 0 }, children: runs(t) });
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'C9D1DB' };
  const borders = { top: line, bottom: line, left: line, right: line };
  const table = (headers, rows, widths) => {
    const cell = (t, head, i) => new TableCell({
      borders, width: { size: widths[i], type: WidthType.DXA },
      shading: head ? { fill: 'E8EEF5', type: ShadingType.CLEAR, color: 'auto' } : undefined,
      margins: { top: 80, bottom: 80, left: 110, right: 110 },
      children: [new Paragraph({ style: 'TableText', children: runs(t, head ? { bold: true } : {}) })],
    });
    return [
      new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: widths, rows: [
        new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, true, i)) }),
        ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, false, i)) })),
      ] }),
      new Paragraph({ style: 'Normal', children: [] }),
    ];
  };
  const callout = (title, lines) => [
    new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [W], rows: [new TableRow({ children: [new TableCell({
      width: { size: W, type: WidthType.DXA },
      borders: { top: line, bottom: line, right: line, left: { style: BorderStyle.SINGLE, size: 12, color: NAVY } },
      shading: { fill: 'F3F6FA', type: ShadingType.CLEAR, color: 'auto' },
      margins: { top: 140, bottom: 140, left: 200, right: 200 },
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 0 }, children: [new TextRun(title)] }),
        ...lines.map((l) => P(l)),
      ],
    })] })] }),
    new Paragraph({ style: 'Normal', children: [] }),
  ];

  const S = inv.services;
  const byBuilder = S.filter((s) => s.accountOwner === 'builder' || s.paidBy === 'builder');
  const paidByBuilder = S.filter((s) => s.paidBy === 'builder');
  const ownMail = S.filter((s) => s.kind === 'email' && /^Own mail server/.test(s.provider));
  const domains = [...new Set([...inv.domains.map((d) => d.name), ...S.filter((s) => s.kind === 'registration').map((s) => s.domain)])].filter(Boolean);
  const high = risks.filter((r) => r.level === 'high');
  const who = (v) => (v ? WHO[v] : '[[not recorded]]');

  const short = [];
  short.push(byBuilder.length
    ? `**Some of it depends on ${builder}.** ${byBuilder.length} of the ${S.length} services are in ${builder}’s name or paid by ${builder}. They will keep running for a while, but would eventually stop if ${builder}’s payments stopped.`
    : '**Everything is in your own name and paid by you.** If you keep paying, nothing should stop.');
  if (ownMail.length) short.push('**Email is the most fragile part.** It runs on a server someone looks after personally. If that stops, email stops, possibly without warning.');
  if (domains.length) short.push(`**Hold on to the domain names** (${domains.join(', ')}). If they lapse, everything on them stops, and anyone could buy them and use them for inappropriate content associated with your name.`);
  short.push(high.length ? `**There ${high.length === 1 ? 'is 1 serious issue' : `are ${high.length} serious issues`} to fix** (section 6).` : '**No serious issues were found** when this was written.');

  const firstWeek = [
    `Contact ${gap(inv.emergency.name && `${inv.emergency.name}${inv.emergency.relationship ? ` (${inv.emergency.relationship})` : ''}, ${contactOf(inv.emergency)}`, 'emergency contact: name and contact details')}, who can give you or your helper access to ${builder}’s accounts.`,
  ];
  if (paidByBuilder.length) {
    const names = [];
    for (const s of paidByBuilder) {
      const n = /^Own mail server/.test(s.provider) ? 'the mail server' : String(s.provider || s.name).replace(/(\.com)?,?\s*(LLC|Inc\.?|Ltd\.?|Limited)$/i, '').trim();
      if (n && !names.some((x) => x.toLowerCase() === n.toLowerCase())) names.push(n);
    }
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    firstWeek.push(`Ask them to keep paying for ${list} until those services are in your own name.`);
  }
  if (S.some((s) => s.kind === 'email')) firstWeek.push('Keep your own copy of any email you need, in a folder on your own computer rather than on the mail server.');
  firstWeek.push(inv.helper.name
    ? `Contact ${inv.helper.name} (${gap(contactOf(inv.helper), 'contact details')}), who has agreed to help with the technical side.`
    : 'Find someone with web experience to help move things into your own name (section 4).');

  // How the site is built, for the next developer.
  const pick = (map, v, what) => (v && v !== 'unknown' && map[v] ? map[v].charAt(0).toLowerCase() + map[v].slice(1) : `[[${what}]]`);
  const proj = inv.project || {};
  const type = proj.type || 'unknown';
  const wp = type === 'wordpress' ? proj.wordpress : null;
  const codeLine = type === 'builder' || (type === 'wordpress' && !proj.repo)
    ? ''
    : ` The ${type === 'wordpress' ? 'custom theme or plugin code' : 'code'} is at ${gap(proj.repo, 'where the code is')}. Who can reach it: ${pick(REPO_ACCESS, proj.repoAccess, 'who can reach the code')}.`;
  const MADE = { builder: 'Made with a site builder.', wordpress: 'Made with WordPress.', code: 'Built from code.', other: 'Made with a content editor or system.' };
  const made = MADE[type] ? `${MADE[type]} ` : '';
  const howBuilt = (type !== 'unknown' || proj.stack?.length || proj.repo || (proj.repoAccess && proj.repoAccess !== 'unknown'))
    ? [
      H2('How it’s built'),
      P(`${made}${proj.stack?.length ? `${proj.stack.join(', ')}${proj.hosting ? `, hosted on ${proj.hosting}` : ''}.` : ''}${codeLine}`),
      ...(wp ? [
        P(`WordPress ${wp.version || '[[version]]'}${wp.php ? ` on PHP ${wp.php}` : ''}. Theme: ${wp.theme ? `${wp.theme.name}${wp.theme.version ? ` ${wp.theme.version}` : ''}${wp.theme.parent ? `, a child of ${wp.theme.parent}` : ''}` : '[[theme]]'}.${wp.inactive ? ` ${wp.inactive} more plugin${wp.inactive === 1 ? ' is' : 's are'} installed but switched off.` : ''}`),
        ...(wp.plugins.length ? table(['Plugin', 'Version', 'Updates'],
          wp.plugins.map((p) => [p.name, `${p.version}${p.latest ? ` (${p.latest} available)` : ''}`, p.autoUpdate === 'on' ? 'Automatic' : p.autoUpdate === 'off' ? '**By hand**' : '']),
          [5226, 2000, 1800]) : []),
      ] : []),
    ]
    : [];
  const kindsPresent = [...new Set(S.map((s) => s.kind))].filter((k) => HELPER[k]);
  const today = fmt(new Date().toISOString());

  const children = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun('Spare Key')] }),
    new Paragraph({ style: 'Subtitle', children: [new TextRun(`Website continuity plan for ${orgTitle}  |  ${today}`)] }),
    P(`This is the spare key to your website. It explains what your website and email depend on, who pays for what, and what to do if ${builder} is run over by a bus, or for any other reason can no longer look after them. Keep it somewhere safe and easy to find. The first sections need no technical knowledge. The later ones are for whoever you ask to help.`),
    P(`In this plan, **the client** means ${clientName}${inv.client.organisation && inv.client.name ? ` (${inv.client.organisation})` : ''}, who owns the website. **The builder** means ${builder}, who built it and looks after it.`),
    P(`The plan was made with **Spare Key**, a free app at sparekey.dev developed by Jonathan Harbourne. Website owners and the people who build and look after their sites can both use it. If you know someone else whose website depends on one person, tell them about it. It’s free, needs no account and never asks for a password.`),
    P('There are no passwords in this document, on purpose. Section 5 says where they are kept.'),
    ...callout('The short version', short),

    H1('1. In the first week'),
    ...numbered(firstWeek),

    H1('2. What there is'),
    ...(S.length ? table(['Part', 'What it does', 'Where it runs', 'In whose name'],
      S.map((s) => [`**${s.name || KINDS[s.kind]}**`, s.purpose || KINDS[s.kind], gap(s.provider, 'provider'), who(s.accountOwner)]),
      [2100, 3000, 2226, 1700]) : [P('[[No services recorded yet]]')]),

    H1('3. Who pays, and what happens if the money stops'),
    ...(S.length ? table(['Service', 'Paid by', 'Renews', 'If it goes unpaid'],
      S.map((s) => [
        `**${s.name || KINDS[s.kind]}**${s.cost ? ` (${s.cost})` : ''}`,
        s.paidBy ? PAID_BY[s.paidBy] : '[[not recorded]]',
        s.paidBy === 'free' ? 'Doesn’t renew' : s.renews ? `${fmt(s.renews)}${s.autoRenew === 'yes' ? ', auto-renews' : ''}` : (s.kind === 'registration' ? '[[renewal date]]' : ''),
        s.paidBy === 'free' ? 'Nothing to pay. Make sure the account is in your name, so it isn’t lost if the person who set it up leaves.' : s.paidBy === 'client' ? `You control this. Keep your payment details up to date. ${IF_UNPAID[s.kind] || ''}` : (IF_UNPAID[s.kind] || '[[what stops]]'),
      ]), [2300, 1500, 1800, 3426]) : []),

    H1('4. What a helper would need to do'),
    ...howBuilt,
    ...(kindsPresent.length ? kindsPresent.flatMap((k) => [H2(KINDS[k]), P(HELPER[k])]) : [P('[[Add guidance for your helper]]')]),
    P('The aim is for every service to be in your own name, with at least two people able to manage it.'),

    H1('5. Access, passwords and backups'),
    bullet(`**Logins:** ${pick(PASSWORD_METHODS, inv.passwordsMethod, 'how the logins are kept')}${inv.passwordsLocation ? ` (${inv.passwordsLocation})` : ''}. There are no passwords in this document.`),
    bullet(`**Sign-in codes** (two-step sign-in, also called MFA) go to: ${pick(TWO_FACTOR, inv.twoFactor, 'whose phone or key gets the codes')}.`),
    bullet(`**Backups:** ${pick(BACKUP_METHODS, inv.backupMethod, 'how backups are kept')}${inv.backupsLocation ? ` (${inv.backupsLocation})` : ''}. ${['none', 'git'].includes(inv.backupMethod) ? '' : ` Kept: ${pick(BACKUP_WHERE, inv.backupWhere, 'where the copies are')}. How often: ${pick(BACKUP_FREQUENCY, inv.backupFrequency, 'how often').toLowerCase()}. Goes back: ${pick(BACKUP_KEEP, inv.backupKeep, 'how far back').toLowerCase()}.`} Last test restore: ${pick(BACKUP_TESTED, inv.backupTested, 'when a backup was last restored')}.`),
    P('What we recommend: the logins in a password vault you own, sign-in codes that reach you too, and automatic backups to your own storage, restored once a year to check they work. More at sparekey.dev/passwords.'),
    ...(inv.passwordsMethod === 'client-own' ? [
      P(`**You keep your own logins**, and ${builder} signs in to each account with their own, so no password needs to change hands. Keep yours in a password manager rather than only in a browser, print its recovery kit, and keep it with your important papers, not on the computer. If a service only allows one login, share it with ${builder} through a vault you own rather than by email.`),
    ] : inv.passwordsMethod === 'shared-client' ? [] : [
      P(`**Set up your own password vault.** This is the most useful thing you can do. Whoever sets up a vault owns it, so it needs to be you or someone in your organisation, not ${builder}.`),
      ...numbered([
        'Choose a password manager. If you and your builder both use Apple devices, a shared group in Apple’s Passwords app is free. A free Bitwarden organisation works for two people on any device. A business, charity or club should use 1Password Teams or Bitwarden Teams.',
        'Set it up in your organisation’s name, with an email address the organisation controls, and pay with the organisation’s card. Make a second trusted person an admin too.',
        `Invite ${builder} as a member. You can remove them at any time, and the logins stay with you.`,
        `Ask ${builder} to move in the logins and recovery codes for every service in this plan.`,
        'Print the recovery kit and keep it with your important papers, not on the computer.',
      ]),
    ]),
    ...(S.length ? [P('Who can manage each service:'), ...table(['Service', 'Account holder', 'Second admin?'],
      S.map((s) => [s.name || KINDS[s.kind], who(s.accountOwner), s.secondAdmin === 'yes' ? 'Yes' : s.secondAdmin === 'no' ? '**No**' : '[[check]]']),
      [4226, 2600, 2200])] : []),

    H1('6. Things to fix'),
    ...(risks.length
      ? [P(`Checked on ${today}. The most serious are listed first.`), ...groupRisks(risks, builder).map((r) => bullet(`**${r.level === 'high' ? 'Serious' : r.level === 'medium' ? 'Fix soon' : 'Check'}: ${r.title}.** ${r.detail}`))]
      : [P('Nothing needed fixing when this was written.')]),

    H1('7. Domain names'),
    P('A domain name that lapses can be bought by anyone, along with every link and search listing it has built up. Old addresses are the ones that lapse quietly.'),
    ...(inv.domains.length ? table(['Domain', 'Registered by', 'The plan', 'Renews'],
      inv.domains.map((d) => [`**${d.name}**`, ({ client: 'The client', 'builder-client': `${builder}, in the client’s name`, 'builder-own': `**${builder}, in their own name or account**`, previous: 'A previous developer or agency' })[d.origin] || '[[who registered it]]', DOMAIN_STATUS[d.status || 'active'], d.lookup?.registration?.expires ? fmt(d.lookup.registration.expires) : '[[renewal date]]']),
      [2600, 2800, 1926, 1700]) : []),
    ...((inv.oldDomains || []).length ? [P('Addresses the organisation used to use:'), ...table(['Old address', 'Still yours?', 'What we found'],
      inv.oldDomains.map((o) => {
        const lk = o.lookup; const reg = lk?.registration;
        const found = !lk ? '[[not checked]]' : lk.notRegistered ? 'Not registered. Anyone can register it.'
          : `Registered${reg?.registrar ? ` with ${reg.registrar}` : ''}${reg?.created ? ` on ${fmt(reg.created)}` : ''}${o.stoppedYear ? `. You stopped using it in ${o.stoppedYear}.` : '.'}`;
        return [`**${o.name}**`, YESNO[o.stillOurs] || 'Not sure', found];
      }), [2800, 1500, 4726])] : []),
    P('**A domain policy to adopt.** Most policies say who may buy a domain and who pays. Few say what happens when you stop using one. The full version, with the questions to answer, is at sparekey.dev/domain-policy.'),
    ...POLICY.map(([h, t]) => bullet(`**${h}.** ${t}`)),

    H1('8. Contacts'),
    ...table(['Who', 'Why', 'Contact'], [
      [gap(inv.emergency.name, 'emergency contact'), `Access to ${builder}’s accounts and passwords.`, gap(contactOf(inv.emergency), 'contact details')],
      [gap(inv.helper.name, 'technical helper'), 'Can take the technical work over.', gap(contactOf(inv.helper), 'contact details')],
      [builder, 'Built and looks after the website.', gap(contactOf(inv.builder), 'contact details')],
    ], [2600, 3626, 2800]),
    ...(inv.notes ? [H1('Notes'), ...String(inv.notes).split(/\n+/).map(P)] : []),
    P(`${builder} will update this document when something important changes.`),
  ];

  const doc = new Document({
    creator: builder,
    title: `${orgTitle}: website continuity plan`,
    styles: {
      // A small set of named styles. Change one in Word (Format, Style) and every matching
      // paragraph follows. Fonts are set on Normal and the defaults, so Word, Pages and
      // Google Docs all show Arial rather than their own fallback.
      default: {
        document: { run: { font: FONT, size: 22, color: '222222' }, paragraph: { spacing: { after: 160, line: 300 } } },
        title: { run: { font: FONT, size: 44, bold: true, color: NAVY }, paragraph: { spacing: { after: 120 } } },
        heading1: { run: { font: FONT, size: 30, bold: true, color: NAVY }, paragraph: { spacing: { before: 400, after: 160 }, keepNext: true } },
        heading2: { run: { font: FONT, size: 23, bold: true, color: NAVY }, paragraph: { spacing: { before: 240, after: 80 }, keepNext: true } },
        listParagraph: { run: { font: FONT, size: 22 }, paragraph: { spacing: { after: 100, line: 300 } } },
      },
      paragraphStyles: [
        { id: 'Normal', name: 'Normal', quickFormat: true, run: { font: FONT, size: 22, color: '222222' }, paragraph: { spacing: { after: 160, line: 300 } } },
        { id: 'Subtitle', name: 'Subtitle', basedOn: 'Normal', next: 'Normal', quickFormat: true,
          run: { color: GREY, size: 21 }, paragraph: { spacing: { after: 400 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: NAVY, space: 8 } } } },
        { id: 'TableText', name: 'Table Text', basedOn: 'Normal', quickFormat: true, run: { size: 19 }, paragraph: { spacing: { after: 0, line: 264 } } },
      ],
    },
    numbering: { config: [
      { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 460, hanging: 280 } } } }] },
      ...numConfigs,
    ] },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1300, left: 1440, right: 1440 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new TextRun({ text: `${orgTitle}: continuity plan  |  Confidential  |  Made with Spare Key (sparekey.dev)  |  Page `, size: 16, color: GREY }),
        new TextRun({ children: [PageNumber.CURRENT], size: 16, color: GREY }),
      ] })] }) },
      children,
    }],
  });
  return asBuffer ? Packer.toBuffer(doc) : Packer.toBlob(doc);
}
