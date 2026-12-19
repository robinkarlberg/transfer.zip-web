import "server-only"
import TeamEvent, { TEAM_EVENT } from "../models/TeamEvent"
import { logError } from "../../errors"

export { TEAM_EVENT }

// Fire-and-forget - a failure to record an activity event must never
// break the request that triggered it. Errors go to the logger.
export function logTeamEvent({ team, type, actor, data }) {
    if (!team) return
    TeamEvent.create({
        team: team._id || team,
        type,
        actor: actor ? (actor._id || actor) : undefined,
        data: data || {},
    }).catch(err => {
        logError(err).forRoute("teamEvents.logTeamEvent")
    })
}

/**
 * @param {import("../models/TransferRequest").default} request
 * @param {import("../models/User").default} actor
 */
export function logRequestEvent(request, actor, type, deletedTransfersCount) {
    if (!request.team) return
    logTeamEvent({
        team: request.team,
        type,
        actor,
        data: {
            transferRequestId: request.id,
            transferRequestName: request.name || "Untitled Request",
            authorId: request.author.toString(),
            byAdmin: !request.author.equals(actor._id),
            deletedTransfersCount,
        },
    })
}
