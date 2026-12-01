/* eslint-disable react/prop-types -- this app declares no prop-types dependency; props are documented on the component. */
import { useState } from "react";
import customFetch from "../../utils/customFetch";
import { requestErrorMessage } from "../../utils/vehicleClassException";
import {
  INTERVENTION_JUSTIFICATION_MAX_LENGTH,
  INTERVENTION_JUSTIFICATION_MIN_LENGTH,
  canReleaseDropBatch,
  interventionJustificationProblems,
} from "../../utils/dropBatchIntervention";

function InterventionHistory({ interventions }) {
  if (!Array.isArray(interventions) || interventions.length === 0) return null;
  return (
    <div className="mt-2 text-xs text-gray600">
      <p className="font-medium text-gray700">Earlier interventions on this order</p>
      <ul className="mt-1 space-y-1">
        {interventions.map((row) => (
          <li key={row.id} className="border-l-2 border-gray200 pl-2">
            {new Date(row.createdAt).toLocaleString()} — {row.action === "RELEASE" ? "Returned to matching" : "Assigned"}:{" "}
            {row.justification}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The DropBatch part of the assign modal, shown when the backend's check says assignmentPath 'dropbatch'.
 * Props: check, justification, onJustificationChange(text).
 */
export function DropBatchInterventionFields({ check, justification, onJustificationChange }) {
  return (
    <div className="mx-4 mt-2 rounded-md bg-blue-50 border border-blue-200 px-3 py-3 text-sm">
      <p className="font-semibold text-blue-900">DropBatch order: administrator intervention</p>
      <p className="mt-1 text-xs text-gray700">
        This assigns the order to the selected driver outside DropBatch trip matching. Any pending trip offer is
        withdrawn, no trip capacity is used, and the driver must accept the delivery in their app. You can return it
        to matching until they accept. The justification is recorded permanently with your account and the time.
      </p>
      <label className="flex flex-col mt-2">
        <span className="text-gray700 font-medium">
          Why this intervention (at least {INTERVENTION_JUSTIFICATION_MIN_LENGTH} characters)
        </span>
        <textarea
          name="dropBatchJustification"
          rows={3}
          maxLength={INTERVENTION_JUSTIFICATION_MAX_LENGTH}
          value={justification}
          onChange={(event) => onJustificationChange(event.target.value)}
          className="mt-1 border border-gray300 rounded-md p-2 text-sm globalInputRingGreen"
          placeholder="e.g. no compatible trip has matched and the customer is waiting"
        />
      </label>
      <InterventionHistory interventions={check?.dropBatch?.interventions} />
    </div>
  );
}

/**
 * "Return to DropBatch matching" for an order an administrator assigned and its driver has not accepted.
 * Props: order (the admin order row), onReleased() (refreshes the page's order).
 */
export function DropBatchRelease({ order, onReleased }) {
  const [open, setOpen] = useState(false);
  const [justification, setJustification] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!canReleaseDropBatch(order)) return null;

  const problems = interventionJustificationProblems(justification);

  async function release() {
    if (problems.length || busy) return;
    setBusy(true);
    setError("");
    try {
      await customFetch.post(`admin/orders/${order.id}/dropbatch-release`, {
        justification: justification.trim(),
      });
      setOpen(false);
      setJustification("");
      onReleased?.();
    } catch (failure) {
      setError(requestErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
      <p className="text-blue-900">
        This DropBatch order was assigned by an administrator and is waiting for the driver to accept it.
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-2 border shadow-sm p-1 rounded-md hover:bg-blue-100 globalTransition text-xs md:text-sm"
        >
          Return to DropBatch matching
        </button>
      ) : (
        <div className="mt-2 flex flex-col gap-y-2">
          <label className="flex flex-col">
            <span className="text-gray700 font-medium">
              Why (at least {INTERVENTION_JUSTIFICATION_MIN_LENGTH} characters)
            </span>
            <textarea
              name="dropBatchReleaseJustification"
              rows={2}
              maxLength={INTERVENTION_JUSTIFICATION_MAX_LENGTH}
              value={justification}
              onChange={(event) => setJustification(event.target.value)}
              className="mt-1 border border-gray300 rounded-md p-2 text-sm globalInputRingGreen"
            />
          </label>
          {error && (
            <p role="alert" className="text-red-800">
              {error}
            </p>
          )}
          <div className="flex gap-x-2">
            <button
              type="button"
              disabled={problems.length > 0 || busy}
              onClick={release}
              className="smallModalButton disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Return to matching
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-gray600 underline">
              Keep the assignment
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
