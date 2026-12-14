import type { DeviceDefinition, ProtocolBlock } from '../../deviceTypes';

/**
 * Top AC Portable EV Charger / topacportableevcharger
 *
 * This device does not provide a device type, so 'topacportableevcharger' is used as deviceId.
 *
 * https://shelly-api-docs.shelly.cloud/gen2/Devices/ShellyX/XT1/TopACPortableEVCharger
 *
 * All values are role based virtual components of the service "service:0". Component ids
 * (Shelly.GetComponents, model S3XT-0S, firmware 2.1.0):
 *
 * - boolean:200 start_charging
 * - enum:200    work_state
 * - number:200  current_limit
 * - number:201  energy_charge
 * - number:202  time_charge
 * - object:200  phase_info
 *
 * Values are pushed via MQTT (<mqttprefix>/status/<component>) and additionally polled via HTTP
 * (addressed by owner and role) as initial value / fallback.
 */

type Role = 'start_charging' | 'work_state' | 'current_limit' | 'energy_charge' | 'time_charge' | 'phase_info';

const components: Record<Role, { type: 'Boolean' | 'Enum' | 'Number' | 'Object'; key: string }> = {
    start_charging: { type: 'Boolean', key: 'boolean:200' },
    work_state: { type: 'Enum', key: 'enum:200' },
    current_limit: { type: 'Number', key: 'number:200' },
    energy_charge: { type: 'Number', key: 'number:201' },
    time_charge: { type: 'Number', key: 'number:202' },
    phase_info: { type: 'Object', key: 'object:200' },
};

type PhaseInfo = {
    total_current?: number;
    total_power?: number;
    total_act_energy?: number;
    phase_a?: { voltage?: number; current?: number; power?: number };
    phase_b?: { voltage?: number; current?: number; power?: number };
    phase_c?: { voltage?: number; current?: number; power?: number };
};

/**
 * Status payload (HTTP GetStatus response and MQTT status topic share the same format):
 * {"value": 5.048, "source": "sys", "last_update_ts": 1797270346}
 *
 * @param value raw payload
 */
const statusValue = (value: string): any => (value ? JSON.parse(value)?.value : undefined);

/**
 * Creates the read part (MQTT push + HTTP poll) for a role
 *
 * @param role role of the virtual component
 * @param funct optional transformation of the status value
 */
function readBlock(role: Role, funct?: (value: any) => unknown): ProtocolBlock {
    const { type, key } = components[role];
    const publishFunct = (value: string): unknown => {
        const statusVal = statusValue(value);
        if (statusVal === undefined || statusVal === null) {
            return undefined;
        }
        return funct ? funct(statusVal) : statusVal;
    };

    return {
        mqtt_publish: `<mqttprefix>/status/${key}`,
        mqtt_publish_funct: publishFunct,
        http_publish: `/rpc/${type}.GetStatus?owner="service:0"&role="${role}"`,
        http_publish_funct: publishFunct,
    };
}

/**
 * Creates the write part (RPC via MQTT) for a role
 *
 * @param role role of the virtual component
 */
function writeBlock(role: Role): ProtocolBlock {
    const { type } = components[role];
    return {
        mqtt_cmd: '<mqttprefix>/rpc',
        mqtt_cmd_funct: (value, self) =>
            JSON.stringify({
                id: self.getNextMsgId(),
                src: 'iobroker',
                method: `${type}.Set`,
                params: { owner: 'service:0', role, value },
            }),
    };
}

const phaseInfo = (funct: (v: PhaseInfo) => number | undefined): ProtocolBlock =>
    readBlock('phase_info', (v: PhaseInfo) => funct(v));

const topacportableevcharger: DeviceDefinition = {
    'Charger.WorkState': {
        mqtt: readBlock('work_state'),
        common: {
            name: 'Work state',
            type: 'string',
            role: 'text',
            read: true,
            write: false,
            states: {
                charger_free: 'Free',
                charger_insert: 'Insert',
                charger_free_fault: 'Free fault',
                charger_wait: 'Wait',
                charger_charging: 'Charging',
                charger_pause: 'Pause',
                charger_end: 'End',
                charger_fault: 'Fault',
            },
        },
    },
    'Charger.CurrentLimit': {
        mqtt: { ...readBlock('current_limit'), ...writeBlock('current_limit') },
        common: {
            name: 'Current limit',
            type: 'number',
            role: 'level',
            unit: 'A',
            read: true,
            write: true,
        },
    },
    'Charger.StartCharging': {
        mqtt: { ...readBlock('start_charging'), ...writeBlock('start_charging') },
        common: {
            name: 'Start charging',
            type: 'boolean',
            role: 'switch',
            read: true,
            write: true,
        },
    },
    'Charger.EnergyCharge': {
        mqtt: readBlock('energy_charge'),
        common: {
            name: 'Session energy consumption',
            type: 'number',
            role: 'value.energy.consumed',
            unit: 'kWh',
            read: true,
            write: false,
        },
    },
    'Charger.TimeCharge': {
        mqtt: readBlock('time_charge'),
        common: {
            name: 'Session duration',
            type: 'number',
            role: 'value',
            unit: 'min',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.TotalCurrent': {
        mqtt: phaseInfo(v => v.total_current),
        common: {
            name: 'Total current',
            type: 'number',
            role: 'value.current',
            unit: 'A',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.TotalPower': {
        mqtt: phaseInfo(v => v.total_power),
        common: {
            name: 'Total power',
            type: 'number',
            role: 'value.power',
            unit: 'kW',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.TotalActEnergy': {
        mqtt: phaseInfo(v => v.total_act_energy),
        common: {
            name: 'Total active energy',
            type: 'number',
            role: 'value.energy.consumed',
            unit: 'kWh',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.PhaseAVoltage': {
        mqtt: phaseInfo(v => v.phase_a?.voltage),
        common: {
            name: 'Phase A voltage',
            type: 'number',
            role: 'value.voltage',
            unit: 'V',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.PhaseACurrent': {
        mqtt: phaseInfo(v => v.phase_a?.current),
        common: {
            name: 'Phase A current',
            type: 'number',
            role: 'value.current',
            unit: 'A',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.PhaseAPower': {
        mqtt: phaseInfo(v => v.phase_a?.power),
        common: {
            name: 'Phase A power',
            type: 'number',
            role: 'value.power',
            unit: 'kW',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.PhaseBVoltage': {
        mqtt: phaseInfo(v => v.phase_b?.voltage),
        common: {
            name: 'Phase B voltage',
            type: 'number',
            role: 'value.voltage',
            unit: 'V',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.PhaseBCurrent': {
        mqtt: phaseInfo(v => v.phase_b?.current),
        common: {
            name: 'Phase B current',
            type: 'number',
            role: 'value.current',
            unit: 'A',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.PhaseBPower': {
        mqtt: phaseInfo(v => v.phase_b?.power),
        common: {
            name: 'Phase B power',
            type: 'number',
            role: 'value.power',
            unit: 'kW',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.PhaseCVoltage': {
        mqtt: phaseInfo(v => v.phase_c?.voltage),
        common: {
            name: 'Phase C voltage',
            type: 'number',
            role: 'value.voltage',
            unit: 'V',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.PhaseCCurrent': {
        mqtt: phaseInfo(v => v.phase_c?.current),
        common: {
            name: 'Phase C current',
            type: 'number',
            role: 'value.current',
            unit: 'A',
            read: true,
            write: false,
        },
    },
    'PhaseInfo.PhaseCPower': {
        mqtt: phaseInfo(v => v.phase_c?.power),
        common: {
            name: 'Phase C power',
            type: 'number',
            role: 'value.power',
            unit: 'kW',
            read: true,
            write: false,
        },
    },
};

export { topacportableevcharger };
