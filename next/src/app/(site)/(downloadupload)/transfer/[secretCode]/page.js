
import { getTranslations, getLandingText, getLanguage } from "@/lib/server/language"
import Transfer from "@/lib/server/mongoose/models/Transfer";
import { previewType } from "@/lib/filePreview"
import DownloadArea from "./DownloadArea";
import { notFound } from "next/navigation";
import dbConnect from "@/lib/server/mongoose/db";
import { formatCount } from "@/lib/transferUtils";
import { humanTimeUntil, parseTransferExpiryDate } from "@/lib/utils";
import DownloadCard from "@/components/DownloadCard";
import DownloadPageFrame from "@/components/DownloadPageFrame";
import Header from "@/components/Header";
import { IS_SELFHOST } from "@/lib/isSelfHosted";
import Features1 from "@/components/Features1";
import TestimonialCloud from "@/components/TestimonialCloud";
import FAQ from "@/components/FAQ";
import { headers } from "next/headers";
import { isCustomDomainHost } from "@/lib/hostUtils";
import Footer from "@/components/Footer";

export async function generateMetadata({ params }) {
  const language = await getLanguage()
  const locale = language === "sv" ? "sv-SE" : "en-US"
  const t = await getTranslations()
  const { secretCode } = await params

  await dbConnect()

  const transfer = await Transfer.findOne({ secretCode: { $eq: secretCode } }, { brandProfile: 1, fileCount: { $size: "$files" } }).populate("brandProfile").lean()
  if (!transfer) {
    return undefined
  }

  const { brandProfile } = transfer
  const brandName = brandProfile?.name || "Transfer.zip"
  const title = t("Download ") + formatCount(transfer.fileCount, t("file"), t("files"), locale) + " | " + brandName
  const description = t("You've got files waiting for you.")
  const ogImage = brandProfile?.backgroundUrl || "https://cdn.transfer.zip/og.png"

  return {
    title: title,
    description,
    openGraph: {
      title: title,
      description,
      images: [ogImage],
    },
    // twitter: {
    //   title: post.title,
    //   description,
    //   images: [imageUrl],
    //   card: "summary_large_image",
    // },
  };
}

export default async function ({ params, searchParams }) {
  const landingText = await getLandingText()
  const language = await getLanguage()
  const t = await getTranslations()
  const { secretCode } = await params

  await dbConnect()

  const transfer = await Transfer.findOne({ secretCode: { $eq: secretCode } }).populate("author").populate("brandProfile")

  if (!transfer) {
    notFound()
  }

  const headersList = await headers()
  const { recipient } = await searchParams
  const emailRecipient = transfer.getEmailRecipient(recipient)

  const isCustomDomain = isCustomDomainHost(headersList.get("host"))

  const expiryDate = parseTransferExpiryDate(transfer.expiresAt)

  const { brandProfile } = transfer
  const previews = transfer.finishedUploading && !transfer.hasPassword()
    ? transfer.files.filter(file => file._id && previewType(file)).map(file => file.toJsonAsClient())
    : []

  return (
    <>
      <DownloadPageFrame
        brandProfile={brandProfile}
        header={!isCustomDomain && <Header text={landingText.header} homeHref={language === "sv" ? "/sv" : "/"} pricingHref={language === "sv" ? "/sv#pricing" : "/pricing"} />}
        backgroundAlt={t("Branding Background Image")}
      >
        <DownloadCard
          name={transfer.name}
          description={transfer.description}
          sender={transfer.author ? transfer.author.toJsonAsPublic() : null}
          files={transfer.files}
          size={transfer.size}
          expiry={expiryDate && `${t("Expires in")} ${humanTimeUntil(expiryDate, language)}`}
          language={language}
          t={t}
        >
          <DownloadArea secretCode={secretCode} previews={previews} recipientToken={emailRecipient ? emailRecipient.token : undefined} />
        </DownloadCard>
      </DownloadPageFrame>
      {(!IS_SELFHOST && !brandProfile && !isCustomDomain) && (
        <>
          <Features1 text={landingText.features} />
          <TestimonialCloud text={landingText.testimonials} />
          <FAQ text={landingText.faq} items={landingText.faqItems} />
          <Footer text={landingText.footer} homeHref={language === "sv" ? "/sv" : "/"} />
        </>
      )}
    </>
  )
}
