import { Button, Heading, Preview, Text } from "@react-email/components"
import { getTranslator } from "@/lib/i18n/translate"
import { formatEmailExpiry } from "@/lib/transferNotifications"
import EmailLayout from "./EmailLayout.jsx"

export default function TransferReminderEmail({ language = "en", name, link, expiresAt, brand }) {
  const t = getTranslator(language)
  return (
    <EmailLayout language={language} brand={brand}>
      <Preview>{t("Reminder: {name}", { name })}</Preview>
      <Heading style={{ fontSize: "20px", fontWeight: "600" }}>{t("Your files are still available")}</Heading>
      <Text>{t("You can download \"{name}\" using the button below.", { name })}</Text>
      {expiresAt && <Text>{t("Expires on {date}.", { date: formatEmailExpiry(expiresAt, language) })}</Text>}
      <Button href={link} style={button}>{t("Download Files")}</Button>
    </EmailLayout>
  )
}

const button = {
  backgroundColor: "#2563eb", borderRadius: "5px", color: "#fff",
  fontSize: "16px", fontWeight: "bold", textDecoration: "none", padding: "10px",
}
