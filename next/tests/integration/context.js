// State shared between the module mocks in setup.js and the helpers used by tests.
function cookieJar() {
  const values = new Map()
  return {
    get: name => values.has(name) ? { name, value: values.get(name) } : undefined,
    has: name => values.has(name),
    set: (name, value) => { values.set(name, value) },
    delete: name => { values.delete(name) },
    getAll: () => [...values].map(([name, value]) => ({ name, value })),
    clear: () => values.clear(),
  }
}

export const context = {
  cookies: cookieJar(),
  headers: new Headers(),
  /** Callbacks passed to next/server `after()`, run by `runAfter()` */
  afterTasks: [],
  /** Every message handed to the email provider */
  outbox: [],
}
