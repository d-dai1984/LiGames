import { describe, expect, it, vi } from 'vitest';
import {
  buildPhoneJoinUrl,
  CarMicReceiver,
  DEFAULT_MQTT_LINES,
  onRemotePlayerCommand,
  PhoneMicSender,
  type CarRoomStatePacket,
  type RemotePlayerPacket,
} from '../systems/audio/RemoteMicBridge';

describe('Voice Jump bidirectional RemoteMicBridge protocol', () => {
  it('appends game param only when requested while keeping bare permanent URL without v= param', () => {
    const defaultUrl = buildPhoneJoinUrl('ROOM88');
    expect(defaultUrl).toContain('role=phone');
    expect(defaultUrl).toContain('room=ROOM88');
    expect(defaultUrl).not.toContain('v=');
    expect(defaultUrl).not.toContain('game=');

    const voiceJumpUrl = buildPhoneJoinUrl('ROOM88', 'voice-jump');
    expect(voiceJumpUrl).toContain('role=phone');
    expect(voiceJumpUrl).toContain('room=ROOM88');
    expect(voiceJumpUrl).not.toContain('v=');
    expect(voiceJumpUrl).toContain('game=voice-jump');
  });

  it('deduplicates RemotePlayerPacket across 3 parallel lines and sanitizes nickname', () => {
    const receivedGlobal: RemotePlayerPacket[] = [];
    const unsubscribe = onRemotePlayerCommand((pkt) => {
      receivedGlobal.push(pkt);
    });
    const localCb = vi.fn();

    const receiver = new CarMicReceiver(
      'ROOM99',
      () => {},
      undefined,
      undefined,
      localCb,
    );

    const handleIncoming = (
      receiver as unknown as {
        handleIncoming: (
          payload: string,
          broker: (typeof DEFAULT_MQTT_LINES)[number],
        ) => void;
      }
    ).handleIncoming.bind(receiver);

    const pkt: RemotePlayerPacket = {
      t: 'player',
      phoneId: 'P-A1B2',
      sentAt: 1735000001001,
      nickname: '   超级无敌长名字测试超过十六个字符会被截断   ',
      animal: 'rabbit',
      action: 'join',
    };
    const serialized = JSON.stringify(pkt);

    // Same packet arrives across all 3 lines -> only delivered once
    handleIncoming(serialized, DEFAULT_MQTT_LINES[0]);
    handleIncoming(serialized, DEFAULT_MQTT_LINES[1]);
    handleIncoming(serialized, DEFAULT_MQTT_LINES[2]);

    // Second distinct packet with restart action
    handleIncoming(
      JSON.stringify({
        t: 'player',
        phoneId: 'P-A1B2',
        sentAt: 1735000001002,
        action: 'restart',
      }),
      DEFAULT_MQTT_LINES[1],
    );

    unsubscribe();

    expect(receivedGlobal).toHaveLength(2);
    expect(localCb).toHaveBeenCalledTimes(2);
    expect(receivedGlobal[0].animal).toBe('rabbit');
    expect(receivedGlobal[0].action).toBe('join');
    expect(receivedGlobal[0].nickname?.length).toBeLessThanOrEqual(16);
    expect(receivedGlobal[0].nickname).toBe('超级无敌长名字测试超过十六个字符');
    expect(receivedGlobal[1].action).toBe('restart');

    receiver.close();
  });

  it('receives CarRoomStatePacket in PhoneMicSender and exposes it on snapshot.roomState', () => {
    const snapshots: ReturnType<PhoneMicSender['getSnapshot']>[] = [];
    const sender = new PhoneMicSender('ROOM77', (snap) => {
      snapshots.push(snap);
    });

    const handleCarMessage = (
      sender as unknown as {
        handleCarMessage: (
          payload: string,
          broker: (typeof DEFAULT_MQTT_LINES)[number],
        ) => void;
      }
    ).handleCarMessage.bind(sender);

    const roomState: CarRoomStatePacket = {
      t: 'state',
      activeGame: 'voice-jump',
      phase: 'playing',
      connectedPhones: 2,
      multiPhoneAntiCrosstalk: true,
      restartCooldownSec: 0,
      leaderDistanceM: 28.4,
      players: [
        {
          phoneId: sender.getSnapshot().phoneId,
          slot: 1,
          nickname: '1号麦·咆哮鼠',
          animal: 'marmot',
          accentColor: '#FF6B35',
          distanceM: 28.4,
          blocksCleared: 6,
          streak: 6,
          maxStreak: 6,
          comboTier: 2,
          hasShield: true,
          alive: true,
          rank: 1,
          isCharging: false,
          chargeSec: 0,
          stormWarningSec: null,
          nextGapHintSec: 0.9,
          deathEpitaph: null,
        },
      ],
    };

    handleCarMessage(JSON.stringify(roomState), DEFAULT_MQTT_LINES[0]);

    const snap = sender.getSnapshot();
    expect(snap.carPaired).toBe(true);
    expect(snap.roomState).not.toBeNull();
    expect(snap.roomState?.activeGame).toBe('voice-jump');
    expect(snap.roomState?.multiPhoneAntiCrosstalk).toBe(true);
    expect(snap.roomState?.players[0]?.comboTier).toBe(2);
    expect(snapshots.length).toBeGreaterThanOrEqual(1);

    sender.close();
  });
});
