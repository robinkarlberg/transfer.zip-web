"use client"
import { useLanguage } from "@/context/LanguageContext"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { API_URL } from "@/lib/client/Api"
import { formatPrice } from "@/lib/billingCurrency"
import { getPriceAmount, PLANS } from "@/lib/pricing"
import AdminCard from "../AdminCard"
import SeatManager from "../SeatManager"

export default function BillingSection({ team, memberCount, pendingInvites }) {
  const { t, locale } = useLanguage()
  const { seats, planCancelling, planValidUntil, planInterval, planCurrency } = team
  const yearly = planInterval === "year"
  const plan = PLANS.teams
  const seatPrice = getPriceAmount(plan.id, yearly ? "yearly" : "monthly", planCurrency)
  const occupied = memberCount + pendingInvites

  return (
    <AdminCard>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold text-gray-900">{plan.name}</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${planCancelling ? "bg-amber-100 text-amber-700" : "bg-primary-100 text-primary-700"}`}>
            {planCancelling ? t("Cancelling") : t("Active")}
          </span>
        </div>
        <form method="POST" action={API_URL + "/stripe/create-customer-portal-session"}>
          <Button variant="secondary">{t("Cancel or Manage Billing")}</Button>
        </form>
      </div>
      <dl className="my-6 grid gap-5 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-gray-600">{yearly ? t("Annual plan price") : t("Monthly plan price")}</dt>
          <dd className="text-2xl font-semibold text-gray-900">{formatPrice(seatPrice * seats, planCurrency)}</dd>
          <dd className="text-sm text-gray-500">{seats} × {formatPrice(seatPrice, planCurrency)}</dd>
        </div>
        {planValidUntil && (
          <div>
            <dt className="text-sm text-gray-600">{planCancelling ? t("Access ends") : t("Renews on")}</dt>
            <dd className="text-2xl font-semibold text-gray-900">{new Date(planValidUntil).toLocaleDateString(locale, { dateStyle: "medium" })}</dd>
          </div>
        )}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-gray-200 py-5">
        <div>
          <p className="font-medium text-gray-900">{occupied}/{seats} {t("seats used")}</p>
          <p className="text-sm text-gray-600">{memberCount} {t("Members")} · {pendingInvites} {t("pending")}</p>
        </div>
        <SeatManager currentSeats={seats} memberCount={memberCount} pendingInvites={pendingInvites}
          minSeats={plan.minSeats} maxSeats={plan.maxSeats} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-5">
        <p className="text-sm text-gray-600">{t("Need custom seats, volume pricing, or enterprise terms?")}</p>
        <Button asChild variant="outline"><Link href="/contact">{t("Talk to sales")}</Link></Button>
      </div>
    </AdminCard>
  )
}
