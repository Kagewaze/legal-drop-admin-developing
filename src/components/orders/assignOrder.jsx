import { TbUserPlus } from "react-icons/tb";
import { MdClose } from "react-icons/md";
import { useEffect, useState } from "react";
import { useOrdersContext } from "../../utils/ordersContext";
import { SuccessModal } from "../modals/success";
import customFetch from "../../utils/customFetch";
import { useGlobalContext } from "../../utils/context";
import { SearchEntity } from "../searchEntity";
import { AssignmentCheck } from "./assignmentCheck";
import {
  assignmentDecision,
  buildAssignPayload,
  canSubmitAssignment,
  emptyExceptionForm,
  exceptionFormProblems,
  requestErrorMessage,
} from "../../utils/vehicleClassException";
import {
  buildDropBatchAssignPayload,
  interventionJustificationProblems,
  isDropBatchPath,
} from "../../utils/dropBatchIntervention";
import { DropBatchInterventionFields } from "./dropBatchIntervention";

function submitLabel(dropBatch, decision) {
  if (dropBatch) return "Assign through DropBatch intervention";
  return decision === "exception" ? "Assign with admin override" : "Submit";
}

export const AssignOrder = ({ orderId }) => {
  const [formData, setFormData] = useState({
    orderId: orderId,
    driverId: "",
  });

  const { setShowAssignOrder } = useOrdersContext();
  const { setGlobalLoading } = useGlobalContext();
  const [assignSuccess, setAssignSuccess] = useState(false);
  // The backend's answer for the selected driver (GET admin/orders/:orderId/assignment-check).
  const [check, setCheck] = useState(null);
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [exceptionForm, setExceptionForm] = useState(emptyExceptionForm());
  // A DropBatch order is assigned only through the DropBatch intervention, with a written justification.
  const [dropBatchJustification, setDropBatchJustification] = useState("");
  const [error, setError] = useState("");

  const decision = assignmentDecision(check);
  const dropBatch = isDropBatchPath(check);
  const formProblems = [
    ...(dropBatch ? interventionJustificationProblems(dropBatchJustification) : []),
    ...(decision === "exception" ? exceptionFormProblems(exceptionForm) : []),
  ];
  const canSubmit = canSubmitAssignment({
    driverId: formData.driverId,
    checking,
    checkFailed,
    decision,
    formProblems,
  }) && (!dropBatch || formProblems.length === 0);

  // A new driver gets a fresh check and a fresh override form: an exception is for one driver only.
  useEffect(() => {
    setCheck(null);
    setCheckFailed(false);
    setExceptionForm(emptyExceptionForm());
    setDropBatchJustification("");
    setError("");
    if (!formData.driverId) return undefined;
    let current = true;
    setChecking(true);
    customFetch(`admin/orders/${orderId}/assignment-check?driverId=${encodeURIComponent(formData.driverId)}`)
      .then(({ data }) => {
        if (current) setCheck(data?.data ?? null);
      })
      .catch((failure) => {
        if (!current) return;
        setCheckFailed(true);
        setError(`Could not check this driver: ${requestErrorMessage(failure)}`);
      })
      .finally(() => {
        if (current) setChecking(false);
      });
    return () => {
      current = false;
    };
  }, [orderId, formData.driverId]);

  function updateExceptionForm(field, value) {
    setExceptionForm((form) => ({ ...form, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setError("");
    setGlobalLoading(true);
    const url = "admin/assign-order";
    try {
      const { status } = dropBatch
        ? await customFetch.post(
            `admin/orders/${orderId}/dropbatch-assignment`,
            buildDropBatchAssignPayload(
              formData.driverId,
              dropBatchJustification,
              decision === "exception"
                ? buildAssignPayload(orderId, formData.driverId, exceptionForm).vehicleClassException
                : null
            )
          )
        : await customFetch.post(
            url,
            buildAssignPayload(orderId, formData.driverId, decision === "exception" ? exceptionForm : null)
          );
      if (status === 201) {
        setGlobalLoading(false);
        setAssignSuccess(true);
        setFormData({ orderId: "", driverId: "" });
      }
    } catch (failure) {
      setGlobalLoading(false);
      setError(requestErrorMessage(failure));
    }
  }

  return (
    <section className="modalBG">
      {assignSuccess ? (
        <SuccessModal
          closeModalFunction={setShowAssignOrder}
          message={
            dropBatch
              ? "Driver assigned. They must accept the DropBatch delivery in the app."
              : "Driver assigned successfully"
          }
          closeParentModal={setShowAssignOrder}
        />
      ) : (
        <div className=" longModalContainer border-4 max-h-[90vh] overflow-y-auto">
          {/* header */}
          <div className=" flex gap-x-4 px-4 ">
            <div className=" globalIconBG">
              <TbUserPlus size={24} className=" text-gray700" />
            </div>
            {/* header text */}
            <p className=" flex flex-col mr-auto ">
              <span className=" text-lg font-semibold text-gray900">
                Assign Order
              </span>
              <span className=" text-sm  text-gray600">
                assign order to a driver
              </span>
            </p>
            {/* cancel button */}
            <button onClick={() => setShowAssignOrder(false)}>
              <MdClose size={24} className=" text-gray500" />
            </button>
          </div>

          {/* form */}
          <div>
            <form
              onSubmit={handleSubmit}
              className=" flex flex-col gap-y-2 mt-6 pt-4 border-t  border-gray200 "
            >
              <div className=" px-4">
                <label className=" text-gray500 font-medium text-sm mb-1">
                  Driver ID*
                </label>
                <SearchEntity
                  setFormData={setFormData}
                  formData={formData}
                  routeTitle={"riders"}
                  placeholder={
                    "Search for driver by name, phone number or email..."
                  }
                />
              </div>

              {checking && (
                <p className="px-4 text-sm text-gray500">Checking this driver against the order…</p>
              )}

              <AssignmentCheck
                check={check}
                form={exceptionForm}
                onFormChange={updateExceptionForm}
              />

              {dropBatch && decision !== "blocked" && (
                <DropBatchInterventionFields
                  check={check}
                  justification={dropBatchJustification}
                  onJustificationChange={setDropBatchJustification}
                />
              )}

              {(decision === "exception" || dropBatch) && formProblems.length > 0 && (
                <ul className="mx-4 text-xs text-gray600 list-disc ml-9">
                  {formProblems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              )}

              {error && (
                <p role="alert" className="mx-4 rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">
                  {error}
                </p>
              )}

              {/* submit button */}
              <div className=" px-4 border-t  border-gray200 mt-4 ">
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className=" smallModalButton disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitLabel(dropBatch, decision)}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
