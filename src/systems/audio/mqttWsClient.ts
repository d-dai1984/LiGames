export type DecodedMqttPacket =
  | { type: 'connack'; returnCode: number }
  | { type: 'suback'; packetId: number }
  | { type: 'publish'; topic: string; payload: string }
  | { type: 'pingresp' }
  | { type: 'other'; rawType: number };

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function encodeUtf8String(value: string): Uint8Array {
  const bytes = textEncoder.encode(value);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function encodeRemainingLength(length: number): number[] {
  const digits: number[] = [];
  let x = length;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) {
      encodedByte |= 0x80;
    }
    digits.push(encodedByte);
  } while (x > 0);
  return digits;
}

function packPacket(headerByte: number, body: Uint8Array): Uint8Array {
  const remLen = encodeRemainingLength(body.length);
  const out = new Uint8Array(1 + remLen.length + body.length);
  out[0] = headerByte;
  out.set(remLen, 1);
  out.set(body, 1 + remLen.length);
  return out;
}

/**
 * Encodes an MQTT 3.1.1 CONNECT packet (Clean Session = 1) with optional username/password auth.
 */
export function encodeMqttConnect(
  clientId: string,
  keepAliveSec = 20,
  username?: string,
  password?: string,
): Uint8Array {
  const safeKeepAlive = Math.max(5, Math.min(65535, Math.round(keepAliveSec)));
  let connectFlags = 0x02; // Clean Session
  const chunks: Uint8Array[] = [];

  chunks.push(encodeUtf8String(clientId));
  if (username !== undefined) {
    connectFlags |= 0x80;
    chunks.push(encodeUtf8String(username));
  }
  if (password !== undefined) {
    connectFlags |= 0x40;
    chunks.push(encodeUtf8String(password));
  }

  const variableHeader = new Uint8Array([
    0x00, 0x04, // Protocol Name length (4)
    0x4d, 0x51, 0x54, 0x54, // "MQTT"
    0x04, // Protocol Level 4 (3.1.1)
    connectFlags,
    (safeKeepAlive >> 8) & 0xff,
    safeKeepAlive & 0xff,
  ]);

  let totalLen = variableHeader.length;
  for (const chunk of chunks) {
    totalLen += chunk.length;
  }

  const body = new Uint8Array(totalLen);
  body.set(variableHeader, 0);
  let offset = variableHeader.length;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }

  return packPacket(0x10, body);
}

/**
 * Encodes an MQTT 3.1.1 SUBSCRIBE packet (QoS 0).
 */
export function encodeMqttSubscribe(topic: string, packetId = 1): Uint8Array {
  const topicBytes = encodeUtf8String(topic);
  const body = new Uint8Array(2 + topicBytes.length + 1);
  body[0] = (packetId >> 8) & 0xff;
  body[1] = packetId & 0xff;
  body.set(topicBytes, 2);
  body[2 + topicBytes.length] = 0x00; // Requested QoS 0
  return packPacket(0x82, body);
}

/**
 * Encodes an MQTT 3.1.1 PUBLISH packet (QoS 0, no retain).
 */
export function encodeMqttPublish(topic: string, payloadStr: string): Uint8Array {
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = textEncoder.encode(payloadStr);
  const body = new Uint8Array(topicBytes.length + payloadBytes.length);
  body.set(topicBytes, 0);
  body.set(payloadBytes, topicBytes.length);
  return packPacket(0x30, body);
}

export function encodeMqttPingReq(): Uint8Array {
  return new Uint8Array([0xc0, 0x00]);
}

/**
 * Decodes one or more MQTT 3.1.1 control packets from a single WebSocket binary frame.
 * Handles coalesced packets and QoS > 0 PUBLISH packet identifiers cleanly.
 */
export function decodeMqttPackets(chunk: Uint8Array): DecodedMqttPacket[] {
  const packets: DecodedMqttPacket[] = [];
  let offset = 0;

  while (offset + 2 <= chunk.length) {
    const header = chunk[offset];
    const packetType = header & 0xf0;

    let idx = offset + 1;
    let multiplier = 1;
    let remainingLength = 0;
    let lengthComplete = false;

    while (idx < chunk.length && multiplier <= 128 * 128 * 128) {
      const encodedByte = chunk[idx++];
      remainingLength += (encodedByte & 0x7f) * multiplier;
      if ((encodedByte & 0x80) === 0) {
        lengthComplete = true;
        break;
      }
      multiplier *= 128;
    }

    if (!lengthComplete || idx + remainingLength > chunk.length) {
      break;
    }

    const bodyStart = idx;
    const bodyEnd = idx + remainingLength;

    if (packetType === 0x20 && remainingLength >= 2) {
      packets.push({ type: 'connack', returnCode: chunk[bodyStart + 1] });
    } else if (packetType === 0x90 && remainingLength >= 2) {
      packets.push({
        type: 'suback',
        packetId: (chunk[bodyStart] << 8) | chunk[bodyStart + 1],
      });
    } else if (packetType === 0xd0) {
      packets.push({ type: 'pingresp' });
    } else if (packetType === 0x30 && remainingLength >= 2) {
      const topicLen = (chunk[bodyStart] << 8) | chunk[bodyStart + 1];
      let payloadStart = bodyStart + 2 + topicLen;
      const qos = (header >> 1) & 0x03;
      if (qos > 0) {
        payloadStart += 2; // Skip Packet Identifier on QoS 1/2
      }
      if (payloadStart <= bodyEnd) {
        const topic = textDecoder.decode(
          chunk.subarray(bodyStart + 2, bodyStart + 2 + topicLen),
        );
        const payload = textDecoder.decode(chunk.subarray(payloadStart, bodyEnd));
        packets.push({ type: 'publish', topic, payload });
      }
    } else {
      packets.push({ type: 'other', rawType: packetType });
    }

    offset = bodyEnd;
  }

  return packets;
}

export type MqttConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface MqttBrokerConfig {
  id: string;
  label: string;
  url: string;
  username?: string;
  password?: string;
}

export interface MqttWsOptions {
  broker: MqttBrokerConfig;
  clientIdPrefix: string;
  keepAliveSec?: number;
  connectTimeoutMs?: number;
  reconnectDelayMs?: number;
  onStatus?: (status: MqttConnectionStatus, broker: MqttBrokerConfig) => void;
  onMessage?: (topic: string, payload: string, broker: MqttBrokerConfig) => void;
}

/**
 * Single-broker persistent MQTT over WebSocket connection (never rotates across
 * unrelated clusters, avoiding split-brain between car and phone).
 */
export class MqttWsConnection {
  private readonly options: MqttWsOptions;
  private readonly subscriptions = new Set<string>();
  private ws: WebSocket | null = null;
  private packetIdCounter = 1;
  private disposed = false;
  private connected = false;
  private connectTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private rxBuffer = new Uint8Array(0);

  constructor(options: MqttWsOptions) {
    this.options = options;
  }

  getBroker(): MqttBrokerConfig {
    return this.options.broker;
  }

  isConnected(): boolean {
    return this.connected && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  connect(): void {
    this.disposed = false;
    this.openSocket('connecting');
  }

  subscribe(topic: string): void {
    this.subscriptions.add(topic);
    if (this.isConnected() && this.ws) {
      const pid = (this.packetIdCounter++ % 65000) + 1;
      this.ws.send(encodeMqttSubscribe(topic, pid));
    }
  }

  publish(topic: string, payload: string): boolean {
    if (!this.isConnected() || !this.ws) {
      return false;
    }
    try {
      this.ws.send(encodeMqttPublish(topic, payload));
      return true;
    } catch {
      return false;
    }
  }

  close(): void {
    this.disposed = true;
    this.connected = false;
    this.clearTimers();
    this.rxBuffer = new Uint8Array(0);
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore teardown errors
      }
      this.ws = null;
    }
    this.options.onStatus?.('idle', this.options.broker);
  }

  private clearTimers(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private openSocket(statusLabel: MqttConnectionStatus): void {
    if (this.disposed) return;
    this.clearTimers();
    this.connected = false;
    this.rxBuffer = new Uint8Array(0);

    const { broker } = this.options;
    this.options.onStatus?.(statusLabel, broker);

    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore previous socket close errors
      }
      this.ws = null;
    }

    let socket: WebSocket;
    try {
      socket = new WebSocket(broker.url, 'mqtt');
      socket.binaryType = 'arraybuffer';
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;
    const timeoutMs = this.options.connectTimeoutMs ?? 4500;
    this.connectTimer = window.setTimeout(() => {
      if (!this.connected && !this.disposed) {
        try {
          socket.close();
        } catch {
          // Ignore
        }
        this.scheduleReconnect();
      }
    }, timeoutMs);

    socket.onopen = () => {
      if (this.disposed || this.ws !== socket) return;
      const rand = Math.random().toString(36).slice(2, 8);
      const clientId = `${this.options.clientIdPrefix}-${rand}`;
      socket.send(
        encodeMqttConnect(
          clientId,
          this.options.keepAliveSec ?? 20,
          broker.username,
          broker.password,
        ),
      );
    };

    socket.onmessage = (event) => {
      if (this.disposed || this.ws !== socket) return;
      if (!(event.data instanceof ArrayBuffer)) return;

      const incoming = new Uint8Array(event.data);
      const combined = new Uint8Array(this.rxBuffer.length + incoming.length);
      combined.set(this.rxBuffer, 0);
      combined.set(incoming, this.rxBuffer.length);

      const packets = decodeMqttPackets(combined);
      if (packets.length === 0) {
        this.rxBuffer = combined.length > 65536 ? new Uint8Array(0) : combined;
        return;
      }
      this.rxBuffer = new Uint8Array(0);

      for (const pkt of packets) {
        if (pkt.type === 'connack') {
          if (pkt.returnCode === 0) {
            this.connected = true;
            if (this.connectTimer !== null) {
              window.clearTimeout(this.connectTimer);
              this.connectTimer = null;
            }
            this.options.onStatus?.('connected', broker);
            for (const topic of this.subscriptions) {
              const pid = (this.packetIdCounter++ % 65000) + 1;
              socket.send(encodeMqttSubscribe(topic, pid));
            }
            this.startKeepAlive(socket);
          } else {
            this.scheduleReconnect();
          }
        } else if (pkt.type === 'publish') {
          this.options.onMessage?.(pkt.topic, pkt.payload, broker);
        }
      }
    };

    socket.onerror = () => {
      // onclose triggers reconnect
    };

    socket.onclose = () => {
      if (this.disposed || this.ws !== socket) return;
      this.connected = false;
      this.scheduleReconnect();
    };
  }

  private startKeepAlive(socket: WebSocket): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
    }
    this.pingTimer = window.setInterval(() => {
      if (!this.disposed && this.ws === socket && socket.readyState === WebSocket.OPEN) {
        socket.send(encodeMqttPingReq());
      }
    }, 15000);
  }

  private scheduleReconnect(): void {
    if (this.disposed) return;
    this.clearTimers();
    this.options.onStatus?.('reconnecting', this.options.broker);
    const delayMs = this.options.reconnectDelayMs ?? 1800;
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.disposed) {
        this.openSocket('reconnecting');
      }
    }, delayMs);
  }
}
