// The administrator's DropBatch intervention.
//
// The backend is the authority: GET admin/orders/:orderId/assignment-check answers assignmentPath
// 'dropbatch' for a DropBatch order, with the same eligibility, vehicle-class and blocker fields as any
// other order. POST admin/orders/:orderId/dropbatch-assignment parks the order with the chosen driver (they
// must accept it in the app) and POST admin/orders/:orderId/dropbatch-release returns a parked order to
// matching; both re-check the DropBatch acquisition rule under the order lock and record the justification
// permanently. These helpers only shape what the page shows and sends.

export const INTERVENTION_JUSTIFICATION_MIN_LENGTH = 20;
export const INTERVENTION_JUSTIFICATION_MAX_LENGTH = 2000;

/** Whether the check says this order is assigned through the DropBatch intervention. */
export function isDropBatchPath(check) {
  return !!check && typeof check === "object" && check.assignmentPath === "dropbatch";
}

/** What the justification still needs; [] when it is complete. Counted as the backend counts characters. */
export function interventionJustificationProblems(text) {
  const length = Array.from(String(text ?? "").trim()).length;
  if (length < INTERVENTION_JUSTIFICATION_MIN_LENGTH) {
    return [`Write a justification of at least ${INTERVENTION_JUSTIFICATION_MIN_LENGTH} characters.`];
  }
  if (length > INTERVENTION_JUSTIFICATION_MAX_LENGTH) {
    return [`Keep the justification to ${INTERVENTION_JUSTIFICATION_MAX_LENGTH} characters.`];
  }
  return [];
}

/**
 * The POST admin/orders/:orderId/dropbatch-assignment body. The vehicle-class exception is included only
 * when the backend offered one (pass it, already built, or null). The approving administrator is never sent.
 */
export function buildDropBatchAssignPayload(driverId, justification, vehicleClassException = null) {
  const payload = { driverId, justification: String(justification ?? "").trim() };
  return vehicleClassException ? { ...payload, vehicleClassException } : payload;
}

/** Whether the order page should offer "Return to DropBatch matching" (the backend still decides). */
export function canReleaseDropBatch(order) {
  return (
    !!order &&
    typeof order === "object" &&
    !!order.id &&
    order.pricingMode === "dropbatch" &&
    order.status === "assigned" &&
    order.driverUserId != null &&
    order.isAccepted !== true &&
    order.cancellationStatus == null &&
    !order.packagePickedUp &&
    order.completedAt == null
  );
}
