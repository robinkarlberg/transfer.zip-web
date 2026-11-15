import CTA from "@/components/CTA"
import FAQ from "@/components/FAQ"
import RenewableNote from "@/components/RenewableNote"
import HashInterceptor from "@/components/HashInterceptor"
import LandingComparison from "@/components/LandingComparison"
import LandingFeatures from "@/components/LandingFeatures"
import LandingTeams from "@/components/LandingTeams"
import LandingVideo from "@/components/LandingVideo"
import Pricing from "@/components/Pricing"
import TestimonialGrid from "@/components/TestimonialGrid"
import { englishLandingText } from "@/lib/landing/en"
import LandingNew from "./LandingNew"
import { getPublicPricingCurrency } from "@/lib/server/billingCurrency"

export default async function LandingPage({ mode, text = englishLandingText, homeHref = "/" }) {
  const currency = await getPublicPricingCurrency()
  const pricingHref = homeHref === "/" ? "/pricing" : `${homeHref}#pricing`

  return (
    <div>
      <HashInterceptor />
      <LandingNew
        mode={mode}
        text={text.hero}
        navText={text.nav}
        accountText={text.account}
        uploadText={text.upload}
        requestText={{ ...text.upload, ...text.request }}
        homeHref={homeHref}
        pricingHref={pricingHref}
        showLanguageSwitch
      />
      <TestimonialGrid text={text.testimonials} />
      <LandingVideo />
      <LandingFeatures text={text.bento} />
      <LandingTeams text={text.teams} pricingHref={pricingHref} />
      <LandingComparison currency={currency} text={text.comparison} toggleText={text.pricingToggle} pricingHref={pricingHref} />
      <RenewableNote text={text.energy} />
      <Pricing
        currency={currency}
        text={text.pricing}
        toggleText={text.pricingToggle}
        cardText={text.pricingCards}
        teamText={text.teamPricing}
        planText={text.plans}
      />
      <FAQ text={text.faq} items={text.faqItems} />
      <CTA text={text.cta} />
    </div>
  )
}
