/* eslint-disable react/prop-types -- this app declares no prop-types dependency; props are documented on the component. */
import {
  CUSTOMER_IMPACT_OPTIONS,
  JUSTIFICATION_MAX_LENGTH,
  JUSTIFICATION_MIN_LENGTH,
  CUSTOMER_NOTE_MAX_LENGTH,
  assignmentDecision,
  vehicleLabel,
} from "../../utils/vehicleClassException";

const Row = ({ label, children }) => (
  <div className="flex flex-col sm:flex-row sm:gap-x-2 text-sm">
    <dt className="text-gray500 font-medium sm:w-56 shrink-0">{label}</dt>
    <dd className="text-gray900 break-words">{children}</dd>
  </div>
);

function RecordedExceptions({ exceptions }) {
  if (!Array.isArray(exceptions) || exceptions.length === 0) return null;
  return (
    <div className="mt-3 text-xs text-gray600">
      <p className="font-medium text-gray700">Exceptions already recorded on this order</p>
      <ul className="mt-1 space-y-1">
        {exceptions.map((row) => (
          <li key={row.id} className="border-l-2 border-gray200 pl-2">
            {new Date(row.createdAt).toLocaleString()} — {vehicleLabel(row.driverVehicle)} for a{" "}
            {vehicleLabel(row.requiredVehicle)} delivery ({row.customerImpact}): {row.justification}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * What the assign modal shows once a driver is chosen, from GET admin/orders/:orderId/assignment-check.
 * Props: check (the backend's answer, or null before one), form (the override form), onFormChange(field, value).
 *
 * Ordinary assignment and every non-waivable refusal are the backend's decisions; this only shows them.
 * The override form appears only when the backend says the vehicle class is the one thing in the way and
 * an exception may be granted.
 */
export function AssignmentCheck({ check, form, onFormChange }) {
  const decision = assignmentDecision(check);
  if (!decision) return null;

  if (decision === "eligible") {
    return (
      <p className="mx-4 mt-2 rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-800">
        {check.driver?.name || "This driver"} meets this order&apos;s requirements and can be assigned.
      </p>
    );
  }

  if (decision === "blocked") {
    return (
      <div className="mx-4 mt-2 rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">
        <p className="font-medium">This driver cannot be assigned to this order.</p>
        <ul className="list-disc ml-5 mt-1">
          {(check.blockers ?? []).map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        <RecordedExceptions exceptions={check.exceptions} />
      </div>
    );
  }

  const registered = vehicleLabel(check.driver?.registeredVehicle);
  const set = (field) => (event) =>
    onFormChange(field, event.target.type === "checkbox" ? event.target.checked : event.target.value);

  return (
    <div className="mx-4 mt-2 rounded-md bg-amber-50 border border-amber-300 px-3 py-3">
      <p className="font-semibold text-amber-900">Vehicle-class exception required</p>
      <dl className="mt-2 space-y-1">
        <Row label="Order">
          {check.trackingCode} ({check.orderId})
        </Row>
        <Row label="Driver">{check.driver?.name || check.driver?.userId}</Row>
        <Row label="Required vehicle class">{vehicleLabel(check.requiredVehicle)}</Row>
        <Row label="Driver's registered vehicle">{registered}</Row>
        <Row label="Why ordinary assignment is refused">{check.normalRejection}</Row>
      </dl>

      <fieldset className="mt-4 border-t border-amber-200 pt-3 flex flex-col gap-y-3">
        <legend className="text-sm font-semibold text-gray900">Admin override</legend>
        <p className="text-xs text-gray600">
          This exception applies to this order and this driver only. It waives the vehicle class and nothing
          else, and it is recorded permanently with your account and the time.
        </p>

        <label className="flex flex-col text-sm">
          <span className="text-gray700 font-medium">Justification (at least {JUSTIFICATION_MIN_LENGTH} characters)</span>
          <textarea
            name="justification"
            rows={3}
            maxLength={JUSTIFICATION_MAX_LENGTH}
            value={form.justification}
            onChange={set("justification")}
            className="mt-1 border border-gray300 rounded-md p-2 text-sm globalInputRingGreen"
            placeholder="Why this driver, and why the package fits their vehicle"
          />
        </label>

        <label className="flex items-start gap-x-2 text-sm">
          <input
            type="checkbox"
            name="safeTransportConfirmed"
            checked={form.safeTransportConfirmed === true}
            onChange={set("safeTransportConfirmed")}
            className="mt-1"
          />
          <span>I confirm this package can be safely transported in the driver&apos;s {registered}.</span>
        </label>

        <div className="flex flex-col gap-y-1 text-sm" role="radiogroup" aria-label="Customer impact">
          <span className="text-gray700 font-medium">Customer&apos;s booked service</span>
          {CUSTOMER_IMPACT_OPTIONS.map((option) => (
            <label key={option.value} className="flex items-start gap-x-2">
              <input
                type="radio"
                name="customerImpact"
                value={option.value}
                checked={form.customerImpact === option.value}
                onChange={set("customerImpact")}
                className="mt-1"
              />
              <span>
                {option.label}
                <span className="block text-xs text-gray500">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>

        {form.customerImpact === "CUSTOMER_AUTHORIZED" && (
          <label className="flex flex-col text-sm">
            <span className="text-gray700 font-medium">How and when the customer agreed</span>
            <textarea
              name="customerAuthorizationNote"
              rows={2}
              maxLength={CUSTOMER_NOTE_MAX_LENGTH}
              value={form.customerAuthorizationNote}
              onChange={set("customerAuthorizationNote")}
              className="mt-1 border border-gray300 rounded-md p-2 text-sm globalInputRingGreen"
              placeholder="e.g. by phone, and when"
            />
          </label>
        )}
      </fieldset>
      <RecordedExceptions exceptions={check.exceptions} />
    </div>
  );
}
