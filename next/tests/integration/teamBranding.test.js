import { expect, it } from "vitest"
import { POST as createRequest } from "@/app/api/transferrequest/new/route"
import { POST as createTransfer } from "@/app/api/transfer/new/route"
import BrandProfile from "@/lib/server/mongoose/models/BrandProfile"
import CustomDomain from "@/lib/server/mongoose/models/CustomDomain"
import { ROLES } from "@/lib/roles"
import { call, createTeam, file, mailTo, processMail, reload, sendTransfer, signIn } from "./helpers"

it("shares the verified team domain and branding across downloads, requests and delivery emails", async () => {
  const { team, owner, members: [member] } = await createTeam(ROLES.MEMBER)
  const domain = await CustomDomain.create({ team: team.id, domain: "files.studio.test" })
  const brand = await BrandProfile.create({
    team: team.id, author: owner.id, name: "Studio proof",
    iconUrl: "https://studio.test/logo.png", backgroundUrl: "https://studio.test/background.jpg",
  })
  const body = { name: "Brand assets", brandProfileId: brand.id }
  const viewer = "viewer@example.test"

  await signIn(member)
  const unverified = await call(createRequest, { body })
  expect(unverified.body.transferRequest.uploadUrl).not.toContain(domain.domain)
  domain.verified = true
  await domain.save()
  const transfer = await sendTransfer(member, { ...body, emails: [viewer] })
  expect(transfer.downloadUrl).toContain(`https://${domain.domain}/${transfer.secretCode}`)
  await processMail()
  const [delivery] = mailTo(viewer)
  expect(delivery.html).toContain(brand.iconUrl)
  expect(delivery.html).toContain(brand.name)
  const [recipient] = (await reload(transfer)).emailsSharedWith
  expect(delivery.html).toContain(`https://${domain.domain}/${transfer.secretCode}?recipient=${recipient.token}`)

  const result = await call(createRequest, { body })
  const request = result.body.transferRequest
  expect(request.brandProfileId).toBe(brand.id)
  expect(request.uploadUrl).toContain(`https://${domain.domain}/upload/${request.secretCode}`)

  await signIn((await createTeam()).owner)
  expect((await call(createRequest, { body })).status).toBe(404)
  expect((await call(createTransfer, { body: { ...body, expiresInDays: 7, files: [file()] } })).status).toBe(404)
})
