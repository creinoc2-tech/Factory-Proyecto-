import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { DEFAULT_REPO_POLICY, type RepoPolicy } from "@factory/core";
import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import * as navigation from "next/navigation";
import type { SecretState } from "../../app/(dashboard)/repos/actions";
import type { RepoPolicyState } from "../../app/(dashboard)/repos/policy-action";

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// requestSubmit de happy-dom lanza error con un formulario cuyo botón de envío renderizó React, así que despacha lo que haría un navegador.
HTMLFormElement.prototype.requestSubmit = function (this: HTMLFormElement) {
  this.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
};

let policySent: FormData[] = [];
let secretSent: FormData[] = [];
let heldSecret: { release: (state: SecretState) => void } | null = null;
let heldPolicy: { release: () => void } | null = null;
// El router falso responde solo mientras corren las pruebas de este archivo; los demás archivos de prueba conservan el real.
let faking = false;
let holdPolicy = false;

mock.module("next/navigation", () => ({ ...navigation, useRouter: () => (faking ? { refresh: () => {} } : navigation.useRouter()) }));
/** Guarda como lo hace el servidor: el tope como número, sea cual sea su escritura, en la siguiente revisión. */
const savePolicy = async (_previous: RepoPolicyState, form: FormData): Promise<RepoPolicyState> => {
  policySent.push(form);
  if (holdPolicy) {
    const { promise, resolve } = Promise.withResolvers<void>();
    heldPolicy = { release: resolve };
    await promise;
  }
  const cap = String(form.get("maxRunning") ?? "").trim();
  const policy: RepoPolicy = { ...DEFAULT_REPO_POLICY, autonomy: form.get("autonomy") as RepoPolicy["autonomy"], maxRunning: cap === "" ? null : Number(cap) };
  return { kind: "saved", policy, revision: Number(form.get("revision")) + 1 };
};
const saveSecret = (_previous: SecretState, form: FormData): Promise<SecretState> => {
  secretSent.push(form);
  const { promise, resolve } = Promise.withResolvers<SecretState>();
  heldSecret = { release: resolve };
  return promise;
};

const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { RepoPolicyForm } = await import("./repo-policy-form");
const { SecretForm } = await import("./secret-form");

beforeEach(() => {
  faking = true;
  policySent = [];
  secretSent = [];
  heldSecret = null;
  heldPolicy = null;
  holdPolicy = false;
});
afterEach(async () => {
  await act(async () => heldSecret?.release({ kind: "idle" }));
  await act(async () => heldPolicy?.release());
  cleanup();
  faking = false;
});
afterAll(() => GlobalRegistrator.unregister());

const REPO = "acme/web";
const policyForm = (policy: RepoPolicy, revision: number) => <RepoPolicyForm repo={REPO} policy={policy} revision={revision} connected={["claude"]} save={savePolicy} />;
const maxRunning = () => document.querySelector<HTMLInputElement>('input[name="maxRunning"]')!;
const submitPolicy = () => act(async () => fireEvent.submit(document.querySelector('form[aria-label="Policy of acme/web"]')!));

test("a refresh under unsaved policy edits keeps the revision the fields were loaded from, so the save can be refused as stale", async () => {
  const view = render(policyForm(DEFAULT_REPO_POLICY, 1));
  await act(async () => fireEvent.input(maxRunning(), { target: { value: "9" } }));
  // Otra pestaña desactivó auto-merge, y un guardado de secreto en esta página lo volvió a leer.
  view.rerender(policyForm({ ...DEFAULT_REPO_POLICY, autonomy: "off" }, 2));
  expect(maxRunning().value, "the edit survives the refresh").toBe("9");
  await submitPolicy();
  expect(policySent.map((form) => [form.get("revision"), form.get("autonomy")])).toEqual([["1", "auto"]]);
});

test("a refresh while the policy form is clean fills it from the new policy and its revision", async () => {
  const view = render(policyForm(DEFAULT_REPO_POLICY, 1));
  view.rerender(policyForm({ ...DEFAULT_REPO_POLICY, autonomy: "off", maxRunning: 4 }, 2));
  expect(maxRunning().value).toBe("4");
  await submitPolicy();
  expect(policySent.map((form) => [form.get("revision"), form.get("autonomy")])).toEqual([["2", "off"]]);
});

test("after its own save the policy form adopts the revision and policy the save returned, so a cap typed as 03 saves twice without a stale refusal", async () => {
  render(policyForm(DEFAULT_REPO_POLICY, 1));
  await act(async () => fireEvent.input(maxRunning(), { target: { value: "03" } }));
  await submitPolicy();
  expect(maxRunning().value, "the field shows the saved cap").toBe("3");
  // No hace falta refrescar: la propia respuesta del guardado trae la revisión que escribió.
  await act(async () => fireEvent.input(maxRunning(), { target: { value: "04" } }));
  await submitPolicy();
  expect(policySent.map((form) => [form.get("revision"), form.get("maxRunning")])).toEqual([
    ["1", "03"],
    ["2", "04"],
  ]);
});

test("the policy fields are read-only while a save runs, so the saved policy never wipes an edit made meanwhile", async () => {
  holdPolicy = true;
  render(policyForm(DEFAULT_REPO_POLICY, 1));
  await act(async () => fireEvent.input(maxRunning(), { target: { value: "5" } }));
  await submitPolicy();
  expect(maxRunning().readOnly, "the cap is read-only during the save").toBe(true);
  const autonomy = document.querySelector<HTMLSelectElement>('select[name="autonomy"]')!;
  expect(autonomy.closest("[inert]"), "the selects and the Bugbot toggle sit in inert fields").not.toBeNull();
  await act(async () => heldPolicy?.release());
  heldPolicy = null;
  expect(maxRunning().readOnly).toBe(false);
  expect(maxRunning().value).toBe("5");
});

test("a refresh whose policy the fields already show takes its revision even though the form had unsaved edits", async () => {
  const view = render(policyForm(DEFAULT_REPO_POLICY, 1));
  await act(async () => fireEvent.input(maxRunning(), { target: { value: "7" } }));
  // Otra pestaña guardó exactamente el mismo tope.
  view.rerender(policyForm({ ...DEFAULT_REPO_POLICY, maxRunning: 7 }, 2));
  expect(document.body.textContent, "the form is clean again").not.toContain("Unsaved changes");
  await act(async () => fireEvent.input(maxRunning(), { target: { value: "8" } }));
  await submitPolicy();
  expect(policySent.map((form) => [form.get("revision"), form.get("maxRunning")])).toEqual([["2", "8"]]);
});

test("a secret's inputs are read-only while its save runs, so nothing typed then is lost, and empty after it", async () => {
  render(<SecretForm repo={REPO} name="API_TOKEN" save={saveSecret} />);
  const value = document.querySelector<HTMLInputElement>('input[name="value"]')!;
  await act(async () => fireEvent.input(value, { target: { value: "sk-first-000000" } }));
  await act(async () => fireEvent.submit(value.form!));
  expect(secretSent.map((form) => form.get("value"))).toEqual(["sk-first-000000"]);
  expect(value.readOnly, "read-only while the save runs").toBe(true);
  await act(async () => heldSecret?.release({ kind: "saved", message: "API_TOKEN saved for acme/web." }));
  heldSecret = null;
  expect(value.readOnly).toBe(false);
  expect(value.value, "a save empties the value").toBe("");
  expect(document.body.textContent).toContain("API_TOKEN saved for acme/web.");
});
