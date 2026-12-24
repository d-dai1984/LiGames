import {
  MqttWsConnection,
  type MqttConnectionStatus,
} from './mqttWsClient';

export const DEFAULT_MQTT_BROKERS = [
  'wss://broker-cn.emqx.io:8084/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
] as const;

export interface RemoteMicPacket {
  t: 'mic';
  phoneId: string;
  seq: number;
  sentAt: number;
  db: number;
  dbfs: number;
  rms: number;
  norm: number;
  pitchHz: number | null;
  low: number;
  mid: number;
  high: number;
  trig: boolean;
  /** 32 quantized waveform samples in [-100, 100] */
  wave: number[];
}

export interface RemotePingPacket {
  t: 'ping';
  phoneId: string;
  sentAt: number;
  ua?: string;
}

export interface RemotePongPacket {
  t: 'pong';
  phoneId: string;
  echoSentAt: number;
}

export type PhoneToCarPacket = RemoteMicPacket | RemotePingPacket;

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_STORAGE_KEY = 'li-cockpit-room-id';

export function generateRoomId(length = 6): string {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return result;
}

export function getOrCreateRoomId(): string {
  if (typeof window === 'undefined') {
    return generateRoomId();
  }
  try {
    const existing = window.sessionStorage.getItem(ROOM_STORAGE_KEY);
    if (existing && /^[A-Z2-9]{6}$/.test(existing)) {
      return existing;
    }
    const created = generateRoomId();
    window.sessionStorage.setItem(ROOM_STORAGE_KEY, created);
    return created;
  } catch {
    return generateRoomId();
  }
}

export function rotateRoomId(): string {
  const created = generateRoomId();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(ROOM_STORAGE_KEY, created);
    } catch {
      // Ignore storage restrictions
    }
  }
  return created;
}

export function buildPhoneJoinUrl(roomId: string): string {
  if (typeof window === 'undefined') {
    return `?role=phone&room=${encodeURIComponent(roomId)}&v=2`;
  }
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('role', 'phone');
  url.searchParams.set('room', roomId);
  url.searchParams.set('v', '2');
  return url.toString();
}

export function formatBrokerShortName(url: string | null): string {
  if (!url) return '连接中';
  if (url.includes('broker-cn.emqx.io')) return 'EMQX 国内节点';
  if (url.includes('broker.emqx.io')) return 'EMQX 全球备线';
  return url;
}

function getMicTopic(roomId: string): string {
  return `ligames/v1/${roomId}/mic`;
}

function getCarTopic(roomId: string): string {
  return `ligames/v1/${roomId}/car`;
}

export interface CarReceiverSnapshot {
  roomId: string;
  brokerStatus: MqttConnectionStatus;
  activeBroker: string | null;
  connectedPhones: number;
  packetCount: number;
  lastPhoneId: string | null;
  lastPacketAtMs: number | null;
  isReceivingLive: boolean;
}

interface PhoneSeenRecord {
  lastSeenMs: number;
  lastPongSentMs: number;
}

export class CarMicReceiver {
  private readonly roomId: string;
  private readonly conn: MqttWsConnection;
  private readonly onMicPacket: (pkt: RemoteMicPacket) => void;
  private readonly onStatusChange?: (snap: CarReceiverSnapshot) => void;
  private readonly seenPhones = new Map<string, PhoneSeenRecord>();
  private brokerStatus: MqttConnectionStatus = 'idle';
  private activeBroker: string | null = null;
  private packetCount = 0;
  private lastPhoneId: string | null = null;
  private lastPacketAtMs: number | null = null;
  private pruneTimer: number | null = null;

  constructor(
    roomId: string,
    onMicPacket: (pkt: RemoteMicPacket) => void,
    onStatusChange?: (snap: CarReceiverSnapshot) => void,
  ) {
    this.roomId = roomId;
    this.onMicPacket = onMicPacket;
    this.onStatusChange = onStatusChange;
    this.conn = new MqttWsConnection({
      brokers: DEFAULT_MQTT_BROKERS,
      clientIdPrefix: `li-car-${roomId}`,
      onStatus: (status, broker) => {
        this.brokerStatus = status;
        this.activeBroker = broker;
        this.emit();
      },
      onMessage: (_topic, payload) => {
        this.handleIncoming(payload);
      },
    });
  }

  start(): void {
    this.conn.subscribe(getMicTopic(this.roomId));
    this.conn.connect();
    this.pruneTimer = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [phoneId, rec] of this.seenPhones.entries()) {
        if (now - rec.lastSeenMs > 4500) {
          this.seenPhones.delete(phoneId);
          changed = true;
        }
      }
      if (changed) {
        this.emit();
      }
    }, 1500);
  }

  getSnapshot(): CarReceiverSnapshot {
    const now = Date.now();
    const isReceivingLive =
      this.lastPacketAtMs !== null && now - this.lastPacketAtMs < 800;
    return {
      roomId: this.roomId,
      brokerStatus: this.brokerStatus,
      activeBroker: this.activeBroker,
      connectedPhones: this.seenPhones.size,
      packetCount: this.packetCount,
      lastPhoneId: this.lastPhoneId,
      lastPacketAtMs: this.lastPacketAtMs,
      isReceivingLive,
    };
  }

  close(): void {
    if (this.pruneTimer !== null) {
      window.clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    this.conn.close();
  }

  private handleIncoming(payload: string): void {
    let parsed: PhoneToCarPacket;
    try {
      parsed = JSON.parse(payload) as PhoneToCarPacket;
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object' || !parsed.phoneId) {
      return;
    }

    const now = Date.now();
    const prev = this.seenPhones.get(parsed.phoneId);
    const shouldReplyPong =
      parsed.t === 'ping' || !prev || now - prev.lastPongSentMs >= 1000;

    this.seenPhones.set(parsed.phoneId, {
      lastSeenMs: now,
      lastPongSentMs: shouldReplyPong ? now : (prev?.lastPongSentMs ?? now),
    });

    if (shouldReplyPong) {
      const pong: RemotePongPacket = {
        t: 'pong',
        phoneId: parsed.phoneId,
        echoSentAt: parsed.sentAt,
      };
      this.conn.publish(getCarTopic(this.roomId), JSON.stringify(pong));
    }

    if (parsed.t === 'mic') {
      this.packetCount += 1;
      this.lastPhoneId = parsed.phoneId;
      this.lastPacketAtMs = now;
      this.onMicPacket(parsed);
      if (this.packetCount === 1 || this.packetCount % 12 === 0 || !prev) {
        this.emit();
      }
    } else if (parsed.t === 'ping' && !prev) {
      this.emit();
    }
  }

  private emit(): void {
    this.onStatusChange?.(this.getSnapshot());
  }
}

export interface PhoneSenderSnapshot {
  roomId: string;
  phoneId: string;
  brokerStatus: MqttConnectionStatus;
  activeBroker: string | null;
  carPaired: boolean;
  rttMs: number | null;
  sentCount: number;
}

export class PhoneMicSender {
  private readonly roomId: string;
  private readonly phoneId: string;
  private readonly conn: MqttWsConnection;
  private readonly onStatusChange?: (snap: PhoneSenderSnapshot) => void;
  private brokerStatus: MqttConnectionStatus = 'idle';
  private activeBroker: string | null = null;
  private lastCarPongAtMs: number | null = null;
  private rttMs: number | null = null;
  private sentCount = 0;
  private seq = 0;
  private pingTimer: number | null = null;

  constructor(
    roomId: string,
    onStatusChange?: (snap: PhoneSenderSnapshot) => void,
  ) {
    this.roomId = roomId;
    this.phoneId = `P-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    this.onStatusChange = onStatusChange;

    this.conn = new MqttWsConnection({
      brokers: DEFAULT_MQTT_BROKERS,
      clientIdPrefix: `li-phone-${roomId}-${this.phoneId}`,
      onStatus: (status, broker) => {
        this.brokerStatus = status;
        this.activeBroker = broker;
        if (status === 'connected') {
          this.sendPing();
        }
        this.emit();
      },
      onMessage: (_topic, payload) => {
        this.handleCarMessage(payload);
      },
    });
  }

  start(): void {
    this.conn.subscribe(getCarTopic(this.roomId));
    this.conn.connect();
    this.pingTimer = window.setInterval(() => {
      if (this.conn.isConnected()) {
        this.sendPing();
      }
      this.emit();
    }, 1500);
  }

  sendMicFrame(data: Omit<RemoteMicPacket, 't' | 'phoneId' | 'seq' | 'sentAt'>): boolean {
    const pkt: RemoteMicPacket = {
      t: 'mic',
      phoneId: this.phoneId,
      seq: this.seq++,
      sentAt: Date.now(),
      ...data,
    };
    const ok = this.conn.publish(getMicTopic(this.roomId), JSON.stringify(pkt));
    if (ok) {
      this.sentCount += 1;
    }
    return ok;
  }

  getSnapshot(): PhoneSenderSnapshot {
    const now = Date.now();
    const carPaired =
      this.lastCarPongAtMs !== null && now - this.lastCarPongAtMs < 4500;
    return {
      roomId: this.roomId,
      phoneId: this.phoneId,
      brokerStatus: this.brokerStatus,
      activeBroker: this.activeBroker,
      carPaired,
      rttMs: carPaired ? this.rttMs : null,
      sentCount: this.sentCount,
    };
  }

  close(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.conn.close();
  }

  private sendPing(): void {
    const ping: RemotePingPacket = {
      t: 'ping',
      phoneId: this.phoneId,
      sentAt: Date.now(),
      ua: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 64) : undefined,
    };
    this.conn.publish(getMicTopic(this.roomId), JSON.stringify(ping));
  }

  private handleCarMessage(payload: string): void {
    try {
      const parsed = JSON.parse(payload) as RemotePongPacket;
      if (parsed.t === 'pong' && parsed.phoneId === this.phoneId) {
        this.lastCarPongAtMs = Date.now();
        if (typeof parsed.echoSentAt === 'number') {
          this.rttMs = Math.max(0, Date.now() - parsed.echoSentAt);
        }
        this.emit();
      }
    } catch {
      // Ignore malformed packets
    }
  }

  private emit(): void {
    this.onStatusChange?.(this.getSnapshot());
  }
}
