import { expect, it } from 'vitest';
import { packagePurposeParts, packagePurposeVisible } from './package-purpose';

it.each([
  'Swimming Lesson Budget Checklist: 8 Pre-Booking Checks',
  'Coffee Grinder Savings Target Worked Example: $360 Goal Over 9 Months at $40 Monthly',
  'Race-Day Budget Worksheet (Confirmed Costs Only)',
])('preserves complete qualified purpose independently of DOM order: %s', (label) => {
  const { primary, qualification } = packagePurposeParts(label);
  expect(qualification).not.toBe('');
  expect(packagePurposeVisible(label, [primary, 'budgettrellis.com', qualification])).toBe(true);
  expect(packagePurposeVisible(label, [primary])).toBe(false);
});
it('keeps the comparison subject and complete intent in separate visible regions', () => {
  const label = 'Laundromat vs Laundry Pickup Cost Comparison for the Same Household Laundry Task';
  const p = packagePurposeParts(label, ['Laundromat', 'Laundry Pickup']);
  expect(p).toEqual({
    primary: 'Laundromat vs Laundry Pickup',
    qualification: 'Cost Comparison for the Same Household Laundry Task',
  });
  expect(packagePurposeVisible(label, [p.qualification, p.primary])).toBe(true);
});
it('wrong subject, operation, period or numeric result still fails', () => {
  const label =
    'Coffee Grinder Savings Target Worked Example: $360 Goal Over 9 Months at $40 Monthly';
  for (const changed of [
    label.replace('Grinder', 'Maker'),
    label.replace('Savings Target', 'Spending Limit'),
    label.replace('9 Months', '8 Months'),
    label.replace('$40', '$45'),
  ])
    expect(packagePurposeVisible(label, [changed])).toBe(false);
});
