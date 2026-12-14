const assert = require('node:assert');
const { topacportableevcharger: device } = require('../build/lib/devices/poweredbyshelly/topacportableevcharger');

// Payloads recorded from a real device (S3XT-0S, firmware 2.1.0, MQTT prefix "Shelly-Wallbox")
const phaseInfoStatus = JSON.stringify({
    value: {
        counter: { total: 5.197, minute_ts: 1797270240, by_minute: [0.024, 0.024, 0.024] },
        total_current: 6.1,
        total_power: 1.418,
        total_act_energy: 5.197,
        phase_a: { voltage: 232.5, current: 6.1, power: 1.418 },
        phase_b: { voltage: 0, current: 0, power: 0 },
        phase_c: { voltage: 0, current: 0, power: 0 },
    },
    source: 'sys',
    last_update_ts: 1797270346,
});

const self = { getNextMsgId: () => 42 };

function publish(stateId, payload) {
    const block = device[stateId].mqtt;
    return {
        mqtt: block.mqtt_publish_funct(payload, self),
        http: block.http_publish_funct(payload, self),
    };
}

describe('Top AC Portable EV Charger', function () {
    it('subscribes to the status topics of the virtual components', function () {
        const expected = {
            'Charger.StartCharging': 'boolean:200',
            'Charger.WorkState': 'enum:200',
            'Charger.CurrentLimit': 'number:200',
            'Charger.EnergyCharge': 'number:201',
            'Charger.TimeCharge': 'number:202',
            'PhaseInfo.TotalPower': 'object:200',
            'PhaseInfo.PhaseCVoltage': 'object:200',
        };
        for (const [stateId, key] of Object.entries(expected)) {
            assert.strictEqual(device[stateId].mqtt.mqtt_publish, `<mqttprefix>/status/${key}`, stateId);
        }
    });

    it('polls by owner and role', function () {
        assert.strictEqual(
            device['Charger.EnergyCharge'].mqtt.http_publish,
            '/rpc/Number.GetStatus?owner="service:0"&role="energy_charge"',
        );
        assert.strictEqual(
            device['PhaseInfo.TotalPower'].mqtt.http_publish,
            '/rpc/Object.GetStatus?owner="service:0"&role="phase_info"',
        );
    });

    it('parses number, enum and boolean status', function () {
        assert.deepStrictEqual(
            publish('Charger.EnergyCharge', '{"value":5.048,"source":"sys","last_update_ts":1797270346}'),
            { mqtt: 5.048, http: 5.048 },
        );
        assert.deepStrictEqual(
            publish('Charger.CurrentLimit', '{"value":6,"source":"rpc","last_update_ts":1797265942}'),
            { mqtt: 6, http: 6 },
        );
        assert.deepStrictEqual(
            publish('Charger.WorkState', '{"value":"charger_charging","source":"sys","last_update_ts":1797257328}'),
            { mqtt: 'charger_charging', http: 'charger_charging' },
        );
        assert.deepStrictEqual(
            publish('Charger.StartCharging', '{"value":true,"source":"sys","last_update_ts":1797257328}'),
            { mqtt: true, http: true },
        );
    });

    it('parses phase info', function () {
        assert.strictEqual(publish('PhaseInfo.TotalCurrent', phaseInfoStatus).mqtt, 6.1);
        assert.strictEqual(publish('PhaseInfo.TotalPower', phaseInfoStatus).mqtt, 1.418);
        assert.strictEqual(publish('PhaseInfo.TotalActEnergy', phaseInfoStatus).mqtt, 5.197);
        assert.strictEqual(publish('PhaseInfo.PhaseAVoltage', phaseInfoStatus).mqtt, 232.5);
        assert.strictEqual(publish('PhaseInfo.PhaseACurrent', phaseInfoStatus).mqtt, 6.1);
        assert.strictEqual(publish('PhaseInfo.PhaseAPower', phaseInfoStatus).mqtt, 1.418);
        assert.strictEqual(publish('PhaseInfo.PhaseBCurrent', phaseInfoStatus).mqtt, 0);
        assert.strictEqual(publish('PhaseInfo.PhaseCVoltage', phaseInfoStatus).http, 0);
    });

    it('ignores empty payloads', function () {
        assert.strictEqual(publish('Charger.EnergyCharge', '').mqtt, undefined);
        assert.strictEqual(publish('PhaseInfo.TotalPower', '{"value":null}').mqtt, undefined);
    });

    it('sets values by owner and role via MQTT RPC', function () {
        const block = device['Charger.CurrentLimit'].mqtt;
        assert.strictEqual(block.mqtt_cmd, '<mqttprefix>/rpc');
        assert.deepStrictEqual(JSON.parse(block.mqtt_cmd_funct(10, self)), {
            id: 42,
            src: 'iobroker',
            method: 'Number.Set',
            params: { owner: 'service:0', role: 'current_limit', value: 10 },
        });
        assert.strictEqual(
            JSON.parse(device['Charger.StartCharging'].mqtt.mqtt_cmd_funct(false, self)).method,
            'Boolean.Set',
        );
    });
});
