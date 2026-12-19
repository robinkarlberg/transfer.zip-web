import { sendEvent } from "./umami"
import { EVENTS } from "../analytics"
import { getTranslator } from "@/lib/i18n/translate"
import { LANGUAGE_HEADER } from "@/lib/i18n/language"

const clientLanguage = () => typeof document === "undefined" ? "en" : document.documentElement.lang

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000"

// Throw an Error matching the server's response body. Carries `code` and
// `status` so callers can branch on machine-readable values (e.g. SEATS_FULL)
// while still getting a sensible default message in toast/UI surfaces.
class ApiError extends Error {
    constructor(message, { code, status } = {}) {
        super(getTranslator(clientLanguage())(message))
        this.name = "ApiError"
        this.code = code
        this.status = status
    }
}

const parseResponse = async (res) => {
    const text = await res.text()
    let json = null
    try { json = text ? JSON.parse(text) : null } catch (_) { /* not json */ }

    if (!res.ok) {
        const message = json?.message || text || res.statusText || `HTTP ${res.status}`
        throw new ApiError(message, { code: json?.code, status: res.status })
    }

    if (json && json.success === false) {
        throw new ApiError(json.message || "Request failed", { code: json.code, status: res.status })
    }

    return json
}

const get = async (endpoint, extraHeaders, omitCredentials) => {
    const res = await fetch(API_URL + endpoint, {
        credentials: (omitCredentials ? "omit" : "include"),
        headers: { ...extraHeaders, [LANGUAGE_HEADER]: clientLanguage() },
    })
    return parseResponse(res)
}

const withBody = async (verb, endpoint, payload) => {
    const res = await fetch(API_URL + endpoint, {
        credentials: "include",
        method: verb,
        body: JSON.stringify(payload),
        headers: {
            "Content-Type": "application/json",
            [LANGUAGE_HEADER]: clientLanguage()
        }
    })
    return parseResponse(res)
}

const post = async (endpoint, payload) => {
    return await withBody("post", endpoint, payload)
}

const put = async (endpoint, payload) => {
    return await withBody("put", endpoint, payload)
}

// user

export async function getUser() {
    return await get("/user")
}

export async function markUserOnboarded() {
    const result = await post("/user/onboard", {})
    sendEvent(EVENTS.ONBOARDING, { mode: "solo" })
    return result
}

export async function getUserStorage() {
    return await get("/user/storage")
}

export async function putUserSettings(payload) {
    return await put("/user/settings", payload)
}

/** @param {File} file */
export async function putProfilePicture(file) {
    const body = new FormData()
    body.set("picture", file)
    const res = await fetch(API_URL + "/user/profile-picture", {
        method: "PUT",
        credentials: "include",
        headers: { [LANGUAGE_HEADER]: clientLanguage() },
        body,
    })
    return parseResponse(res)
}

export async function deleteProfilePicture() {
    return await withBody("delete", "/user/profile-picture")
}

export async function deleteOwnAccount() {
    return await withBody("delete", "/user")
}

export const getUserExportUrl = () => `${API_URL}/user/export`

// auth

export async function login(email, password) {
    return await post("/auth/login", { email, password })
}

export async function logout() {
    return await post("/auth/logout", {})
}

export async function register(email, password) {
    return await post("/auth/register", { email, password })
}

export async function requestPasswordReset(email) {
    return await post("/auth/passwordreset/request", { email })
}

export async function doPasswordReset(email, token, newPass) {
    return await post("/auth/passwordreset/do", { email, token, newPass })
}

export function getGoogleLink() {
    return `${API_URL}/auth/google?lang=${clientLanguage()}`
}

export async function requestMagicLink(email) {
    const result = await post("/auth/magic-link", { email })
    sendEvent(EVENTS.EMAIL, { method: "email" })
    return result
}

export async function useMagicLink(token) {
    const result = await post(`/auth/magic-link/${token}`)
    if (result.consumed) await sendEvent(result.authEvent, { method: "email" })
    return result
}

export async function pollMagicLinkStatus(requestId) {
    return await get(`/auth/magic-link/by-request/${requestId}`)
}

export async function verifyMagicLinkCode(requestId, code) {
    const result = await post(`/auth/magic-link/by-request/${requestId}/verify`, { code })
    await sendEvent(result.authEvent, { method: "email_code" })
    return result
}

// team

export async function updateTeam(payload) {
    return await put("/team", payload)
}

export async function markTeamOnboarded() {
    const result = await post("/team/onboard", {})
    sendEvent(EVENTS.ONBOARDING, { mode: "team" })
    return result
}

// team invite

export async function sendTeamInvite(email, role, { previewIfNeeded = false, purchase, onlyIfNew } = {}) {
    return await post("/team/invite", { email, role, previewIfNeeded, purchase, onlyIfNew })
}

export async function previewTeamSeatPurchase(count = 1) {
    return await post("/team/seats/preview", { count })
}

export async function updateTeamSeats(seats, currentSeats, purchase) {
    return await put("/team/seats", { seats, currentSeats, purchase })
}

export async function deleteTeamInvite(_id) {
    return await withBody("delete", "/team/invite", { _id })
}

export async function getInvite(token) {
    return await get(`/invite/${token}`)
}

export async function redeemInvite(token, fullName) {
    const result = await post(`/invite/${token}`, { fullName })
    await sendEvent(result.authEvent, { method: "invite" })
    return result
}

export async function deleteUser(userId) {
    return await withBody("delete", `/team/users/${userId}`)
}

export async function updateUserRole(userId, role) {
    return await put(`/team/users/${userId}`, { role })
}

// team admin

export async function getTeamTransfers() {
    return await get("/team/transfers")
}

export async function deleteTeamTransfer(transferId) {
    return await post(`/team/transfers/${transferId}/delete`)
}

export async function extendTeamTransfer(transferId, expiresAt) {
    return await put(`/team/transfers/${transferId}`, { expiresAt })
}

export async function deleteTeamTransferRequest(transferRequestId) {
    return await post(`/team/transferrequests/${transferRequestId}/delete`)
}

export async function activateTeamTransferRequest(transferRequestId) {
    return await post(`/team/transferrequests/${transferRequestId}/activate`)
}

export async function deactivateTeamTransferRequest(transferRequestId) {
    return await post(`/team/transferrequests/${transferRequestId}/deactivate`)
}

export async function getTeamEvents({ filter = "all", before } = {}) {
    const params = new URLSearchParams()
    if (filter && filter !== "all") params.set("filter", filter)
    if (before) params.set("before", before)
    const qs = params.toString()
    return await get(`/team/events${qs ? `?${qs}` : ""}`)
}

// export async function requestVerification() {
//     return await post("/auth/verification/request", {})
// }

export async function doVerification(email, token) {
    return await post("/auth/verification/do", { email, token })
}

// stripe

export async function createCheckoutSession(tier, frequency, teamInfo, displayCurrency) {
    try {
        const result = await post(`/stripe/create-checkout-session`, { tier, frequency, teamInfo, displayCurrency })
        await sendEvent(EVENTS.CHECKOUT, { plan: tier, interval: frequency, currency: displayCurrency, seats: teamInfo.seats || 1 })
        return result
    } catch (err) {
        sendEvent(EVENTS.CHECKOUT_FAILED, { plan: tier, interval: frequency, currency: displayCurrency })
        throw err
    }
}

export async function changeSubscription(tier) {
    return await post(`/stripe/change-subscription`, { tier })
}

export async function changeSubscriptionPreview(tier) {
    return await post(`/stripe/change-subscription`, { tier, preview: true })
}


// waitlist

export async function joinWaitlist(email) {
    return await post(`/waitlist/join`, { email })
}

// transfer

export async function getTransfer(id) {
    return await get(`/transfer/${id}`)
}

export async function getTransferList() {
    return await get(`/transfer/list`)
}

export async function putTransfer(transferId, data) {
    return await put(`/transfer/${transferId}`, data)
}

export async function sendTransferByEmail(transferId, emails) {
    return await post(`/transfer/${transferId}/sendbyemail`, { emails })
}

export async function sendTransferReminder(transferId, email) {
    return await post(`/transfer/${transferId}/remind`, { email })
}

export async function newTransfer(data) {
    return await post(`/transfer/new`, data)
}

export async function deleteTransfer(transferId) {
    return await post(`/transfer/${transferId}/delete`)
}

export const getTransferAttachmentLink = (transfer) => {
    if (!transfer) return null
    return `${API_URL}/download/${transfer.secretCode}`
}

// transferrequest

export async function getTransferRequestList({ active, skip = 0, limit = 20 } = {}) {
    const params = new URLSearchParams({
        active: String(active),
        skip: String(skip),
        limit: String(limit),
    })
    return await get(`/transferrequest/list?${params.toString()}`)
}

export async function newTransferRequest(data) {
    const result = await post(`/transferrequest/new`, data)
    sendEvent(EVENTS.REQUEST, { method: data.emails?.length ? "email" : "link" })
    return result
}

export async function putTransferRequest(transferRequestId, data) {
    return await put(`/transferrequest/${transferRequestId}`, data)
}

export async function getRequestSubmissions(transferRequestId, before) {
    return await get(`/transferrequest/${transferRequestId}/submissions?${new URLSearchParams({ before })}`)
}

export async function reviewRequestSubmission(transferRequestId, submissionId, reviewed) {
    return await put(`/transferrequest/${transferRequestId}/submissions/${submissionId}`, { reviewed })
}

export async function sendTransferRequestByEmail(transferRequestId, emails) {
    return await post(`/transferrequest/${transferRequestId}/sendbyemail`, { emails })
}

export async function activateTransferRequest(transferRequestId) {
    return await post(`/transferrequest/${transferRequestId}/activate`)
}

export async function deactivateTransferRequest(transferRequestId) {
    return await post(`/transferrequest/${transferRequestId}/deactivate`)
}

export async function deleteTransferRequest(transferRequestId) {
    return await post(`/transferrequest/${transferRequestId}/delete`)
}

// brand profile
export async function newBrandProfile(data) {
    return await post(`/brandprofile/new`, data)
}

export async function updateBrandProfile(id, data) {
    return await put(`/brandprofile/${id}`, data)
}

export async function deleteBrandProfile(id) {
    return await post(`/brandprofile/${id}/delete`, {})
}

// custom domain
export async function newCustomDomain(domain) {
    return await post(`/customdomain/new`, { domain })
}

export async function checkCustomDomain(id) {
    return await get(`/customdomain/${id}/check`)
}

export async function deleteCustomDomain(id) {
    return await post(`/customdomain/${id}/delete`, {})
}

// upload

export async function getUpload(secretCode) {
    return await get(`/upload/${secretCode}`)
}

export async function markTransferComplete(secretCode) {
    return await post(`/upload/${secretCode}/complete`, {})
}

// download

export async function registerTransferViewed(secretCode, recipientToken) {
    const query = recipientToken ? `?recipient=${encodeURIComponent(recipientToken)}` : ""
    return await post(`/download/${secretCode}/viewed${query}`)
}

export async function registerTransferDownloaded(secretCode, recipientToken) {
    const query = recipientToken ? `?recipient=${encodeURIComponent(recipientToken)}` : ""
    const result = await post(`/download/${secretCode}/downloaded${query}`)
    sendEvent(EVENTS.DOWNLOAD, { mode: "stored" })
    return result
}

// sign

export async function getUploadToken(secretCode) {
    return await post(`/sign`, { secretCode, scope: "upload" })
}

export async function getDownloadToken(secretCode) {
    return await post(`/sign`, { secretCode, scope: "download" })
}

// geo

let geoRegionRequest

export function getGeoRegion() {
    if (!geoRegionRequest) geoRegionRequest = get("/geo")
    return geoRegionRequest
}

// errors

export async function sendTrackError(payload) {
    return await post("/error", payload)
}

// node

/** @param {AbortSignal} signal */
export async function getFilePreview(secretCode, fileId, signal) {
    const { nodeUrl, token } = await post("/sign", { secretCode, scope: "preview", fileId })
    const response = await fetch(nodeUrl + "/preview", {
        method: "POST",
        credentials: "omit",
        headers: { Authorization: `Bearer ${token}` },
        signal,
    })
    if (!response.ok) throw new ApiError("Preview unavailable")
    return response.blob()
}

export async function getDownloadStatus(nodeUrl, token) {
    const response = await fetch(nodeUrl + "/download/status", {
        credentials: "omit",
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
    })
    return parseResponse(response)
}
