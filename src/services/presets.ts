import type { Telemetry } from './model';

export const presets: Record<'A' | 'B' | 'C', Telemetry> = {
  A: {
    deviceId: 'ARM-V4-0089', hardwareRev: 'REV-C2', batchId: 'BATCH-2026-Q3-04',
    firmwareVersion: 'v2.4.1-rc3', errorCode: 'ERR_IMU_GYRO_DRIFT_0x4F', operatingTempC: 68.4,
    sensorReadings: { gyroBiasZ: 0.084, busVoltageV: 23.1, packetDropPct: 4.2 },
    logs: 'WARN [imu_driver] Kalman filter divergence exceeded threshold (0.05 rad/s) on REV-C2',
  },
  B: {
    deviceId: 'AGV-D1-0217', hardwareRev: 'REV-D1', batchId: 'BATCH-2026-Q4-01',
    firmwareVersion: 'v2.4.1-rc3', errorCode: 'ERR_CAN_BUS_TIMEOUT_0x12', operatingTempC: 51.2,
    sensorReadings: { busVoltageV: 24.1, packetDropPct: 18.7, canLatencyMs: 124 },
    logs: 'ERROR [can_scheduler] REV-D1 arbitration deadline missed after rc3 update; motor heartbeat timed out.',
  },
  C: {
    deviceId: 'ARM-D1-0312', hardwareRev: 'REV-D1', batchId: 'BATCH-2026-Q4-02',
    firmwareVersion: 'v2.3.8', errorCode: 'ERR_FORCE_TORQUE_OFFSET', operatingTempC: 42.6,
    sensorReadings: { forceOffsetN: 8.4, torqueOffsetNm: 0.61, gyroBiasZ: 0.012, busVoltageV: 24.0 },
    logs: 'WARN [ft_sensor] Unloaded zero offset outside maintenance tolerance following tool change. Field recalibration required.',
  },
};
