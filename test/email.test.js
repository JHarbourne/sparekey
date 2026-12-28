import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyInventory } from '../lib/model.js';
import { clientEmail, clientActions } from '../lib/email.js';

function simon() {
  const inv = emptyInventory();
  Object.assign(inv.client, { name: 'Simon Edge', organisation: 'simon-edge.com', email: 'simon@simon-edge.com' });
  inv.builder.name = 'Jonathan Harbourne';
  inv.domains = [{ name: 'simon-edge.com', origin: 'client' }];
  inv.services = [
    { id: 'r', kind: 'registration', name: 'simon-edge.com registration', domain: 'simon-edge.com', accountOwner: 'client', secondAdmin: 'unknown', paidBy: 'client', autoRenew: 'unknown' },
    { id: 'e', kind: 'email', name: 'Email at simon-edge.com', accountOwner: 'client', secondAdmin: 'no', paidBy: 'client', notes: 'Billed through Wix until May. Ask Wix to move it to Google before then.' },
    { id: 'g', kind: 'other', name: 'Google Search Console', accountOwner: 'client', secondAdmin: 'unknown', paidBy: 'free', autoRenew: 'na' },
  ];
  Object.assign(inv, { passwordsMethod: 'client-own', twoFactor: 'own-codes' });
  inv.project = { type: 'code', stack: [], repoAccess: 'client-copy' };
  return inv;
}

test('the client email names the app, the reason and only the steps that apply', () => {
  const { subject, body } = clientEmail(simon());
  assert.match(subject, /^Spare Key: website continuity plan for simon-edge\.com$/);
  assert.match(body, /run over by a bus/);
  assert.match(body, /^Hi Simon,/);
  assert.match(body, /Spare Key \(sparekey\.dev\)/);
  assert.match(body, /Everything is already in your own name/);
  assert.match(body, /Add me as a second person on simon-edge\.com registration and Email at simon-edge\.com/);
  assert.match(body, /Turn on auto-renew for simon-edge\.com/);
  assert.match(body, /Wix/);
  assert.match(body, /copy of the website’s code I’ve put in your own storage/);
  assert.doesNotMatch(body, /Google Search Console, with a login/); // free services aren't asked about
  assert.doesNotMatch(body, /password vault/);
  assert.doesNotMatch(body, /—/); // no em dashes
  assert.match(body, /Jonathan\n$/);
});

test('accounts in the builder’s name come first', () => {
  const inv = simon();
  inv.services[0].accountOwner = 'builder';
  inv.services[0].paidBy = 'builder';
  const a = clientActions(inv);
  assert.match(a[0], /move these into your own name/);
  assert.match(a[1], /Take over paying/);
  assert.match(clientEmail(inv).body, /some of it depends on me/);
});
