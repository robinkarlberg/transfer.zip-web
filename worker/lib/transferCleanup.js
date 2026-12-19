/**
 * Completed transfers wait for the expiry pass in Next (expiryProcessedFor), which may extend them instead.
 * @param {import("mongodb").Db} db
 * @param {(nodeUrl: string, transferId: string) => Promise<unknown>} deleteFromNode
 */
export async function deleteExpiredTransfers(db, deleteFromNode) {
  const expiredTransfers = await db.collection("transfers").find({
    $and: [
      { expiresAt: { $gt: new Date(0), $lt: new Date() } },
      { $or: [
        { finishedUploading: { $ne: true } },
        { $expr: { $eq: ["$expiryProcessedFor", "$expiresAt"] } },
      ] },
    ]
  }).toArray()
  for (const transfer of expiredTransfers) {
    await deleteFromNode(transfer.nodeUrl, transfer._id.toString())
    await db.collection("transfers").deleteOne({ _id: transfer._id })
  }
  return expiredTransfers.length
}
