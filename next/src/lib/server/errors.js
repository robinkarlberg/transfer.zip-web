function createLogBuilder(level, error) {
  // Spreading alone loses an Error's message and stack (not enumerable) and splits a string into characters.
  const data = typeof error === "string"
    ? { message: error }
    : error instanceof Error ? { ...error, message: error.message, stack: error.stack } : { ...error };

  let logged = false;

  const log = () => {
    if (!logged) {
      logged = true;
      if (level === 'error') {
        console.error(data);
      } else {
        console.warn(data);
      }
    }
  };

  // Defer logging so all chained methods run first
  queueMicrotask(log);

  return {
    forUserId(userId) {
      data.userId = userId;
      return this;
    },
    forTransferId(transferId) {
      data.transferId = transferId;
      return this;
    },
    forRoute(route) {
      data.route = route;
      return this;
    }
  };
}

export function logError(err) {
  return createLogBuilder('error', err);
}

export function logWarn(err) {
  return createLogBuilder('warn', err);
}
