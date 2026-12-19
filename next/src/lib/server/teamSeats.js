import { getStripe } from "./stripe"
import Team from "./mongoose/models/Team"
import { PLANS } from "@/lib/pricing"

const LIVE_STATUSES = ["active", "trialing", "past_due"]

// For increases we invoice immediately so the new seat is paid for before it
// gets used; for decreases we let the proration credit roll into the next
// invoice rather than refunding mid-cycle.
const PRORATION_INCREASE = "always_invoice"
const PRORATION_DECREASE = "create_prorations"

/** @param {Team} team */
async function getTeamSubscriptionAndItem(team) {
  if (!team?.stripe_customer_id) {
    throw new Error("Team has no Stripe customer")
  }
  const stripe = getStripe()
  const subs = await stripe.subscriptions.list({
    customer: team.stripe_customer_id,
    status: "all",
    limit: 10,
  })
  const sub = subs.data.find(s => LIVE_STATUSES.includes(s.status))
  if (!sub) {
    throw new Error("Team has no active subscription")
  }
  const item = sub.items.data[0]
  if (!item) {
    throw new Error("Team subscription has no items")
  }
  if (item.quantity !== team.seats) {
    throw new Error("Seat count changed. Refresh and review the new total.")
  }
  return { stripe, sub, item }
}

function validateQuantity(quantity) {
  const { minSeats, maxSeats } = PLANS.teams
  if (!Number.isInteger(quantity) || quantity < minSeats || quantity > maxSeats) {
    throw new Error("Seat count is outside the plan limits")
  }
}

/** @param {Team} team */
export async function previewSeatPurchase(team, additionalSeats, previousDate) {
  if (!Number.isInteger(additionalSeats) || additionalSeats < 1) {
    throw new Error("additionalSeats must be a positive integer")
  }
  const targetQuantity = team.seats + additionalSeats
  validateQuantity(targetQuantity)
  const { stripe, sub, item } = await getTeamSubscriptionAndItem(team)
  // Use the same proration instant on confirmation. Refresh quotes older than five minutes.
  const now = Math.floor(Date.now() / 1000)
  const prorationDate = Number.isInteger(previousDate) && previousDate <= now && previousDate > now - 300 ? previousDate : now
  const preview = await stripe.invoices.createPreview({
    customer: team.stripe_customer_id,
    subscription: sub.id,
    subscription_details: {
      items: [{ id: item.id, quantity: targetQuantity }],
      proration_date: prorationDate,
      proration_behavior: PRORATION_INCREASE,
    },
  })
  return {
    prorationDate,
    amountDue: preview.amount_due,
    total: preview.total,
    currency: preview.currency,
    interval: item.price?.recurring?.interval || "month",
    unitAmount: item.price?.unit_amount || 0,
    currentQuantity: item.quantity,
    targetQuantity,
    additionalSeats,
  }
}

/** @typedef {Awaited<ReturnType<typeof previewSeatPurchase>>} SeatPreview */

/**
 * @param {SeatPreview} preview
 * @param {SeatPreview | undefined} purchase
 */
export function confirmsSeatPreview(preview, purchase) {
  return purchase && ["prorationDate", "currentQuantity", "targetQuantity", "amountDue", "currency", "interval", "unitAmount"]
    .every(field => purchase[field] === preview[field])
}

/**
 * @param {Team} team
 * @param {number} targetQuantity
 * @param {SeatPreview} [purchase]
 */
export async function setSeatCount(team, targetQuantity, purchase) {
  validateQuantity(targetQuantity)
  const { stripe, sub, item } = await getTeamSubscriptionAndItem(team)
  if (targetQuantity === item.quantity) return targetQuantity
  const increasing = targetQuantity > item.quantity
  if (increasing && (!purchase || purchase.targetQuantity !== targetQuantity || purchase.currentQuantity !== item.quantity)) {
    throw new Error("Seat count changed. Refresh and review the new total.")
  }
  await stripe.subscriptions.update(sub.id, {
    items: [{ id: item.id, quantity: targetQuantity }],
    proration_behavior: increasing ? PRORATION_INCREASE : PRORATION_DECREASE,
    ...(increasing && { payment_behavior: "error_if_incomplete", proration_date: purchase.prorationDate }),
  })
  // A webhook may have applied this update or a newer one while Stripe responded.
  await Team.updateOne({ _id: team._id, seats: item.quantity }, { $set: { seats: targetQuantity } })
  return targetQuantity
}
