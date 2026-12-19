
import { getTranslations, getLandingText, getLanguage } from "@/lib/server/language"
import FAQ from "@/components/FAQ";
import Features1 from "@/components/Features1";
import Header from "@/components/Header";
import IndieStatement from "@/components/IndieStatement";
import NewTransferFileUploadForRequest from "@/components/newtransfer/NewTransferFileUploadForRequest";
import TestimonialCloud from "@/components/TestimonialCloud";
import { IS_SELFHOST } from "@/lib/isSelfHosted";
import { isCustomDomainHost } from "@/lib/hostUtils";
import dbConnect from "@/lib/server/mongoose/db";
import TransferRequest from "@/lib/server/mongoose/models/TransferRequest";
import { headers } from "next/headers";
import DownloadPageFrame from "@/components/DownloadPageFrame"
import { notFound } from "next/navigation";


export async function generateMetadata({ params }) {
  const t = await getTranslations()
  const { secretCode } = await params

  await dbConnect()

  const transferRequest = await TransferRequest.findOne({ secretCode: { $eq: secretCode } }).populate("brandProfile")
  if (!transferRequest) {
    return undefined
  }

  const { brandProfile } = transferRequest
  const brandName = brandProfile?.name || "Transfer.zip"
  const title = t("Upload files | ") + brandName
  const description = t("You have a file request waiting.")
  const ogImage = brandProfile?.backgroundUrl || "https://cdn.transfer.zip/og.png"

  return {
    title: title,
    description,
    openGraph: {
      title: title,
      description,
      images: [ogImage],
    },
  };
}

export default async function ({ params }) {
  const landingText = await getLandingText()
  const language = await getLanguage()
  const t = await getTranslations()
  const { secretCode } = await params

  await dbConnect()

  const transferRequest = await TransferRequest.findOne({ secretCode: { $eq: secretCode } }).populate("brandProfile")

  if (!transferRequest) {
    notFound()
  }

  let { brandProfile } = transferRequest

  const headersList = await headers()
  const isCustomDomain = isCustomDomainHost(headersList.get("host"))

  return (
    <>
      <DownloadPageFrame
        brandProfile={brandProfile}
        header={!isCustomDomain && <Header text={landingText.header} homeHref={language === "sv" ? "/sv" : "/"} pricingHref={language === "sv" ? "/sv#pricing" : "/pricing"} />}
        backgroundAlt={t("Branding Background Image")}
      >
        {transferRequest.active ? (
          <NewTransferFileUploadForRequest brandProfile={brandProfile?.toJsonAsClient()} transferRequest={await transferRequest.toJsonAsUploader()} />
        ) : (
          <div className="relative mx-4 max-w-md rounded-xl bg-white p-5 sm:p-6">
            <h1 className="text-xl font-semibold text-gray-900">{t("This file request is closed")}</h1>
            <p className="mt-2 text-gray-600">{t("Contact the person who requested your files to reopen it.")}</p>
          </div>
        )}
      </DownloadPageFrame>
      {(!IS_SELFHOST && !brandProfile && !isCustomDomain) && (
        <>
          <Features1 text={landingText.features} />
          <TestimonialCloud text={landingText.testimonials} />
          {/* <div className="relative">
            <div className="w-full h-screen overflow-hidden absolute grain bg-linear-to-b from-primary-600 to-primary-300" />
            <div className="py-24 px-2 sm:px-8 relative">
              <p className="text-center mt-2 text-pretty text-3xl font-bold tracking-tight text-white sm:text-3xl lg:text-balance text-shadow-md">
                A quick message from the founder.
              </p>
              <IndieStatement compact />
            </div>
          </div> */}
          <FAQ text={landingText.faq} items={landingText.faqItems} />
        </>
      )}
    </>
  )
}
