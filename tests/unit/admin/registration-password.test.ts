import test from 'node:test';
import assert from 'node:assert/strict';
import { registrationPasswordError } from '../../../shared/lib/registrationPassword';

test('registration requires all five password conditions', () => {
  for (const password of ['Aa1234!', 'abcdefgh1!', 'ABCDEFGH1!', 'Abcdefgh!', 'Abcdefg1', 'Abcdef1 ']) {
    assert.ok(registrationPasswordError(password));
  }
  assert.equal(registrationPasswordError('Abcdef1!'), '');
  assert.equal(registrationPasswordError('ĐộcGiả1_'), '');
});

test('registration rejects passwords longer than the bcrypt input limit in bytes', () => {
  assert.equal(registrationPasswordError('Aa1!' + 'á'.repeat(34)), '');
  assert.ok(registrationPasswordError('Aa1!' + 'á'.repeat(35)));
});
