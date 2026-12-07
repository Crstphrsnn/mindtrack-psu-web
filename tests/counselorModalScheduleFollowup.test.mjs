import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scheduleDateFromSearch } from '../src/utils/scheduleReminders.mjs';
import { planScheduleReminder } from '../server/scheduleReminderPlan.mjs';
const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
test('notification dates are valid, no external redirect or invalid calendar date', () => {
  assert.equal(scheduleDateFromSearch('?date=2026-11-28'), '2026-11-28');
  for (const date of ['2026-02-30','https://example.com','', '2026-13-01']) assert.equal(scheduleDateFromSearch(new URLSearchParams({date}).toString()), '');
});
test('tomorrow reminder carries the date but no confidential notes', () => {
  const reminder = planScheduleReminder({collection:'individualInventory',id:'i',counselorId:'c',today:'2026-11-27',record:{date:'2026-11-28',time:'10:00',status:'Follow-up Counseling',caseHistory:'private'}});
  assert.equal(reminder.data.appointmentDate,'2026-11-28');
  assert.equal(reminder.data.targetPath,'/schedule');
  assert.ok(!JSON.stringify(reminder).includes('private'));
});
test('walk-in details and transfer success use native dialog with independent scroll body', () => {
  const native = read('src/components/CounselorNativeDialog.jsx');
  assert.match(native,/dialog\.showModal\(\)/);
  assert.match(native,/onCancel=/);
  const inventory = read('src/pages/counselor/IndividualInventory.jsx');
  assert.match(inventory,/mt-inventory-dialog-body/);
  assert.match(inventory,/!isAdmin && <section[^>]*><h3>Confidential counseling documentation/);
  assert.match(read('src/pages/counselor/CounselorTransfers.jsx'),/transferConfirmation && <TransferSuccessDialog/);
});
