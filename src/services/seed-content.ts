const headers = ['Hardware Revision', 'Firmware Version', 'Batch ID', 'Error Code', 'Compatibility', 'Root Cause', 'Remediation'];
function table(rows: string[][]) {
  return `<table><tbody><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
const warning = '<p><strong>TwinSync synthetic demo knowledge. Not approved for real equipment maintenance.</strong></p>';
const pages = [
  {
    title: 'Hardware-Firmware Compatibility Matrix',
    body: warning + '<h2>Robotics controller qualification matrix</h2><p>REV-C2 and REV-D1 controller family. Exact version rows override general qualification assumptions. REV-D1 v2.4.1-rc3 introduced a CAN scheduler timing regression; retain v2.3.8 pending qualification.</p>' + table([
      ['REV-D1', 'v2.4.1-rc3', '*', 'ERR_CAN_BUS_TIMEOUT_0x12', 'INCOMPATIBLE_FIRMWARE', 'FIRMWARE_REGRESSION', 'Keep the unit out of service. Follow change control to roll back to qualified v2.3.8, then validate CAN heartbeat timing on the test bench.'],
      ['REV-D1', 'v2.3.8', '*', '*', 'COMPATIBLE', 'UNKNOWN', 'Firmware is qualified for this revision; investigate the specific fault using the relevant SOP.'],
      ['REV-C2', 'v2.4.1-rc3', '*', '*', 'COMPATIBLE', 'UNKNOWN', 'Firmware pairing is qualified; check batch advisories before any return to service.'],
    ]),
  },
  {
    title: 'Advisory: BATCH-2026-Q3-04 IMU Sensor Defect',
    body: warning + '<h2>Supplier batch containment advisory</h2><p>REV-C2 / BATCH-2026-Q3-04 uses an IMU subassembly with temperature-sensitive gyro bias. ERR_IMU_GYRO_DRIFT_0x4F above 60 C reproduces filter divergence; firmware changes do not repair the sensor. Post-mortem: incoming inspection missed high-temperature soak coverage. BOM revision C2 uses IMU U17 on schematic sheet 4.</p>' + table([
      ['REV-C2', '*', 'BATCH-2026-Q3-04', 'ERR_IMU_GYRO_DRIFT_0x4F', 'BATCH_RECALL_ADVISORY', 'KNOWN_BATCH_DEFECT', 'Quarantine affected units. Open a supplier RMA for IMU replacement and perform the approved temperature-soak acceptance procedure before release.'],
    ]),
  },
  {
    title: 'SOP: Force-Torque & IMU Field Recalibration',
    body: warning + '<h2>Field recalibration SOP</h2><p>Applicable: REV-D1 and REV-C2. For REV-D1 v2.3.8 with ERR_FORCE_TORQUE_OFFSET, unloaded force offset above 5 N or torque offset above 0.4 Nm indicates calibration drift after tool changes. Isolate equipment and use the approved maintenance mode; do not bypass safety interlocks.</p>' + table([
      ['REV-D1', 'v2.3.8', '*', 'ERR_FORCE_TORQUE_OFFSET', 'COMPATIBLE', 'CALIBRATION_DRIFT', 'Follow the maintenance isolation checklist. With the tool unloaded and thermally stable, run the approved zero-offset routine; verify force and torque tolerances against a reference load and record sign-off.'],
    ]) + '<h3>IMU drift follow-up</h3><p>Check batch advisories first. A recalled sensor must be replaced before calibration can be accepted.</p>',
  },
];

const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export const demoPages = pages.map(page => ({ ...page,
  body: page.body + '<h3>Related engineering context</h3><p>' + pages.filter(other => other.title !== page.title)
    .map(other => `<ac:link><ri:page ri:content-title="${escapeAttribute(other.title)}" /></ac:link>`).join(' · ') + '</p>',
}));
