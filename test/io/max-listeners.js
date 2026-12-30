import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setImmediate} from 'node:timers/promises';
import test from 'node:test';
import {incrementMaxListeners} from '../../lib/utils/max-listeners.js';

// eslint-disable-next-line unicorn/prefer-event-target
const createEmitter = (maxListeners = 10) => new EventEmitter().setMaxListeners(maxListeners);

const reserveListeners = (emitter, count) => {
	const controller = new AbortController();
	incrementMaxListeners(emitter, count, controller.signal);
	return controller;
};

for (const maxListeners of [0, 2, 8, 100, Infinity]) {
	test(`Retains externally configured listener limit ${maxListeners} on cleanup`, async () => {
		const emitter = createEmitter();
		const controller = reserveListeners(emitter, 3);
		assert.equal(emitter.getMaxListeners(), 13);
		emitter.setMaxListeners(maxListeners);
		controller.abort();
		await setImmediate();
		assert.equal(emitter.getMaxListeners(), maxListeners);
	});
}

for (const reverseOrder of [false, true]) {
	test(`Restores overlapping reservations (reverse release: ${reverseOrder})`, async () => {
		const emitter = createEmitter();
		const first = reserveListeners(emitter, 2);
		const second = reserveListeners(emitter, 3);
		assert.equal(emitter.getMaxListeners(), 15);
		const [earlier, later] = reverseOrder ? [second, first] : [first, second];
		earlier.abort();
		await setImmediate();
		assert.equal(emitter.getMaxListeners(), reverseOrder ? 12 : 13);
		later.abort();
		await setImmediate();
		assert.equal(emitter.getMaxListeners(), 10);
	});
}

test('Does not release old reservations into a new externally configured listener limit', async () => {
	const emitter = createEmitter();
	const first = reserveListeners(emitter, 2);
	const second = reserveListeners(emitter, 3);
	emitter.setMaxListeners(5);
	const third = reserveListeners(emitter, 4);
	assert.equal(emitter.getMaxListeners(), 9);
	second.abort();
	first.abort();
	await setImmediate();
	assert.equal(emitter.getMaxListeners(), 9);
	third.abort();
	await setImmediate();
	assert.equal(emitter.getMaxListeners(), 5);
});

for (const maxListeners of [0, Infinity]) {
	test(`Leaves an unlimited listener count of ${maxListeners} unchanged`, async () => {
		const emitter = createEmitter(maxListeners);
		const controller = reserveListeners(emitter, 3);
		assert.equal(emitter.getMaxListeners(), maxListeners);
		controller.abort();
		await setImmediate();
		assert.equal(emitter.getMaxListeners(), maxListeners);
	});
}

test('Releases a reservation when its signal is already aborted', async () => {
	const emitter = createEmitter();
	const controller = new AbortController();
	controller.abort();
	incrementMaxListeners(emitter, 3, controller.signal);
	await setImmediate();
	assert.equal(emitter.getMaxListeners(), 10);
});

test('Discards old reservations when a new operation observes an externally unlimited limit', async () => {
	const emitter = createEmitter();
	const first = reserveListeners(emitter, 3);
	emitter.setMaxListeners(0);
	const unlimited = reserveListeners(emitter, 1);
	assert.equal(emitter.getMaxListeners(), 0);
	emitter.setMaxListeners(13);
	const second = reserveListeners(emitter, 2);
	assert.equal(emitter.getMaxListeners(), 15);
	first.abort();
	unlimited.abort();
	await setImmediate();
	assert.equal(emitter.getMaxListeners(), 15);
	second.abort();
	await setImmediate();
	assert.equal(emitter.getMaxListeners(), 13);
});
