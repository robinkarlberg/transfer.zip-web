import { assertLocal, baseURL, connect, disconnect, removeTestData } from "./db"

export default async function globalTeardown() {
  assertLocal()
  const db = await connect()
  const transfers = await removeTestData(db)
  await disconnect()

  // Ask the storage node to drop the uploaded files as well. Best effort: seeded transfers have none.
  for (const transfer of transfers) {
    await fetch("http://localhost:3001/forward-node-control/transfer/delete", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ nodeUrl: transfer.nodeUrl, transferId: transfer._id.toString() }),
    }).catch(() => {})
  }
}
