/* eslint-env node */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithEsbuild } from "vite";

import * as helpers from "./vehicleClassException.js";

const {
  assignmentDecision,
  buildAssignPayload,
  emptyExceptionForm,
  exceptionFormProblems,
  requestErrorMessage,
  vehicleLabel,
} = helpers;

// Synthetic assignment-check responses (GET admin/orders/:orderId/assignment-check). No real records.
const ORDER_ID = "0b8a5d8e-4f0e-4c1f-9a51-2f1d7b1c9e01";
const DRIVER_ID = "7c1e2a90-3b4d-4e5f-8a6b-1c2d3e4f5a60";
const check = (over = {}) => ({
  orderId: ORDER_ID,
  trackingCode: "TRK-FIXTURE",
  orderCategory: "delivery",
  requiredVehicle: "suv",
  packageCount: 2,
  driver: { userId: DRIVER_ID, name: "Sample Driver", registeredVehicle: "car" },
  eligible: false,
  vehicleClassMismatch: true,
  normalRejection:
    "This delivery requires a suv or a larger vehicle, and the driver's registered vehicle is car. Ordinary assignment refuses a smaller vehicle class.",
  exceptionAvailable: true,
  blockers: [],
  exceptions: [],
  ...over,
});
const completeForm = (over = {}) => ({
  justification: "  Two small boxes; both fit on the back seat.  ",
  safeTransportConfirmed: true,
  customerImpact: "NO_MATERIAL_CHANGE",
  customerAuthorizationNote: "",
  ...over,
});

// ── decisions ──

test("an eligible driver is assigned the ordinary way", () => {
  assert.equal(assignmentDecision(check({ eligible: true, vehicleClassMismatch: false })), "eligible");
});

test("a vehicle-class mismatch that the backend allows an exception for offers the override", () => {
  assert.equal(assignmentDecision(check()), "exception");
});

test("anything the exception never waives blocks assignment", () => {
  assert.equal(
    assignmentDecision(check({ exceptionAvailable: false, blockers: ["Your driver account has not been approved yet"] })),
    "blocked"
  );
  assert.equal(
    assignmentDecision(check({ vehicleClassMismatch: false, exceptionAvailable: false, blockers: ["Order cannot be assigned"] })),
    "blocked"
  );
});

test("no check yet means no decision, and a malformed check never throws", () => {
  assert.equal(assignmentDecision(null), null);
  assert.equal(assignmentDecision(undefined), null);
  assert.equal(assignmentDecision("x"), null);
});

// ── the form ──

test("a complete form has no problems", () => {
  assert.deepEqual(exceptionFormProblems(completeForm()), []);
  assert.deepEqual(
    exceptionFormProblems(completeForm({ customerImpact: "CUSTOMER_AUTHORIZED", customerAuthorizationNote: "Agreed by phone, 10:15" })),
    []
  );
});

test("an empty form lists the justification, the confirmation and the customer impact", () => {
  assert.deepEqual(exceptionFormProblems(emptyExceptionForm()), [
    "Write a justification of at least 20 characters.",
    "Confirm the package can be safely transported in the selected vehicle.",
    "Choose how this affects the customer's booked service.",
  ]);
});

test("a justification that is short once trimmed is not enough", () => {
  assert.deepEqual(exceptionFormProblems(completeForm({ justification: "     fits fine       " })), [
    "Write a justification of at least 20 characters.",
  ]);
});

test("a customer authorization needs a note of how and when", () => {
  assert.deepEqual(exceptionFormProblems(completeForm({ customerImpact: "CUSTOMER_AUTHORIZED", customerAuthorizationNote: "  ok  " })), [
    "Say how and when the customer agreed (at least 10 characters).",
  ]);
});

test("only an explicit confirmation counts", () => {
  for (const value of [false, "true", 1, undefined]) {
    assert.deepEqual(exceptionFormProblems(completeForm({ safeTransportConfirmed: value })), [
      "Confirm the package can be safely transported in the selected vehicle.",
    ]);
  }
});

// ── when the modal may submit ──

test("submit: ordinary when eligible, the override only once complete, never when blocked", () => {
  const base = { driverId: DRIVER_ID, checking: false, checkFailed: false };
  assert.equal(helpers.canSubmitAssignment({ ...base, decision: "eligible" }), true);
  assert.equal(helpers.canSubmitAssignment({ ...base, decision: "exception", formProblems: ["x"] }), false);
  assert.equal(helpers.canSubmitAssignment({ ...base, decision: "exception", formProblems: [] }), true);
  assert.equal(helpers.canSubmitAssignment({ ...base, decision: "blocked" }), false);
});

test("submit: never without a driver, never mid-check, and ordinary-only when the check could not be fetched", () => {
  assert.equal(helpers.canSubmitAssignment({ driverId: "", decision: "eligible" }), false);
  assert.equal(helpers.canSubmitAssignment({ driverId: DRIVER_ID, checking: true, decision: "eligible" }), false);
  assert.equal(helpers.canSubmitAssignment({ driverId: DRIVER_ID, checking: false, decision: null }), false);
  assert.equal(helpers.canSubmitAssignment({ driverId: DRIVER_ID, checking: false, checkFailed: true, decision: null }), true);
  // No check result, so the payload carries no exception (decision is not "exception").
  assert.deepEqual(buildAssignPayload(ORDER_ID, DRIVER_ID, null), { orderId: ORDER_ID, driverId: DRIVER_ID });
});

// ── what is sent ──

test("an ordinary assignment sends the order and the driver only", () => {
  assert.deepEqual(buildAssignPayload(ORDER_ID, DRIVER_ID), { orderId: ORDER_ID, driverId: DRIVER_ID });
});

test("an exception sends the trimmed justification, the confirmation and the customer impact — never an administrator", () => {
  const payload = buildAssignPayload(ORDER_ID, DRIVER_ID, completeForm({ customerAuthorizationNote: "ignored when not authorized" }));
  assert.deepEqual(payload, {
    orderId: ORDER_ID,
    driverId: DRIVER_ID,
    vehicleClassException: {
      justification: "Two small boxes; both fit on the back seat.",
      safeTransportConfirmed: true,
      customerImpact: "NO_MATERIAL_CHANGE",
    },
  });
  assert.equal(JSON.stringify(payload).includes("admin"), false);
});

test("a customer-authorized exception sends the trimmed note", () => {
  const payload = buildAssignPayload(
    ORDER_ID,
    DRIVER_ID,
    completeForm({ customerImpact: "CUSTOMER_AUTHORIZED", customerAuthorizationNote: "  Agreed by phone, 10:15  " })
  );
  assert.equal(payload.vehicleClassException.customerAuthorizationNote, "Agreed by phone, 10:15");
});

test("request errors read the backend's message, including validation lists", () => {
  assert.equal(
    requestErrorMessage({ response: { data: { message: "This job requires a suv and your registered vehicle is car" } } }),
    "This job requires a suv and your registered vehicle is car"
  );
  assert.equal(requestErrorMessage({ response: { data: { message: ["A", "B"] } } }), "A B");
  assert.equal(requestErrorMessage(new Error("Network Error")), "The request failed. Check your connection and try again.");
});

test("vehicle names read as people say them", () => {
  assert.equal(vehicleLabel("suv"), "SUV");
  assert.equal(vehicleLabel("cargo_van"), "Cargo van");
  assert.equal(vehicleLabel("boxtruck"), "Box truck");
  assert.equal(vehicleLabel("sedan"), "Sedan (car class)");
  assert.equal(vehicleLabel(null), "Not set");
  assert.equal(vehicleLabel("luxury_suv"), "luxury_suv");
});

// ── the panel, rendered ──

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../components/orders/assignmentCheck.jsx", import.meta.url), "utf8");
const { code } = await transformWithEsbuild(source, "assignmentCheck.jsx", { loader: "jsx", format: "cjs", jsx: "automatic" });
const mod = { exports: {} };
new Function("require", "module", "exports", code)(
  (name) => (name === "../../utils/vehicleClassException" ? helpers : require(name)),
  mod,
  mod.exports
);
const { AssignmentCheck } = mod.exports;
const noop = () => {};
const render = (c, form = emptyExceptionForm()) =>
  renderToStaticMarkup(React.createElement(AssignmentCheck, { check: c, form, onFormChange: noop }));
const text = (markup) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

test("the warning names the required class, the registered class, the driver, the order and the reason", () => {
  const shown = text(render(check()));
  assert.match(shown, /Vehicle-class exception required/);
  assert.match(shown, /Required vehicle class SUV/);
  assert.match(shown, /Driver's registered vehicle Car/);
  assert.match(shown, /Driver Sample Driver/);
  assert.match(shown, /Order TRK-FIXTURE \(0b8a5d8e-4f0e-4c1f-9a51-2f1d7b1c9e01\)/);
  assert.match(shown, /Why ordinary assignment is refused This delivery requires a suv or a larger vehicle/);
});

test("the override asks for a justification, a safe-transport confirmation and the customer impact", () => {
  const markup = render(check());
  assert.match(markup, /<textarea[^>]*name="justification"/);
  assert.match(markup, /<input[^>]*type="checkbox"[^>]*name="safeTransportConfirmed"/);
  assert.match(text(markup), /I confirm this package can be safely transported in the driver's Car/);
  assert.match(markup, /<input[^>]*type="radio"[^>]*name="customerImpact"[^>]*value="NO_MATERIAL_CHANGE"/);
  assert.match(markup, /<input[^>]*type="radio"[^>]*name="customerImpact"[^>]*value="CUSTOMER_AUTHORIZED"/);
  assert.match(text(markup), /applies to this order and this driver only/);
  // The customer note appears only once the customer is said to have authorized it.
  assert.doesNotMatch(markup, /name="customerAuthorizationNote"/);
  assert.match(render(check(), completeForm({ customerImpact: "CUSTOMER_AUTHORIZED" })), /<textarea[^>]*name="customerAuthorizationNote"/);
});

test("a blocked driver is shown why, with no override form", () => {
  const markup = render(
    check({ exceptionAvailable: false, blockers: ["Your driver account has not been approved yet, so you cannot accept jobs"] })
  );
  assert.match(text(markup), /cannot be assigned/);
  assert.match(text(markup), /Your driver account has not been approved yet/);
  assert.doesNotMatch(markup, /name="justification"/);
});

test("an eligible driver is shown as eligible, with no warning and no override form", () => {
  const markup = render(check({ eligible: true, vehicleClassMismatch: false, exceptionAvailable: false, normalRejection: null }));
  assert.match(text(markup), /meets this order's requirements/);
  assert.doesNotMatch(markup, /Vehicle-class exception required/);
  assert.doesNotMatch(markup, /name="justification"/);
});

test("earlier exceptions on the order are listed", () => {
  const markup = render(
    check({
      exceptions: [
        {
          id: "e1",
          driverUserId: DRIVER_ID,
          adminUserId: "a1",
          requiredVehicle: "suv",
          driverVehicle: "car",
          justification: "Sample justification for a fixture row.",
          customerImpact: "NO_MATERIAL_CHANGE",
          customerAuthorizationNote: null,
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
    })
  );
  assert.match(text(markup), /Exceptions already recorded on this order/);
  assert.match(text(markup), /Sample justification for a fixture row\./);
});

test("nothing is rendered before a driver is checked", () => {
  assert.equal(render(null), "");
});

// ── the modal wiring ──

test("the assign modal checks the selected driver and sends the exception only when one is offered", () => {
  const modal = readFileSync(new URL("../components/orders/assignOrder.jsx", import.meta.url), "utf8");
  assert.match(modal, /admin\/orders\/\$\{orderId\}\/assignment-check\?driverId=\$\{/);
  assert.match(modal, /buildAssignPayload\(\s*orderId,\s*formData\.driverId,\s*decision === "exception" \? exceptionForm : null\s*\)/);
  assert.match(modal, /<AssignmentCheck\b/);
});
