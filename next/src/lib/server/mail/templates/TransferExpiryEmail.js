import { Button, Heading, Preview, Text } from "@react-email/components"
import { getTranslator } from "@/lib/i18n/translate"
import { formatEmailExpiry } from "@/lib/transferNotifications"
import EmailLayout from "./EmailLayout.jsx"

export default function TransferExpiryEmail({ language = "en", name, link, settingsLink, expiresAt, expired, brand }) {
  const t = getTranslator(language)
  const title = t(expired ? "Expired without downloads" : "Transfer expiring without downloads")
  const date = formatEmailExpiry(expiresAt, language)
  return (
    <EmailLayout language={language} brand={brand}>
      <Preview>{title}: {name}</Preview>
      <Heading style={{ fontSize: "20px", fontWeight: "600" }}>{title}</Heading>
      <Text>{expired
        ? t("No downloads were recorded for \"{name}\" before it expired on {date}.", { name, date })
        : t("No downloads have been recorded for \"{name}\". It expires on {date}.", { name, date })}</Text>
      {!expired && <Text>{t("You can extend the expiry date or send a reminder to your recipients.")}</Text>}
      <Button href={link} style={button}>{t(expired ? "View sent transfers" : "Manage transfer")}</Button>
      <Text><a href={settingsLink}>{t("Notification settings")}</a></Text>
    </EmailLayout>
  )
}

const button = {
  backgroundColor: "#2563eb", borderRadius: "5px", color: "#fff",
  fontSize: "16px", fontWeight: "bold", textDecoration: "none", padding: "10px",
}
