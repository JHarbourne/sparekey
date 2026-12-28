import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { emptyInventory, servicesFromLookup } from '../lib/model.js';
import { assessRisks } from '../lib/risks.js';
import { buildHandover } from '../lib/docgen.js';

// Use the same vendored copy of docx the browser uses, so the test needs no install.
function vendoredDocx() {
  vm.runInThisContext(readFileSync(new URL('../vendor/docx.iife.js', import.meta.url), 'utf8'));
  return globalThis.docx;
}
const docx = vendoredDocx();

test('builds a valid Word document for the Tollesbury example', async () => {
  const inv = emptyInventory();
  Object.assign(inv.client, { name: 'Anita', organisation: 'Tollesbury Arts Trail' });
  inv.builder.name = 'Jonathan Harbourne';
  const lk = {
    domain: 'tollesbury.art', registration: { registrar: 'GoDaddy.com, LLC', expires: '2027-02-10T00:00:00Z' },
    dnsHost: 'GoDaddy', webHost: 'Vercel', emailHost: 'Own mail server on Amazon Web Services (a server someone manages)',
    senders: ['Amazon SES', 'Brevo'], spf: 'v=spf1 include:amazonses.com ~all', dmarc: null, certificate: null,
  };
  inv.domains = [{ name: 'tollesbury.art', lookup: lk }];
  inv.services = servicesFromLookup(lk).map((s) => ({ ...s, accountOwner: 'builder', paidBy: 'builder' }));
  const buf = await buildHandover(inv, assessRisks(inv), docx, true);
  assert.ok(buf.length > 5000);
  writeFileSync(join(tmpdir(), 'sparekey-example-handover.docx'), buf);
});

test('the plan uses named styles and says it was made with Spare Key', async () => {
  const { execFileSync } = await import('node:child_process');
  const inv = emptyInventory();
  inv.client.name = 'Simon'; inv.builder.name = 'Jonathan';
  const file = join(tmpdir(), 'sparekey-styles.docx');
  writeFileSync(file, await buildHandover(inv, [], docx, true));
  const styles = execFileSync('unzip', ['-p', file, 'word/styles.xml']).toString();
  for (const id of ['Normal', 'Title', 'Subtitle', 'Heading1', 'Heading2', 'ListParagraph', 'TableText']) {
    assert.equal((styles.match(new RegExp(`w:styleId="${id}"`, 'g')) || []).length, 1, `${id} defined once`);
  }
  const body = execFileSync('unzip', ['-p', file, 'word/document.xml']).toString();
  assert.match(body, /Spare Key/);
  assert.match(body, /sparekey\.dev/);
});
