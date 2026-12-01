/* eslint-env node */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithEsbuild } from "vite";

import * as helpers from "./dropBatchIntervention.js";
import * as vehicleHelpers from "./vehicleClassException.js";

const {
  buildDropBatchAssignPayload,
  canReleaseDropBatch,
  interventionJustificationProblems,
  isDropBatchPath,
} = helpers;

// Synthetic rows and check responses. No real records.
const ORDER_ID = "0b8a5d8e-4f0e-4c1f-9a51-2f1d7b1c9e01";
const DRIVER_ID = "7c1e2a90-3b4d-4e5f-8a6b-1c2d3e4f5a60";
const WHY = "No compatible trip has matched for days; the customer is waiting.";
const parked = (over = {}) => ({
  id: ORDER_ID,
  pricingMode: "dropbatch",
  status: "assigned",
  driverUserId: DRIVER_ID,
  isAccepted: false,
  cancellationStatus: null,
  packagePickedUp: null,
  completedAt: null,
  ...over,
});

// ── helpers ──

test("the DropBatch path is the backend's answer, never guessed", () => {
  assert.equal(isDropBatchPath({ assignmentPath: "dropbatch" }), true);
  assert.equal(isDropBatchPath({ assignmentPath: "standard" }), false);
  assert.equal(isDropBatchPath({}), false);
  assert.equal(isDropBatchPath(null), false);
});

test("a justification needs 20 characters, counted as the backend counts them", () => {
  assert.deepEqual(interventionJustificationProblems(WHY), []);
  for (const value of ["", "   too short    ", null, "\u{1F4E6}".repeat(10)]) {
    assert.deepEqual(interventionJustificationProblems(value), [
      "Write a justification of at least 20 characters.",
    ]);
  }
  assert.deepEqual(interventionJustificationProblems("x".repeat(2001)), [
    "Keep the justification to 2000 characters.",
  ]);
});

test("the assignment body carries the driver and the trimmed justification — never an administrator", () => {
  assert.deepEqual(buildDropBatchAssignPayload(DRIVER_ID, `  ${WHY}  `), {
    driverId: DRIVER_ID,
    justification: WHY,
  });
  const exception = { justification: WHY, safeTransportConfirmed: true, customerImpact: "NO_MATERIAL_CHANGE" };
  const body = buildDropBatchAssignPayload(DRIVER_ID, WHY, exception);
  assert.deepEqual(body, { driverId: DRIVER_ID, justification: WHY, vehicleClassException: exception });
  assert.equal(JSON.stringify(body).includes("admin"), false);
});

test("release is offered only for a DropBatch order an administrator parked and its driver has not accepted", () => {
  assert.equal(canReleaseDropBatch(parked()), true);
  for (const over of [
    { pricingMode: "standard" },
    { status: "pending", driverUserId: null },
    { status: "ongoing", isAccepted: true },
    { isAccepted: true },
    { cancellationStatus: "pending" },
    { packagePickedUp: "2026-12-01T10:00:00.000Z" },
    { completedAt: "2026-12-01T11:00:00.000Z" },
  ]) {
    assert.equal(canReleaseDropBatch(parked(over)), false, JSON.stringify(over));
  }
  assert.equal(canReleaseDropBatch(null), false);
  assert.equal(canReleaseDropBatch({ id: "" }), false);
});

// ── the components, rendered ──

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../components/orders/dropBatchIntervention.jsx", import.meta.url), "utf8");
const { code } = await transformWithEsbuild(source, "dropBatchIntervention.jsx", { loader: "jsx", format: "cjs", jsx: "automatic" });
const mod = { exports: {} };
const fetchStub = { post: async () => ({ status: 201 }) };
new Function("require", "module", "exports", code)(
  (name) => {
    if (name === "../../utils/dropBatchIntervention") return helpers;
    if (name === "../../utils/vehicleClassException") return vehicleHelpers;
    if (name === "../../utils/customFetch") return { default: fetchStub, __esModule: true };
    return require(name);
  },
  mod,
  mod.exports
);
const { DropBatchInterventionFields, DropBatchRelease } = mod.exports;
const text = (markup) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

test("the modal's DropBatch section explains the intervention and asks for a justification", () => {
  const markup = renderToStaticMarkup(
    React.createElement(DropBatchInterventionFields, {
      check: { assignmentPath: "dropbatch", dropBatch: { interventions: [] } },
      justification: "",
      onJustificationChange: () => {},
    })
  );
  assert.match(text(markup), /DropBatch order: administrator intervention/);
  assert.match(text(markup), /pending trip offer is withdrawn, no trip capacity is used/);
  assert.match(text(markup), /must accept the delivery in their app/);
  assert.match(markup, /<textarea[^>]*name="dropBatchJustification"/);
});

test("earlier interventions are listed", () => {
  const markup = renderToStaticMarkup(
    React.createElement(DropBatchInterventionFields, {
      check: {
        assignmentPath: "dropbatch",
        dropBatch: {
          interventions: [
            { id: "i1", action: "ASSIGN", justification: "Sample fixture justification text.", createdAt: "2026-12-01T10:00:00.000Z" },
            { id: "i2", action: "RELEASE", justification: "Sample fixture release reason.", createdAt: "2026-12-01T11:00:00.000Z" },
          ],
        },
      },
      justification: "",
      onJustificationChange: () => {},
    })
  );
  assert.match(text(markup), /Earlier interventions on this order/);
  assert.match(text(markup), /Assigned: Sample fixture justification text\./);
  assert.match(text(markup), /Returned to matching: Sample fixture release reason\./);
});

test("the release control appears only for a parked DropBatch order", () => {
  const render = (order) => renderToStaticMarkup(React.createElement(DropBatchRelease, { order, onReleased: () => {} }));
  assert.match(text(render(parked())), /waiting for the driver to accept it/);
  assert.match(render(parked()), />Return to DropBatch matching<\/button>/);
  assert.equal(render(parked({ isAccepted: true, status: "ongoing" })), "");
  assert.equal(render(parked({ pricingMode: "standard" })), "");
});

// ── wiring ──

test("the assign modal sends a DropBatch order to the intervention endpoint, with its justification", () => {
  const modal = readFileSync(new URL("../components/orders/assignOrder.jsx", import.meta.url), "utf8");
  assert.match(modal, /`admin\/orders\/\$\{orderId\}\/dropbatch-assignment`/);
  assert.match(modal, /buildDropBatchAssignPayload\(\s*formData\.driverId,\s*dropBatchJustification,/);
  assert.match(modal, /interventionJustificationProblems\(dropBatchJustification\)/);
  // The ordinary path is untouched.
  assert.match(modal, /buildAssignPayload\(orderId, formData\.driverId, decision === "exception" \? exceptionForm : null\)/);
});

test("the order page offers the release next to the cancellation controls", () => {
  const page = readFileSync(new URL("../components/orders/singleOrder.jsx", import.meta.url), "utf8");
  assert.match(page, /<DropBatchRelease order=\{order\} onReleased=\{fetchSingleOrder\} \/>/);
  const component = readFileSync(new URL("../components/orders/dropBatchIntervention.jsx", import.meta.url), "utf8");
  assert.match(component, /`admin\/orders\/\$\{order\.id\}\/dropbatch-release`/);
});
