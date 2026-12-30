import {addAbortListener} from 'node:events';

const LISTENER_LIMITS = new WeakMap();

// Temporarily increase the maximum number of listeners on an eventEmitter
export const incrementMaxListeners = (eventEmitter, maxListenersIncrement, signal) => {
	const maxListeners = eventEmitter.getMaxListeners();
	if (maxListeners === 0 || maxListeners === Infinity) {
		LISTENER_LIMITS.delete(eventEmitter);
		return;
	}

	const previousLimit = LISTENER_LIMITS.get(eventEmitter);
	const listenerLimit = previousLimit?.maxListeners === maxListeners
		? previousLimit
		: {maxListeners, reservations: 0};
	LISTENER_LIMITS.set(eventEmitter, listenerLimit);
	listenerLimit.maxListeners += maxListenersIncrement;
	listenerLimit.reservations++;
	eventEmitter.setMaxListeners(listenerLimit.maxListeners);

	addAbortListener(signal, () => {
		// An explicit setMaxListeners() between reservation and cleanup supersedes the old limit.
		// Do not subtract stale reservations from the externally configured limit.
		if (LISTENER_LIMITS.get(eventEmitter) !== listenerLimit) {
			return;
		}

		if (eventEmitter.getMaxListeners() !== listenerLimit.maxListeners) {
			LISTENER_LIMITS.delete(eventEmitter);
			return;
		}

		listenerLimit.maxListeners -= maxListenersIncrement;
		listenerLimit.reservations--;
		eventEmitter.setMaxListeners(listenerLimit.maxListeners);

		if (listenerLimit.reservations === 0) {
			LISTENER_LIMITS.delete(eventEmitter);
		}
	});
};
