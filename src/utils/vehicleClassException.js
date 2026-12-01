// The administrator's vehicle-class exception at manual assignment.
//
// The backend is the authority on everything here: GET admin/orders/:orderId/assignment-check says whether
// ordinary assignment would pass, whether the vehicle class is what refuses it, and whether an exception may
// be granted at all (approval, suspension, capacity and the rest are decided there). POST admin/assign-order
// re-checks all of it and records the exception. These helpers only shape what the page shows and sends; the
// form limits mirror the backend's so the page can say what is missing before it sends anything.

export const JUSTIFICATION_MIN_LENGTH = 20;
export const JUSTIFICATION_MAX_LENGTH = 2000;
export const CUSTOMER_NOTE_MIN_LENGTH = 10;
export const CUSTOMER_NOTE_MAX_LENGTH = 1000;

export const CUSTOMER_IMPACT_OPTIONS = [
  {
    value: "NO_MATERIAL_CHANGE",
    label: "No material change to the customer's service",
    hint: "The package fits, and pickup, drop-off, timing and handling stay as booked.",
  },
  {
    value: "CUSTOMER_AUTHORIZED",
    label: "The customer authorized the different vehicle",
    hint: "Record how and when the customer agreed.",
  },
];

const VEHICLE_LABELS = {
  car: "Car",
  sedan: "Sedan (car class)",
  suv: "SUV",
  minivan: "Minivan",
  cargovan: "Cargo van",
  cargo_van: "Cargo van",
  boxtruck: "Box truck",
  box_truck: "Box truck",
  bike: "Bike",
};

/** A readable vehicle name for a stored vehicle value. */
export function vehicleLabel(vehicle) {
  if (!vehicle) return "Not set";
  return VEHICLE_LABELS[vehicle] ?? String(vehicle);
}

/** The empty override form. */
export function emptyExceptionForm() {
  return {
    justification: "",
    safeTransportConfirmed: false,
    customerImpact: "",
    customerAuthorizationNote: "",
  };
}

/**
 * What the page should offer for a check result:
 *   "eligible"   ordinary assignment passes
 *   "exception"  only the vehicle class refuses it, and an administrator may grant an exception
 *   "blocked"    something an exception never waives refuses it (see check.blockers)
 *   null         no check yet
 */
export function assignmentDecision(check) {
  if (!check || typeof check !== "object") return null;
  if (check.eligible === true) return "eligible";
  if (check.vehicleClassMismatch === true && check.exceptionAvailable === true) return "exception";
  return "blocked";
}

/**
 * Whether the modal may submit. Ordinary assignment when the driver is eligible; the override only once its
 * form is complete; never for a blocked driver. If the check itself could not be fetched, ordinary
 * assignment stays possible — the backend re-checks everything and refuses what it must — but no override
 * is ever sent without a check that offered one.
 */
export function canSubmitAssignment({ driverId, checking, checkFailed, decision, formProblems = [] }) {
  if (!driverId || checking) return false;
  if (decision === "eligible") return true;
  if (decision === "exception") return formProblems.length === 0;
  if (decision === "blocked") return false;
  return checkFailed === true;
}

/** Everything the override form still needs, in the order the page shows it; [] when complete. */
export function exceptionFormProblems(form) {
  const problems = [];
  const justification = String(form?.justification ?? "").trim();
  if (justification.length < JUSTIFICATION_MIN_LENGTH) {
    problems.push(`Write a justification of at least ${JUSTIFICATION_MIN_LENGTH} characters.`);
  } else if (justification.length > JUSTIFICATION_MAX_LENGTH) {
    problems.push(`Keep the justification to ${JUSTIFICATION_MAX_LENGTH} characters.`);
  }
  if (form?.safeTransportConfirmed !== true) {
    problems.push("Confirm the package can be safely transported in the selected vehicle.");
  }
  if (!CUSTOMER_IMPACT_OPTIONS.some((option) => option.value === form?.customerImpact)) {
    problems.push("Choose how this affects the customer's booked service.");
  } else if (form.customerImpact === "CUSTOMER_AUTHORIZED") {
    const note = String(form.customerAuthorizationNote ?? "").trim();
    if (note.length < CUSTOMER_NOTE_MIN_LENGTH) {
      problems.push(`Say how and when the customer agreed (at least ${CUSTOMER_NOTE_MIN_LENGTH} characters).`);
    } else if (note.length > CUSTOMER_NOTE_MAX_LENGTH) {
      problems.push(`Keep the customer note to ${CUSTOMER_NOTE_MAX_LENGTH} characters.`);
    }
  }
  return problems;
}

/**
 * The POST admin/assign-order body. With a form, it carries the exception; the approving administrator is
 * never sent — the backend takes it from the signed-in session.
 */
export function buildAssignPayload(orderId, driverId, form = null) {
  const payload = { orderId, driverId };
  if (!form) return payload;
  const exception = {
    justification: String(form.justification ?? "").trim(),
    safeTransportConfirmed: form.safeTransportConfirmed === true,
    customerImpact: form.customerImpact,
  };
  if (form.customerImpact === "CUSTOMER_AUTHORIZED") {
    exception.customerAuthorizationNote = String(form.customerAuthorizationNote ?? "").trim();
  }
  return { ...payload, vehicleClassException: exception };
}

/** A readable message from a failed request (the backend's message, or a list of them). */
export function requestErrorMessage(error) {
  const message = error?.response?.data?.message;
  if (Array.isArray(message) && message.length) return message.join(" ");
  if (typeof message === "string" && message.trim()) return message;
  return "The request failed. Check your connection and try again.";
}
