// The email a builder sends the client with the plan: what it is, why it matters,
// what the client needs to do (only what applies to them), and where it came from.
// Plain text, so it works in any email app and can be edited before sending.

import { KINDS } from './model.js';

const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const label = (s) => s.name || KINDS[s.kind] || 'a service';

export function clientActions(inv) {
  const S = inv.services || [];
  const out = [];

  const inMyName = S.filter((s) => s.accountOwner === 'builder');
  if (inMyName.length) out.push(`Let me move these into your own name, so they belong to you rather than to me: ${list(inMyName.map(label))}. I’ll need a few details from you to do it.`);

  const iPay = S.filter((s) => s.paidBy === 'builder');
  if (iPay.length) out.push(`Take over paying for ${list(iPay.map(label))}, so nothing stops if my payments stop.`);

  const builderOwnDomains = (inv.domains || []).filter((d) => d.origin === 'builder-own').map((d) => d.name);
  if (builderOwnDomains.length) out.push(`Let me transfer ${list(builderOwnDomains)} to an account in your name. Whoever holds a domain name is its legal owner, and it should be you.`);

  const noSecond = S.filter((s) => s.accountOwner === 'client' && s.secondAdmin !== 'yes' && s.paidBy !== 'free');
  if (noSecond.length) out.push(`Add me as a second person on ${list(noSecond.map(label))}, with a login of my own. Most services have a “team”, “users” or “members” page for this. Then no password needs to be shared, and you can remove me at any time.`);

  const regs = S.filter((s) => s.kind === 'registration' && s.accountOwner === 'client' && s.autoRenew !== 'yes');
  if (regs.length) out.push(`Turn on auto-renew for ${list(regs.map((s) => s.domain || label(s)))}, and check the card on the account is current. A domain name that lapses takes the website and email with it.`);

  const pm = inv.passwordsMethod || 'unknown';
  if (pm === 'client-own') out.push('Keep your own logins in a password manager rather than only in your browser, and print its recovery kit to keep with your important papers.');
  else if (!['shared-client'].includes(pm)) out.push('Set up a password vault in your own name and invite me, so the logins belong to you. The plan explains how, and sparekey.dev/passwords compares the options.');

  if (inv.twoFactor === 'builder-phone') out.push('Add your own phone to the sign-in codes (two-step sign-in, also called MFA) on the main accounts, so the codes don’t only come to me.');

  const ra = inv.project?.repoAccess;
  if (ra === 'builder-only' || ra === 'none') out.push('Give me somewhere to keep a copy of the website’s code that belongs to you: a shared folder in your Google Drive or Dropbox, or, if the site changes often, a free GitHub account. A new designer would need the code to change anything.');
  else if (ra === 'client-copy') out.push('Keep the copy of the website’s code I’ve put in your own storage. I’ll replace it when I make changes that matter. A new designer would need it to change anything.');

  for (const s of S) {
    if (s.notes && String(s.notes).trim()) out.push(`${label(s)}: ${String(s.notes).trim()}`);
  }
  return out;
}

export function clientEmail(inv) {
  const builderName = inv.builder?.name || '';
  const sign = first(builderName) || builderName;
  const who = first(inv.client?.name) || '';
  const site = inv.client?.organisation || inv.domains?.[0]?.name || 'your website';
  const S = inv.services || [];
  const dependsOnMe = S.some((s) => s.accountOwner === 'builder' || s.paidBy === 'builder');
  const actions = clientActions(inv);

  const subject = `Spare Key: website continuity plan for ${site}`;
  const lines = [
    who ? `Hi ${who},` : 'Hello,',
    '',
    `I’ve attached a Spare Key for ${site}: a website continuity plan. It’s the spare key to your website. It sets out what your website and email depend on, whose name each account is in, who pays for what, and what to do if I’m run over by a bus, or for any other reason can’t look after them. Please keep it somewhere safe and easy to find.`,
    '',
    dependsOnMe
      ? 'At the moment some of it depends on me. If I couldn’t be reached, parts of your website and email would eventually stop, and no one else would be able to get in to fix them.'
      : 'Everything is already in your own name, which is good. The steps below make sure someone can still get in and make changes if I can’t.',
    '',
  ];
  if (actions.length) {
    lines.push('What I need from you:', '');
    actions.forEach((a, i) => lines.push(`${i + 1}. ${a}`, ''));
    lines.push('None of this takes long, and I’m happy to do it together. Once it’s done, your website, email and domain names keep running whatever happens to me, and you can bring in someone else at any time without needing anything from me.', '');
  } else {
    lines.push('There’s nothing you need to do at the moment. Just keep the plan safe, and keep paying the services in your name.', '');
  }
  lines.push(
    'I made the plan with Spare Key (sparekey.dev), a free app developed by Jonathan Harbourne for anyone whose website depends on one person, whether they own the website or look after it. If you know someone in that position, it’s worth passing on. It needs no account and never asks for a password.',
    '',
    'Any questions, just ask.',
    '',
    sign || '',
  );
  return { subject, body: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n' };
}
