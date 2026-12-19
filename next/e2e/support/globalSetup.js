import { assertLocal, baseURL, connect, disconnect, removeTestData, seed } from "./db"

export default async function globalSetup() {
  assertLocal()
  const up = await fetch(`${baseURL()}/api/geo`).then(() => true, () => false)
  if (!up) throw new Error(`Nothing is answering at ${baseURL()}. Start the local stack with ./local-dev.sh first.`)

  const db = await connect()
  // Leftovers from a run that was interrupted before its teardown
  await removeTestData(db)
  await seed(db)
  await disconnect()
}
