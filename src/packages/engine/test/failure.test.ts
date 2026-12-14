import { PageLoadError } from '@heron/adapters';
import { expect, it } from 'vitest';
import { explain } from '../src/failure.js';

const url = 'https://shop.test/';

it.each([
  ['a store that stops answering', new PageLoadError('failed', '', { url, answered: false })],
  ['a page that is refused', new PageLoadError('status', '', { url, status: 403, answered: true })],
])('blames the environment for %s only until a page has loaded', (_, err) => {
  expect(explain(err, { pageLoaded: false }).cause).toBe('environment');
  expect(explain(err, { pageLoaded: true }).cause).toBe('unclear');
});

it.each([
  ['error', new PageLoadError('status', '', { url, status: 502, answered: true, elsewhere: true })],
  ['delay', new PageLoadError('timeout', '', { url, answered: false, elsewhere: true })],
  ['lost connection', new PageLoadError('failed', '', { url, answered: false, elsewhere: true })],
])("never blames the store for another host's %s", (_, err) => {
  expect(explain(err, { pageLoaded: true }).cause).toBe('unclear');
});

it('does not go by the wording of an error', () => {
  expect(explain(new Error('The store answered 500, timeout'), { pageLoaded: true }).cause).toBe('unclear');
});
