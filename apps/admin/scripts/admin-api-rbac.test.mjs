import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertPlainObject,
  DEFAULT_LOCATION_ID,
  PayloadValidationError,
  readRequiredString,
  readSafeInteger,
} from '@jerseytz/contracts';
import { serializeSafeJsonLd } from '@jerseytz/domain';
import {
  canStaffAccessLocation,
  initialSystemSettingsState,
  resolveStaffPermissions,
} from '../lib/settings/model.ts';

test('granular RBAC denies support & print roles from discounts, CMS publish, refunds, and foreign locations', () => {
  const settings = initialSystemSettingsState();
  const supportStaff = settings.staff.find(s => s.id === 'staff-support');
  const printStaff = settings.staff.find(s => s.id === 'staff-print');
  const ownerStaff = settings.staff.find(s => s.id === 'staff-owner');

  assert.ok(supportStaff && printStaff && ownerStaff);

  const supportPerms = resolveStaffPermissions(supportStaff, settings.roles);
  assert.equal(supportPerms.has('support.respond'), true);
  assert.equal(supportPerms.has('discounts.create'), false);
  assert.equal(supportPerms.has('cms.publish'), false);
  assert.equal(supportPerms.has('refunds.approve'), false);
  assert.equal(supportPerms.has('staff.invite'), false);

  const printPerms = resolveStaffPermissions(printStaff, settings.roles);
  assert.equal(printPerms.has('personalization.process'), true);
  assert.equal(printPerms.has('inventory.adjust'), false);
  assert.equal(canStaffAccessLocation(printStaff, settings.roles, DEFAULT_LOCATION_ID), true);
  assert.equal(canStaffAccessLocation(printStaff, settings.roles, 'loc-arusha-branch'), false);
  assert.equal(canStaffAccessLocation(ownerStaff, settings.roles, 'loc-arusha-branch'), true);
});

test('runtime payload validation and JSON-LD script escaping block malformed and XSS inputs', () => {
  assert.throws(() => assertPlainObject('not-an-object'), PayloadValidationError);
  assert.throws(() => readRequiredString({}, 'name'), PayloadValidationError);
  assert.throws(() => readSafeInteger({ value: -5 }, 'value', { min: 0 }), PayloadValidationError);

  const escaped = serializeSafeJsonLd({
    description: 'Official jersey </script><script>fetch("https://evil.example")</script>',
  });
  assert.equal(escaped.includes('</script>'), false);
  assert.equal(
    JSON.parse(escaped).description,
    'Official jersey </script><script>fetch("https://evil.example")</script>',
  );
});
