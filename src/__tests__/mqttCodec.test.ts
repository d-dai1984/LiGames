import { describe, expect, it } from 'vitest';
import {
  decodeMqttPackets,
  encodeMqttConnect,
  encodeMqttPingReq,
  encodeMqttPublish,
  encodeMqttSubscribe,
} from '../systems/audio/mqttWsClient';

describe('MQTT 3.1.1 WebSocket codec', () => {
  it('encodes CONNECT, SUBSCRIBE, and PINGREQ headers cleanly', () => {
    const connectPkt = encodeMqttConnect('li-car-ABC123', 20);
    expect(connectPkt[0]).toBe(0x10);
    // "MQTT" protocol name bytes
    expect(Array.from(connectPkt.slice(4, 8))).toEqual([0x4d, 0x51, 0x54, 0x54]);

    const subPkt = encodeMqttSubscribe('ligames/v1/ABC123/mic', 7);
    expect(subPkt[0]).toBe(0x82);

    const pingPkt = encodeMqttPingReq();
    expect(Array.from(pingPkt)).toEqual([0xc0, 0x00]);
  });

  it('encodes username/password flags (0xc2) for port-443 authenticated brokers', () => {
    const pkt = encodeMqttConnect('li-phone-XYZ', 20, 'public', 'public');
    expect(pkt[0]).toBe(0x10);
    // Byte layout: [0x10, remLen, 0x00, 0x04, 'M','Q','T','T', 0x04, flags, ...]
    expect(pkt[9]).toBe(0xc2);
  });

  it('round-trips JSON PUBLISH payloads including Chinese text and handles coalesced frames', () => {
    const topic = 'ligames/v1/K9M4PZ/mic';
    const json = JSON.stringify({
      t: 'mic',
      phoneId: 'P-12AB',
      db: 89.5,
      note: '破音暴走',
    });

    const pub = encodeMqttPublish(topic, json);
    const connack = new Uint8Array([0x20, 0x02, 0x00, 0x00]);
    const pingresp = new Uint8Array([0xd0, 0x00]);

    const merged = new Uint8Array(connack.length + pub.length + pingresp.length);
    merged.set(connack, 0);
    merged.set(pub, connack.length);
    merged.set(pingresp, connack.length + pub.length);

    const decoded = decodeMqttPackets(merged);
    expect(decoded).toHaveLength(3);
    expect(decoded[0]).toEqual({ type: 'connack', returnCode: 0 });
    expect(decoded[1]).toEqual({ type: 'publish', topic, payload: json });
    expect(decoded[2]).toEqual({ type: 'pingresp' });
  });
});
