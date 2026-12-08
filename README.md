# TwinSync

An Atlassian Forge app connecting robotics and IoT telemetry to Jira/JSM incidents, Confluence engineering knowledge, and Rovo diagnosis. Native UI Kit renders the issue panel. All AI reasoning runs in Rovo; there are no external LLM calls or Forge LLM token calls.

## Project layout

```text
manifest.yml
package.json / package-lock.json / tsconfig.json
src/
  index.ts                     Forge function exports
  frontend/index.tsx           Native diagnostic panel and Teamwork Graph traversal
  resolvers/
    panel.ts                   User-authorized UI resolver functions
    telemetry.ts               Authenticated gateway webhook and JSM incident creation
    actions.ts                 Three Rovo action handlers
  services/
    model.ts                   Validated telemetry and diagnosis contracts
    presets.ts                 Three synthetic field faults
    atlassian.ts               Jira access checks and API error handling
    store.ts                   Telemetry, batch metadata and per-revision diagnoses
    knowledge.ts               CQL search, REST v2 page reads and seeder
    seed-content.ts            Matrix, batch advisory and calibration SOP
    compatibility.ts           Deterministic Confluence table rule evaluation
    triage.ts                  Evaluation cache, diagnosis validation and comments
scripts/validate-manifest.mjs   Atlassian manifest SDK validation
tests/                         Rule, webhook, triage and Confluence integration tests
```

## Local checks

Use Node **22.23.4+ within 22.x**, or **24.22.1+ within 24.x**, for the current Forge CLI. The deployed app runtime is **nodejs24.x**. Local CLI Node and the deployed runtime are separate. A local Node 22.23.4 executable is included as a development dependency.

```bash
npm ci
npm run check
npm run forge -- settings set usage-analytics false
npm run lint:forge
```

`check` runs strict TypeScript checking, Atlassian's full manifest validator, and automated tests with mocked Atlassian APIs. CLI lint additionally performs Forge's source and scope checks. Neither command proves that site installation, Rovo availability, Graph indexing, or live API permissions work; complete the site walkthrough below after installation.

Persistent storage uses `@forge/kvs`. Storage keys are unchanged, so existing app data remains accessible after migration. SDK versions are captured in the lockfile.

## Register, deploy and install

Prerequisites: an Atlassian developer account, an API token for Forge login, a cloud developer site with Jira, JSM and Confluence, and Rovo enabled to test the agent. Your user must be able to read the target issues and knowledge pages, create Confluence pages in the demo space, and add issue comments. Internal JSM notes require an appropriately licensed agent with permissions on the service project.

The manifest contains TwinSync's registered, public Forge App ID, which is not a credential. Contributors to that registered app can deploy using their own authorized Forge login. To deploy an independent fork, register your fork once to generate your own App ID. Do not re-register an existing installation: registration creates a separate app identity and does not transfer its storage or environment variables.

```bash
npm run forge -- login
# For an independent fork only:
npm run forge -- register
npm run forge -- deploy --environment development
npm run forge -- install --site your-site.atlassian.net --product jira --environment development
npm run forge -- install --site your-site.atlassian.net --product confluence --environment development
```

Use the same site and environment for both installations. The manifest declares Jira required and Confluence optional using Forge's multi-app compatibility model. Jira handles JSM agent issues; no separate JSM installation command is needed. Connect Confluence before searching or seeding knowledge. See [Atlassian multi-app compatibility](https://developer.atlassian.com/platform/forge/app-compatibility/).

After changing scopes, update the installation grants:

```bash
npm run forge -- deploy --environment development
npm run forge -- install --upgrade --site your-site.atlassian.net --product jira --environment development
npm run forge -- install --upgrade --site your-site.atlassian.net --product confluence --environment development
```

## Five-minute demo

If Jira's work-item panel controls do not expose TwinSync, open **Jira → Apps → TwinSync Diagnostics** in Jira's main navigation. Enter an existing work-item key such as `TWIN-1` and click **Open diagnostics**. This standalone page has the same simulator, knowledge setup and triage controls, with the same Jira permission checks. You do not need to create another Jira space or reinstall the app to use it after the updated development version deploys.

Open the diagnostics page on the site where you installed TwinSync. Its URL and work-item keys depend on your own installation; no access to the author's development site is required.

1. Open an existing Jira issue or JSM agent issue, then open **TwinSync Diagnostics** from the issue's apps/panel controls. This is an agent issue panel, not a customer portal panel.
2. Choose **Set up demo knowledge base**. Select a writable Confluence space (or enter its numeric ID), then click **Seed Demo Confluence Docs**. The seeder creates three pages and reuses existing pages with the same titles on repeat runs. It does not overwrite existing engineering documentation. If creation partially fails, rerun to reuse completed pages.
3. Load **A · IMU batch defect**. After Confluence search indexing catches up, refresh diagnostics. Expect `KNOWN_BATCH_DEFECT` / `BATCH_RECALL_ADVISORY`, citing the batch advisory. The recall takes precedence over a compatible firmware row.
4. Click **Run TwinSync Triage**. The deterministic diagnosis is saved and an issue comment is posted. JSM requests receive an **internal note**. Check the displayed comment status; storage success and comment success are tracked separately.
5. Load **B · CAN firmware regression**. Expect `FIRMWARE_REGRESSION` / `INCOMPATIBLE_FIRMWARE`, citing the compatibility matrix.
6. Load **C · Force-torque calibration drift**. Expect `CALIBRATION_DRIFT` / `COMPATIBLE`, citing the recalibration SOP. A compatible firmware pairing does not clear a hardware/calibration fault.
7. Click **Ask Rovo to Diagnose**. TwinSync opens its own Rovo agent with the issue key. The agent reads telemetry, retrieves Confluence evidence, and invokes the save action. Refresh diagnostics when it finishes to see the Rovo diagnosis. Rule-based triage works independently when Rovo is unavailable.
8. After Graph indexing, click **Explore Teamwork Graph links** to traverse the seeded pages' cross-links with the current user's permissions. You can also add links to your own schematics and post-mortems. Graph availability and indexing are separate from Confluence search.

The agent's role is “TwinSync Hardware Triage Engineer”; its manifest display name is **TwinSync Hardware Triage** because Forge limits agent names to 30 characters. It uses the supported [Rovo bridge](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/) to open a conversation. There is no invented manifest `assignable` flag, assignee account, or claim that automatic Jira assignment is enabled. Site-supported assignment behavior and Codegeist bonus eligibility require live verification. Rovo automation-triggered agents cannot execute UPDATE actions; use the interactive chat flow to save this app's diagnosis.

The Teamwork Graph button calls the real `confluencePageLinkedConfluencePages` curated query through `requestTeamworkGraph`, using `read:graph:page:confluence`. It displays linked knowledge; it does not ingest external hardware entities into the Graph or claim a connector submission. See [curated queries](https://developer.atlassian.com/platform/teamwork-graph/curated-queries/). CQL/REST evidence powers the deterministic and Rovo action paths.

## Gateway webhook

Webtrigger URLs are not authentication. Configure a dedicated random secret of at least 32 characters and a comma-separated project allowlist. The secret is never sent to the panel, stored in telemetry, or logged by this app. These commands prompt for values:

```bash
npm run forge -- variables set --encrypt TWINSYNC_INGEST_TOKEN --environment development
npm run forge -- variables set TWINSYNC_ALLOWED_PROJECTS JSM,HW --environment development
npm run forge -- deploy --environment development
npm run forge -- webtrigger --functionKey telemetry-ingest-webhook --environment development
```

Select the Jira installation if prompted and copy the generated URL. Store this example as `telemetry.json`:

```json
{
  "issueKey": "JSM-42",
  "deviceId": "ARM-V4-0089",
  "hardwareRev": "REV-C2",
  "batchId": "BATCH-2026-Q3-04",
  "firmwareVersion": "v2.4.1-rc3",
  "errorCode": "ERR_IMU_GYRO_DRIFT_0x4F",
  "operatingTempC": 68.4,
  "sensorReadings": { "gyroBiasZ": 0.084, "busVoltageV": 23.1, "packetDropPct": 4.2 },
  "logs": "WARN [imu_driver] Kalman filter divergence exceeded threshold (0.05 rad/s) on REV-C2"
}
```

Set `TWINSYNC_WEBHOOK_URL` and `TWINSYNC_GATEWAY_TOKEN` in your gateway shell, then send:

```bash
curl --fail-with-body --request POST "$TWINSYNC_WEBHOOK_URL" \
  --header "Authorization: Bearer $TWINSYNC_GATEWAY_TOKEN" \
  --header 'Content-Type: application/json' \
  --data-binary @telemetry.json
```

A successful update returns HTTP 200 with `issueKey`, `revision`, and `receivedAt`. POST bodies are limited to 64 KB, logs to 16,000 characters, sensor values to 64 finite numbers. Method, payload, auth, configuration and permission failures return appropriate non-2xx statuses.

To create a new JSM incident, omit `issueKey` and include:

```json
"incident": {
  "serviceDeskId": "1",
  "requestTypeId": "2",
  "summary": "Robotic arm field failure: IMU drift"
}
```

Include the same telemetry fields alongside `incident`. Use an incident request type whose only required creation fields are summary/description, and grant the app access to that desk. IDs are specific to your site. The app verifies the desk's project against the allowlist before creating the request and associates its parsed snapshot in Forge Storage. Successful creation returns HTTP 201. This is stored structured data, not a Jira file attachment.

Creation is not exactly-once: avoid blindly retrying a creation POST after a timeout. If creation succeeds but storage fails, the error response includes `createdIssueKey`; retry with that `issueKey` instead of `incident`. Repeated updates to existing issues intentionally produce new snapshot revisions.

## Compatibility rules and diagnosis contracts

Each relevant Confluence page can contain an XHTML table with these headers:

| Hardware Revision | Firmware Version | Batch ID | Error Code | Compatibility | Root Cause | Remediation |
| --- | --- | --- | --- | --- | --- | --- |
| REV-D1 | v2.3.8 | * | ERR_FORCE_TORQUE_OFFSET | COMPATIBLE | CALIBRATION_DRIFT | Follow the approved recalibration SOP. |

Values match exactly; `*` is allowed for firmware, batch and error, while hardware revision must be exact. Rules prioritize recall, incompatible firmware, calibration drift, then qualified pairing. Only explicit table rows execute as rules; prose is returned to Rovo as context. Missing rules or unavailable evidence produce `UNKNOWN`, an additional state that avoids implying compatibility without evidence. Search is capped at 25 pages; pages larger than 96 KB are skipped with a warning to bound Rovo action payloads. Incomplete evidence cannot produce a compatible verdict. The seeded 95% rule-match confidence is a demo heuristic, not a calibrated statistical estimate.

Rovo's save action accepts this JSON string contract:

```json
{
  "revision": "9bb70608-699b-45e9-bb5e-7612baf17af6",
  "category": "KNOWN_BATCH_DEFECT",
  "confidence": 0.95,
  "compatibility": "BATCH_RECALL_ADVISORY",
  "summary": "Batch-specific IMU advisory matches this field fault.",
  "steps": ["Quarantine the unit and follow the cited supplier replacement procedure."],
  "evidenceIds": ["123456"]
}
```

Use the actual latest snapshot revision and returned page IDs. The backend validates the schema, current revision, issue comment permission, citations, and agreement with deterministic compatibility and known root-cause rules. Old diagnoses are stored per revision and never displayed on a newer snapshot. User-facing issue and document calls run as the user; only authenticated gateway operations run as the app. Evidence access is rechecked before displaying saved diagnoses. The evaluation cache is refreshed after permission-filtered document reads and never bypasses those reads.

JSM notes use the Service Management API with `public: false`. An unexpected service-request lookup failure suppresses comment posting. Ordinary repeated saves of the same posted diagnosis do not duplicate comments; network uncertainty or concurrent writers can still cause duplicates. A failed comment remains visible as `failed` without discarding the stored diagnosis. Snapshot updates use last-completed-write semantics; this demo does not implement per-device event ordering, transactional ingestion, automatic retention, or a production replay ledger.

Required scopes from the brief are included. Additional Confluence page/space/write scopes enable seeding and REST v2 reads; JSM scopes enable request creation and internal notes; the Graph page scope enables traversal. No external fetch permissions are declared.

## Troubleshooting and live verification

- **No matching pages:** confirm Confluence is connected on the same site, choose the correct space, and allow search indexing. Titles alone do not constitute a rule.
- **Confluence 401/403:** accept the user's consent prompt and check page restrictions, space permissions, and updated installation grants.
- **Comment failed:** verify Jira add-comment permissions and the user's JSM agent access. Retry triage after resolving access. Check for an existing comment first if a network response was lost.
- **Rovo unavailable:** enable Rovo for the site/user and use interactive chat. Rule-based triage remains available.
- **Graph empty/errors:** link the relevant pages and allow indexing, check graph permissions and preview availability. This does not disable Confluence triage.
- **Gateway 503:** set a secret of at least 32 characters and a nonempty project allowlist, then redeploy the same environment.
- **Deployment ID error:** confirm your Forge account is a contributor to the registered app. For an independent fork, register your own app once before deploying.

Before a demo, install on a real developer site and run presets A/B/C, inspect the seeded Confluence pages, verify the JSM note is internal, complete a Rovo save, and inspect a linked-page Graph result. Local tests use API mocks and do not certify these live integrations. Demo maintenance procedures are synthetic and require engineering approval before use on physical equipment.
