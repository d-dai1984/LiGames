import {
  MqttWsConnection,
  type MqttBrokerConfig,
  type MqttConnectionStatus,
} from './mqttWsClient';

/**
 * 3-line parallel WSS MQTT mesh:
 * - Line 1 (port 443): penetrates car/cellular firewalls that block non-standard ports
 * - Line 2 (EMQX CN 8084): lowest domestic latency in China
 * - Line 3 (EMQX Global 8084): backup global cluster
 *
 * Both car and phone connect to ALL 3 simultaneously and deduplicate incoming packets,
 * completely eliminating cross-cluster split-brain.
 */
export const DEFAULT_MQTT_LINES: readonly MqttBrokerConfig[] = [
  {
    id: 'p443',
    label: '443穿透线',
    url: 'wss://public.cloud.shiftr.io',
    username: 'public',
    password: 'public',
  },
  {
    id: 'emqx-cn',
    label: '国内EMQX(8084)',
    url: 'wss://broker-cn.emqx.io:8084/mqtt',
  },
  {
    id: 'emqx-global',
    label: '全球EMQX(8084)',
    url: 'wss://broker.emqx.io:8084/mqtt',
  },
] as const;

export interface LineStateSnapshot {
  id: string;
  label: string;
  status: MqttConnectionStatus;
}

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

export type RemoteAnimalId =
  | 'marmot'
  | 'giraffe'
  | 'rabbit'
  | 'elephant'
  | 'monkey';

export type ActiveRemoteGameId = 'decibel-zoo' | 'voice-jump';

export type RemotePlayerAction = 'join' | 'restart';

export interface RemoteCmdPacket {
  t: 'cmd';
  phoneId: string;
  sentAt: number;
  animal: RemoteAnimalId;
}

export interface RemotePlayerPacket {
  t: 'player';
  phoneId: string;
  sentAt: number;
  nickname?: string;
  animal?: RemoteAnimalId;
  action?: RemotePlayerAction;
}

export interface CarPlayerStanding {
  phoneId: string;
  slot: number;
  nickname: string;
  animal: RemoteAnimalId;
  accentColor: string;
  distanceM: number;
  blocksCleared: number;
  streak: number;
  maxStreak: number;
  comboTier: 0 | 1 | 2 | 3;
  hasShield: boolean;
  alive: boolean;
  rank: number;
  isCharging: boolean;
  chargeSec: number;
  stormWarningSec: number | null;
  nextGapHintSec: number | null;
  deathEpitaph: string | null;
}

export interface CarRoomStatePacket {
  t: 'state';
  activeGame: ActiveRemoteGameId;
  phase: 'playing' | 'gameover';
  connectedPhones: number;
  multiPhoneAntiCrosstalk: boolean;
  restartCooldownSec: number;
  leaderDistanceM: number;
  players: CarPlayerStanding[];
}

export interface RemotePongPacket {
  t: 'pong';
  phoneId: string;
  echoSentAt: number;
}

export type PhoneToCarPacket =
  | RemoteMicPacket
  | RemotePingPacket
  | RemoteCmdPacket
  | RemotePlayerPacket;

export type CarToPhonePacket = RemotePongPacket | CarRoomStatePacket;

const VALID_REMOTE_ANIMALS: ReadonlySet<string> = new Set<RemoteAnimalId>([
  'marmot',
  'giraffe',
  'rabbit',
  'elephant',
  'monkey',
]);

const VALID_REMOTE_GAMES: ReadonlySet<string> = new Set<ActiveRemoteGameId>([
  'decibel-zoo',
  'voice-jump',
]);

function isRemoteAnimalId(value: unknown): value is RemoteAnimalId {
  return typeof value === 'string' && VALID_REMOTE_ANIMALS.has(value);
}

function isRemotePlayerAction(value: unknown): value is RemotePlayerAction {
  return value === 'join' || value === 'restart';
}

function sanitizeNickname(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return Array.from(trimmed).slice(0, 16).join('');
}

const remoteAnimalCommandListeners = new Set<(animal: RemoteAnimalId) => void>();
const remotePlayerCommandListeners = new Set<(pkt: RemotePlayerPacket) => void>();

export function onRemoteAnimalCommand(
  listener: (animal: RemoteAnimalId) => void,
): () => void {
  remoteAnimalCommandListeners.add(listener);
  return () => {
    remoteAnimalCommandListeners.delete(listener);
  };
}

export function onRemotePlayerCommand(
  listener: (pkt: RemotePlayerPacket) => void,
): () => void {
  remotePlayerCommandListeners.add(listener);
  return () => {
    remotePlayerCommandListeners.delete(listener);
  };
}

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

export function buildPhoneJoinUrl(
  roomId: string,
  game?: ActiveRemoteGameId,
): string {
  if (typeof window === 'undefined') {
    const gameSuffix = game ? `&game=${encodeURIComponent(game)}` : '';
    return `?role=phone&room=${encodeURIComponent(roomId)}${gameSuffix}`;
  }
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('role', 'phone');
  url.searchParams.set('room', roomId);
  if (game) {
    url.searchParams.set('game', game);
  }
  return url.toString();
}

export function formatBrokerShortName(url: string | null): string {
  if (!url) return '连接中';
  if (url.includes('shiftr.io')) return '443穿透线';
  if (url.includes('broker-cn.emqx.io')) return '国内EMQX';
  if (url.includes('broker.emqx.io')) return '全球EMQX';
  return url;
}

function getMicTopic(roomId: string): string {
  return `ligames/v1/${roomId}/mic`;
}

function getCarTopic(roomId: string): string {
  return `ligames/v1/${roomId}/car`;
}

class MultiLineMqttHub {
  private readonly connections: MqttWsConnection[];
  private readonly lineStates: Map<string, LineStateSnapshot>;
  private readonly onStateChange: () => void;

  constructor(
    brokers: readonly MqttBrokerConfig[],
    clientIdPrefix: string,
    onMessage: (topic: string, payload: string, broker: MqttBrokerConfig) => void,
    onStateChange: () => void,
  ) {
    this.onStateChange = onStateChange;
    this.lineStates = new Map(
      brokers.map((b) => [b.id, { id: b.id, label: b.label, status: 'idle' }]),
    );
    this.connections = brokers.map(
      (broker) =>
        new MqttWsConnection({
          broker,
          clientIdPrefix: `${clientIdPrefix}-${broker.id}`,
          onStatus: (status, b) => {
            this.lineStates.set(b.id, { id: b.id, label: b.label, status });
            this.onStateChange();
          },
          onMessage,
        }),
    );
  }

  subscribeAll(topic: string): void {
    for (const conn of this.connections) {
      conn.subscribe(topic);
    }
  }

  connectAll(): void {
    for (const conn of this.connections) {
      conn.connect();
    }
  }

  broadcast(topic: string, payload: string): boolean {
    let sentAny = false;
    for (const conn of this.connections) {
      if (conn.publish(topic, payload)) {
        sentAny = true;
      }
    }
    return sentAny;
  }

  getLines(): LineStateSnapshot[] {
    return Array.from(this.lineStates.values());
  }

  getAggregateStatus(): MqttConnectionStatus {
    const lines = this.getLines();
    if (lines.some((l) => l.status === 'connected')) return 'connected';
    if (lines.some((l) => l.status === 'connecting')) return 'connecting';
    if (lines.some((l) => l.status === 'reconnecting')) return 'reconnecting';
    return 'idle';
  }

  getFirstConnectedLabel(): string | null {
    const connected = this.getLines().filter((l) => l.status === 'connected');
    if (connected.length === 0) return null;
    return connected.map((l) => l.label).join(' + ');
  }

  closeAll(): void {
    for (const conn of this.connections) {
      conn.close();
    }
  }
}

export interface CarReceiverSnapshot {
  roomId: string;
  brokerStatus: MqttConnectionStatus;
  activeBroker: string | null;
  lines: LineStateSnapshot[];
  connectedPhones: number;
  packetCount: number;
  lastPhoneId: string | null;
  lastLineLabel: string | null;
  lastPacketAtMs: number | null;
  isReceivingLive: boolean;
}

interface PhoneSeenRecord {
  lastSeenMs: number;
  lastPongSentMs: number;
  lastSeq: number;
}

export class CarMicReceiver {
  private readonly roomId: string;
  private readonly hub: MultiLineMqttHub;
  private readonly onMicPacket: (pkt: RemoteMicPacket) => void;
  private readonly onStatusChange?: (snap: CarReceiverSnapshot) => void;
  private readonly onAnimalCommand?: (animal: RemoteAnimalId) => void;
  private readonly onPlayerCommand?: (pkt: RemotePlayerPacket) => void;
  private readonly seenPhones = new Map<string, PhoneSeenRecord>();
  private readonly seenCmdKeys = new Set<string>();
  private packetCount = 0;
  private lastPhoneId: string | null = null;
  private lastLineLabel: string | null = null;
  private lastPacketAtMs: number | null = null;
  private pruneTimer: number | null = null;

  constructor(
    roomId: string,
    onMicPacket: (pkt: RemoteMicPacket) => void,
    onStatusChange?: (snap: CarReceiverSnapshot) => void,
    onAnimalCommand?: (animal: RemoteAnimalId) => void,
    onPlayerCommand?: (pkt: RemotePlayerPacket) => void,
  ) {
    this.roomId = roomId;
    this.onMicPacket = onMicPacket;
    this.onStatusChange = onStatusChange;
    this.onAnimalCommand = onAnimalCommand;
    this.onPlayerCommand = onPlayerCommand;
    this.hub = new MultiLineMqttHub(
      DEFAULT_MQTT_LINES,
      `li-car-${roomId}`,
      (_topic, payload, broker) => {
        this.handleIncoming(payload, broker);
      },
      () => this.emit(),
    );
  }

  start(): void {
    this.hub.subscribeAll(getMicTopic(this.roomId));
    this.hub.connectAll();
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
      this.lastPacketAtMs !== null && now - this.lastPacketAtMs < 850;
    return {
      roomId: this.roomId,
      brokerStatus: this.hub.getAggregateStatus(),
      activeBroker: this.hub.getFirstConnectedLabel(),
      lines: this.hub.getLines(),
      connectedPhones: this.seenPhones.size,
      packetCount: this.packetCount,
      lastPhoneId: this.lastPhoneId,
      lastLineLabel: this.lastLineLabel,
      lastPacketAtMs: this.lastPacketAtMs,
      isReceivingLive,
    };
  }

  getConnectedPhoneIds(): string[] {
    return Array.from(this.seenPhones.keys());
  }

  broadcastRoomState(state: Omit<CarRoomStatePacket, 't'>): boolean {
    const packet: CarRoomStatePacket = {
      t: 'state',
      ...state,
    };
    return this.hub.broadcast(getCarTopic(this.roomId), JSON.stringify(packet));
  }

  close(): void {
    if (this.pruneTimer !== null) {
      window.clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    this.hub.closeAll();
  }

  private handleIncoming(payload: string, broker: MqttBrokerConfig): void {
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

    // Deduplicate mic packets arriving over multiple parallel lines
    if (parsed.t === 'mic') {
      if (
        prev &&
        typeof parsed.seq === 'number' &&
        parsed.seq <= prev.lastSeq &&
        prev.lastSeq - parsed.seq < 200
      ) {
        return;
      }
    }

    // Deduplicate remote animal switch commands by (phoneId, sentAt) across parallel lines
    if (parsed.t === 'cmd') {
      if (!isRemoteAnimalId(parsed.animal) || typeof parsed.sentAt !== 'number') {
        return;
      }
      const cmdKey = `${parsed.phoneId}:${parsed.sentAt}`;
      if (this.seenCmdKeys.has(cmdKey)) {
        return;
      }
      this.seenCmdKeys.add(cmdKey);
      if (this.seenCmdKeys.size > 256) {
        const oldest = this.seenCmdKeys.values().next().value;
        if (oldest !== undefined) {
          this.seenCmdKeys.delete(oldest);
        }
      }
    }

    // Deduplicate remote player updates by (phoneId, sentAt) across parallel lines
    let sanitizedPlayerPkt: RemotePlayerPacket | null = null;
    if (parsed.t === 'player') {
      if (typeof parsed.sentAt !== 'number') {
        return;
      }
      const playerKey = `${parsed.phoneId}:player:${parsed.sentAt}`;
      if (this.seenCmdKeys.has(playerKey)) {
        return;
      }
      this.seenCmdKeys.add(playerKey);
      if (this.seenCmdKeys.size > 256) {
        const oldest = this.seenCmdKeys.values().next().value;
        if (oldest !== undefined) {
          this.seenCmdKeys.delete(oldest);
        }
      }
      sanitizedPlayerPkt = {
        t: 'player',
        phoneId: parsed.phoneId,
        sentAt: parsed.sentAt,
        nickname: sanitizeNickname(parsed.nickname),
        animal: isRemoteAnimalId(parsed.animal) ? parsed.animal : undefined,
        action: isRemotePlayerAction(parsed.action) ? parsed.action : undefined,
      };
    }

    const shouldReplyPong =
      parsed.t === 'ping' || !prev || now - prev.lastPongSentMs >= 900;

    this.seenPhones.set(parsed.phoneId, {
      lastSeenMs: now,
      lastPongSentMs: shouldReplyPong ? now : (prev?.lastPongSentMs ?? now),
      lastSeq:
        parsed.t === 'mic' && typeof parsed.seq === 'number'
          ? parsed.seq
          : (prev?.lastSeq ?? -1),
    });

    if (shouldReplyPong) {
      const pong: RemotePongPacket = {
        t: 'pong',
        phoneId: parsed.phoneId,
        echoSentAt: parsed.sentAt,
      };
      this.hub.broadcast(getCarTopic(this.roomId), JSON.stringify(pong));
    }

    if (parsed.t === 'mic') {
      this.packetCount += 1;
      this.lastPhoneId = parsed.phoneId;
      this.lastLineLabel = broker.label;
      this.lastPacketAtMs = now;
      this.onMicPacket(parsed);
      if (this.packetCount === 1 || this.packetCount % 12 === 0 || !prev) {
        this.emit();
      }
    } else if (parsed.t === 'cmd') {
      this.lastPhoneId = parsed.phoneId;
      this.lastLineLabel = broker.label;
      this.onAnimalCommand?.(parsed.animal);
      for (const listener of remoteAnimalCommandListeners) {
        try {
          listener(parsed.animal);
        } catch {
          // Isolate listener errors
        }
      }
      if (!prev) {
        this.emit();
      }
    } else if (parsed.t === 'player' && sanitizedPlayerPkt) {
      this.lastPhoneId = parsed.phoneId;
      this.lastLineLabel = broker.label;
      this.onPlayerCommand?.(sanitizedPlayerPkt);
      for (const listener of remotePlayerCommandListeners) {
        try {
          listener(sanitizedPlayerPkt);
        } catch {
          // Isolate listener errors
        }
      }
      if (!prev) {
        this.emit();
      }
    } else if (parsed.t === 'ping' && !prev) {
      this.lastLineLabel = broker.label;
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
  lines: LineStateSnapshot[];
  carPaired: boolean;
  rttMs: number | null;
  lastLineLabel: string | null;
  sentCount: number;
  roomState: CarRoomStatePacket | null;
}

export class PhoneMicSender {
  private readonly roomId: string;
  private readonly phoneId: string;
  private readonly hub: MultiLineMqttHub;
  private readonly onStatusChange?: (snap: PhoneSenderSnapshot) => void;
  private lastCarPongAtMs: number | null = null;
  private lastEchoSentAt = -1;
  private lastLineLabel: string | null = null;
  private rttMs: number | null = null;
  private sentCount = 0;
  private seq = 0;
  private lastCmdSentAt = 0;
  private latestRoomState: CarRoomStatePacket | null = null;
  private pingTimer: number | null = null;

  constructor(
    roomId: string,
    onStatusChange?: (snap: PhoneSenderSnapshot) => void,
  ) {
    this.roomId = roomId;
    this.phoneId = `P-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    this.onStatusChange = onStatusChange;

    this.hub = new MultiLineMqttHub(
      DEFAULT_MQTT_LINES,
      `li-phone-${roomId}-${this.phoneId}`,
      (_topic, payload, broker) => {
        this.handleCarMessage(payload, broker);
      },
      () => {
        if (this.hub.getAggregateStatus() === 'connected') {
          this.sendPing();
        }
        this.emit();
      },
    );
  }

  start(): void {
    this.hub.subscribeAll(getCarTopic(this.roomId));
    this.hub.connectAll();
    this.pingTimer = window.setInterval(() => {
      if (this.hub.getAggregateStatus() === 'connected') {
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
    const ok = this.hub.broadcast(getMicTopic(this.roomId), JSON.stringify(pkt));
    if (ok) {
      this.sentCount += 1;
    }
    return ok;
  }

  sendAnimalCommand(animal: RemoteAnimalId): boolean {
    const sentAt = Math.max(Date.now(), this.lastCmdSentAt + 1);
    this.lastCmdSentAt = sentAt;
    const pkt: RemoteCmdPacket = {
      t: 'cmd',
      phoneId: this.phoneId,
      sentAt,
      animal,
    };
    return this.hub.broadcast(getMicTopic(this.roomId), JSON.stringify(pkt));
  }

  sendPlayerUpdate(update: {
    nickname?: string;
    animal?: RemoteAnimalId;
    action?: RemotePlayerAction;
  }): boolean {
    const sentAt = Math.max(Date.now(), this.lastCmdSentAt + 1);
    this.lastCmdSentAt = sentAt;
    const pkt: RemotePlayerPacket = {
      t: 'player',
      phoneId: this.phoneId,
      sentAt,
      nickname: sanitizeNickname(update.nickname),
      animal: update.animal,
      action: update.action,
    };
    return this.hub.broadcast(getMicTopic(this.roomId), JSON.stringify(pkt));
  }

  getSnapshot(): PhoneSenderSnapshot {
    const now = Date.now();
    const carPaired =
      this.lastCarPongAtMs !== null && now - this.lastCarPongAtMs < 4500;
    return {
      roomId: this.roomId,
      phoneId: this.phoneId,
      brokerStatus: this.hub.getAggregateStatus(),
      activeBroker: this.hub.getFirstConnectedLabel(),
      lines: this.hub.getLines(),
      carPaired,
      rttMs: carPaired ? this.rttMs : null,
      lastLineLabel: this.lastLineLabel,
      sentCount: this.sentCount,
      roomState: this.latestRoomState,
    };
  }

  broadcastRoomState(state: Omit<CarRoomStatePacket, 't'>): boolean {
    const packet: CarRoomStatePacket = {
      t: 'state',
      ...state,
    };
    return this.hub.broadcast(getCarTopic(this.roomId), JSON.stringify(packet));
  }

  close(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.hub.closeAll();
  }

  private sendPing(): void {
    const ping: RemotePingPacket = {
      t: 'ping',
      phoneId: this.phoneId,
      sentAt: Date.now(),
      ua: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 64) : undefined,
    };
    this.hub.broadcast(getMicTopic(this.roomId), JSON.stringify(ping));
  }

  private handleCarMessage(payload: string, broker: MqttBrokerConfig): void {
    try {
      const parsed = JSON.parse(payload) as CarToPhonePacket;
      if (parsed.t === 'pong' && parsed.phoneId === this.phoneId) {
        this.lastCarPongAtMs = Date.now();
        // Record fastest arriving line for each echoSentAt ping
        if (
          typeof parsed.echoSentAt === 'number' &&
          parsed.echoSentAt !== this.lastEchoSentAt
        ) {
          this.lastEchoSentAt = parsed.echoSentAt;
          this.rttMs = Math.max(0, Date.now() - parsed.echoSentAt);
          this.lastLineLabel = broker.label;
        }
        this.emit();
      } else if (
        parsed.t === 'state' &&
        VALID_REMOTE_GAMES.has(parsed.activeGame) &&
        Array.isArray(parsed.players)
      ) {
        this.lastCarPongAtMs = Date.now();
        this.lastLineLabel = broker.label;
        this.latestRoomState = parsed;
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
