import type { CSSProperties } from 'react';
import { FullscreenToggleIcon } from '../../components/FullscreenToggleIcon';

export interface ZooCoverScreenProps {
  exiting?: boolean;
  isFullscreen: boolean;
  fullscreenScaleStyle?: CSSProperties;
  discoveredEggsCount: number;
  totalEggsCount: number;
  phoneConnected: boolean;
  onStartGame: () => void;
  onBackToHub: () => void;
  onToggleFullscreen: () => void;
}

function ZooCoverBackdropSvg() {
  return (
    <svg
      className="zoo-cover-backdrop-svg"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="zooCoverBgSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#26BED9" />
          <stop offset="56%" stopColor="#5BE0F2" />
          <stop offset="100%" stopColor="#8DEEF8" />
        </linearGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#zooCoverBgSky)" />

      {/* Puffy Drifting Sky Clouds */}
      <g fill="#FFFFFF" opacity="0.88">
        <circle cx="130" cy="140" r="46" />
        <circle cx="186" cy="126" r="58" />
        <circle cx="246" cy="144" r="42" />
        <rect x="86" y="142" width="198" height="44" rx="22" />

        <circle cx="1180" cy="116" r="40" />
        <circle cx="1234" cy="100" r="56" />
        <circle cx="1296" cy="116" r="44" />
        <rect x="1142" y="116" width="196" height="42" rx="21" />

        <circle cx="710" cy="86" r="28" opacity="0.7" />
        <circle cx="748" cy="78" r="36" opacity="0.7" />
        <circle cx="788" cy="88" r="26" opacity="0.7" />
      </g>

      {/* Layered Rolling Savanna Hills */}
      <path
        d="M-60 560 Q320 430 720 536 T1500 490 L1500 940 L-60 940 Z"
        fill="#A8DC3B"
      />
      <path
        d="M-60 638 Q390 526 820 622 T1500 584 L1500 940 L-60 940 Z"
        fill="#88C417"
      />
      <path
        d="M-60 740 Q460 670 960 732 T1500 710 L1500 940 L-60 940 Z"
        fill="#73B512"
      />

      {/* Playful Grass Specks */}
      <circle cx="220" cy="676" r="7" fill="#DDF57A" opacity="0.9" />
      <circle cx="310" cy="742" r="5" fill="#F7C331" opacity="0.9" />
      <circle cx="1140" cy="656" r="7" fill="#DDF57A" opacity="0.9" />
      <circle cx="1240" cy="726" r="6" fill="#F7C331" opacity="0.9" />
      <circle cx="740" cy="810" r="6" fill="#B8EC4A" opacity="0.85" />

      {/* Dark-Green Corner Tropical Leaves */}
      <g fill="#3E6B08" opacity="0.86">
        <ellipse cx="26" cy="856" rx="92" ry="34" transform="rotate(-28 26 856)" />
        <ellipse cx="96" cy="898" rx="82" ry="28" transform="rotate(-14 96 898)" />
        <ellipse cx="1414" cy="856" rx="92" ry="34" transform="rotate(28 1414 856)" />
        <ellipse cx="1344" cy="898" rx="82" ry="28" transform="rotate(14 1344 898)" />
      </g>
    </svg>
  );
}

function ZooCoverArtworkSvg() {
  return (
    <svg
      className="zoo-cover-artwork-svg"
      viewBox="0 0 680 320"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="zooCardSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3CCBE0" />
          <stop offset="100%" stopColor="#5AD8EC" />
        </linearGradient>
      </defs>

      {/* Sky Cyan Backdrop */}
      <rect width="680" height="320" fill="url(#zooCardSky)" />

      {/* Expanding White & Gold Soundwave Rings Behind Center Hero */}
      <g fill="none" strokeLinecap="round">
        <circle
          cx="340"
          cy="176"
          r="146"
          stroke="#FFFFFF"
          strokeWidth="6"
          strokeDasharray="16 14"
          opacity="0.46"
        />
        <circle
          cx="340"
          cy="176"
          r="112"
          stroke="#FFE67A"
          strokeWidth="7"
          opacity="0.62"
        />
        <circle
          cx="340"
          cy="176"
          r="80"
          stroke="#FFFFFF"
          strokeWidth="6"
          opacity="0.76"
        />
      </g>

      {/* Puffy Flat White Clouds */}
      <g fill="#FFFFFF">
        <circle cx="54" cy="60" r="24" />
        <circle cx="82" cy="52" r="30" />
        <circle cx="114" cy="62" r="22" />
        <rect x="32" y="60" width="102" height="24" rx="12" />

        <circle cx="556" cy="54" r="22" />
        <circle cx="586" cy="44" r="30" />
        <circle cx="620" cy="54" r="24" />
        <rect x="534" y="54" width="108" height="24" rx="12" />

        <circle cx="326" cy="36" r="16" opacity="0.88" />
        <circle cx="348" cy="30" r="22" opacity="0.88" />
        <circle cx="372" cy="38" r="16" opacity="0.88" />
      </g>

      {/* Layered Rolling Lime-Green Savanna Hills */}
      <path
        d="M-20 226 Q150 156 340 210 T700 184 L700 330 L-20 330 Z"
        fill="#A8DC3B"
      />
      <path
        d="M-20 256 Q190 198 370 244 T700 226 L700 330 L-20 330 Z"
        fill="#88C417"
      />
      <path
        d="M-20 288 Q230 250 450 282 T700 268 L700 330 L-20 330 Z"
        fill="#73B512"
      />

      {/* 1. LEFT WING BACK: Long-Necked Giraffe (🦒 长颈鹿) */}
      <g transform="translate(52, 48)">
        {/* Long Stretchy Golden Neck */}
        <path
          d="M42 74 C44 134 30 182 26 248 L80 248 C82 184 86 130 82 74 Z"
          fill="#F7C331"
        />
        {/* Cocoa Spots */}
        <circle cx="58" cy="112" r="9" fill="#8C5327" />
        <circle cx="48" cy="152" r="10.5" fill="#8C5327" />
        <circle cx="66" cy="192" r="9.5" fill="#8C5327" />
        <circle cx="46" cy="224" r="11" fill="#8C5327" />
        {/* Ossicones */}
        <line
          x1="48"
          y1="26"
          x2="38"
          y2="4"
          stroke="#8C5327"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="37" cy="3" r="6.5" fill="#6E3E19" />
        <line
          x1="72"
          y1="24"
          x2="78"
          y2="2"
          stroke="#8C5327"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="79" cy="1" r="6.5" fill="#6E3E19" />
        {/* Ears */}
        <ellipse
          cx="30"
          cy="38"
          rx="14"
          ry="7.5"
          transform="rotate(-24 30 38)"
          fill="#F7C331"
        />
        <ellipse
          cx="92"
          cy="36"
          rx="14"
          ry="7.5"
          transform="rotate(20 92 36)"
          fill="#F7C331"
        />
        {/* Cute Chibi Head */}
        <rect x="34" y="22" width="58" height="58" rx="28" fill="#FFD147" />
        <ellipse cx="64" cy="60" rx="22" ry="14" fill="#FFF3C8" />
        {/* Sparkly Eyes */}
        <circle cx="51" cy="44" r="5" fill="#3A2313" />
        <circle cx="49.5" cy="42.5" r="1.8" fill="#FFFFFF" />
        <circle cx="75" cy="44" r="5" fill="#3A2313" />
        <circle cx="73.5" cy="42.5" r="1.8" fill="#FFFFFF" />
        {/* Rosy Cheeks & Happy Open Grin */}
        <circle cx="42" cy="54" r="5.5" fill="#FF8DA1" opacity="0.72" />
        <circle cx="84" cy="54" r="5.5" fill="#FF8DA1" opacity="0.72" />
        <ellipse cx="63" cy="62" rx="7" ry="6" fill="#3A2313" />
        <ellipse cx="63" cy="65" rx="4.5" ry="2.8" fill="#FF6B9D" />
      </g>

      {/* 2. LEFT WING FRONT: Floppy-Trunk Elephant (🐘 大象) */}
      <g transform="translate(126, 136)">
        {/* Oversized Floppy Ears */}
        <ellipse cx="26" cy="58" rx="34" ry="42" transform="rotate(-14 26 58)" fill="#B2B4C2" />
        <ellipse cx="28" cy="62" rx="20" ry="26" transform="rotate(-14 28 62)" fill="#F3A7B8" />
        <ellipse cx="116" cy="58" rx="34" ry="42" transform="rotate(14 116 58)" fill="#B2B4C2" />
        <ellipse cx="114" cy="62" rx="20" ry="26" transform="rotate(14 114 62)" fill="#F3A7B8" />
        {/* Chubby Body */}
        <ellipse cx="71" cy="128" rx="54" ry="48" fill="#9FA2B2" />
        {/* Head */}
        <circle cx="71" cy="64" r="46" fill="#B2B4C2" />
        {/* Sparkly Eyes */}
        <circle cx="53" cy="54" r="5.4" fill="#3A2313" />
        <circle cx="51.2" cy="52" r="2" fill="#FFFFFF" />
        <circle cx="89" cy="54" r="5.4" fill="#3A2313" />
        <circle cx="87.2" cy="52" r="2" fill="#FFFFFF" />
        {/* Rosy Cheeks */}
        <circle cx="40" cy="68" r="8" fill="#E5889E" opacity="0.72" />
        <circle cx="102" cy="68" r="8" fill="#E5889E" opacity="0.72" />
        {/* Party-Horn Curled Trunk Lifting Joyfully */}
        <path
          d="M71 70 C74 98 112 96 122 66 C128 48 112 38 106 50"
          fill="none"
          stroke="#C2C4D2"
          strokeWidth="18"
          strokeLinecap="round"
        />
        {/* Tiny Heart & Star Blasting from Trunk Tip */}
        <circle cx="128" cy="30" r="6" fill="#FF6B9D" />
        <circle cx="136" cy="30" r="6" fill="#FF6B9D" />
        <polygon points="122,32 142,32 132,44" fill="#FF6B9D" />
        <polygon
          points="146,12 149,19 156,20 151,25 152,32 146,28 140,32 141,25 136,20 143,19"
          fill="#F7C331"
        />
      </g>

      {/* 3. RIGHT WING BACK: Super-Long-Eared Rabbit (🐰 兔子) */}
      <g transform="translate(450, 26)">
        {/* Sky-High Pink-Lined Bunny Ears */}
        <g transform="rotate(-12 46 86)">
          <rect x="26" y="4" width="32" height="106" rx="16" fill="#FFFDF7" />
          <rect x="34" y="18" width="16" height="80" rx="8" fill="#FF9EB5" />
        </g>
        <g transform="rotate(14 82 86)">
          <rect x="68" y="2" width="32" height="108" rx="16" fill="#FFFDF7" />
          <rect x="76" y="16" width="16" height="82" rx="8" fill="#FF9EB5" />
        </g>
        {/* Chubby Body */}
        <ellipse cx="64" cy="214" rx="46" ry="50" fill="#FFFDF7" />
        {/* Round Mochi Head */}
        <ellipse cx="64" cy="144" rx="48" ry="42" fill="#FFFDF7" />
        {/* Sparkly Eyes */}
        <circle cx="47" cy="138" r="5.5" fill="#3A2313" />
        <circle cx="45" cy="136" r="2" fill="#FFFFFF" />
        <circle cx="81" cy="138" r="5.5" fill="#3A2313" />
        <circle cx="79" cy="136" r="2" fill="#FFFFFF" />
        {/* Pink Cheeks, Strawberry Nose & Buck Teeth */}
        <circle cx="33" cy="150" r="7.5" fill="#FF9EB5" opacity="0.72" />
        <circle cx="95" cy="150" r="7.5" fill="#FF9EB5" opacity="0.72" />
        <ellipse cx="64" cy="149" rx="5.5" ry="4" fill="#FF6B9D" />
        <ellipse cx="64" cy="164" rx="11" ry="9" fill="#3A2313" />
        <rect x="57" y="156" width="6" height="7" rx="2" fill="#FFFFFF" />
        <rect x="65" y="156" width="6" height="7" rx="2" fill="#FFFFFF" />
      </g>

      {/* 4. RIGHT WING FRONT: Big-Eared Monkey (🐵 猴子) */}
      <g transform="translate(504, 138)">
        {/* Oversized Rosy Radar Ears */}
        <circle cx="14" cy="64" r="28" fill="#9C6234" />
        <circle cx="14" cy="64" r="17" fill="#FF8DA1" />
        <circle cx="114" cy="64" r="28" fill="#9C6234" />
        <circle cx="114" cy="64" r="17" fill="#FF8DA1" />
        {/* Body */}
        <ellipse cx="64" cy="132" rx="44" ry="44" fill="#9C6234" />
        <ellipse cx="64" cy="138" rx="26" ry="28" fill="#F3C892" />
        {/* Head */}
        <circle cx="64" cy="68" r="44" fill="#9C6234" />
        {/* Tan Heart-Like Face Mask */}
        <circle cx="48" cy="60" r="20" fill="#F3C892" />
        <circle cx="80" cy="60" r="20" fill="#F3C892" />
        <ellipse cx="64" cy="80" rx="34" ry="24" fill="#F3C892" />
        {/* Hair Tuft */}
        <path
          d="M58 26 Q64 8 74 24"
          fill="none"
          stroke="#9C6234"
          strokeWidth="7"
          strokeLinecap="round"
        />
        {/* Sparkly Eyes & Cheeky Grin */}
        <circle cx="49" cy="60" r="5" fill="#3A2313" />
        <circle cx="47.5" cy="58.2" r="1.8" fill="#FFFFFF" />
        <circle cx="79" cy="60" r="5" fill="#3A2313" />
        <circle cx="77.5" cy="58.2" r="1.8" fill="#FFFFFF" />
        <circle cx="37" cy="74" r="6.5" fill="#FF8DA1" opacity="0.7" />
        <circle cx="91" cy="74" r="6.5" fill="#FF8DA1" opacity="0.7" />
        <path
          d="M46 80 Q64 98 82 80 Z"
          fill="#3A2313"
        />
        <ellipse cx="64" cy="89" rx="10" ry="4.5" fill="#FF6B9D" />
      </g>

      {/* 5. CENTER HERO: Roaring Marmot (🦫 土拨鼠) + Megaphone Sparks */}
      <g transform="translate(248, 86)">
        {/* Comic Roar Energy Rays Around Head */}
        <g stroke="#FFE047" strokeWidth="5.5" strokeLinecap="round">
          <line x1="12" y1="36" x2="-12" y2="20" />
          <line x1="4" y1="68" x2="-22" y2="66" />
          <line x1="172" y1="36" x2="196" y2="20" />
          <line x1="180" y1="68" x2="206" y2="66" />
          <line x1="92" y1="4" x2="92" y2="-18" />
        </g>

        {/* Raised Stubby Paws Cheering/Roaring */}
        <ellipse
          cx="22"
          cy="142"
          rx="26"
          ry="16"
          transform="rotate(-38 22 142)"
          fill="#B97B48"
        />
        <ellipse
          cx="162"
          cy="142"
          rx="26"
          ry="16"
          transform="rotate(38 162 142)"
          fill="#B97B48"
        />

        {/* Chubby Round Marmot Body & Cream Belly */}
        <ellipse cx="92" cy="184" rx="74" ry="66" fill="#C68B59" />
        <ellipse cx="92" cy="196" rx="48" ry="44" fill="#F7E3C6" />

        {/* Round Cute Ears */}
        <circle cx="40" cy="44" r="18" fill="#B57947" />
        <circle cx="40" cy="44" r="10" fill="#F3C3A3" />
        <circle cx="144" cy="44" r="18" fill="#B57947" />
        <circle cx="144" cy="44" r="10" fill="#F3C3A3" />

        {/* Big Adorable Chibi Head */}
        <ellipse cx="92" cy="90" rx="70" ry="60" fill="#C68B59" />
        {/* Cream Muzzle */}
        <ellipse cx="92" cy="108" rx="44" ry="30" fill="#F7E3C6" />

        {/* Expressive Excited Eyes (Wide White Sclera + Sparkly Pupils) */}
        <circle cx="64" cy="76" r="14" fill="#FFFFFF" />
        <circle cx="66" cy="76" r="7.2" fill="#3A2313" />
        <circle cx="63.5" cy="73" r="2.8" fill="#FFFFFF" />

        <circle cx="120" cy="76" r="14" fill="#FFFFFF" />
        <circle cx="118" cy="76" r="7.2" fill="#3A2313" />
        <circle cx="115.5" cy="73" r="2.8" fill="#FFFFFF" />

        {/* Rosy Cheeks */}
        <ellipse cx="42" cy="96" rx="11" ry="7.5" fill="#FF7B9C" opacity="0.72" />
        <ellipse cx="142" cy="96" rx="11" ry="7.5" fill="#FF7B9C" opacity="0.72" />

        {/* Little Dark Nose */}
        <ellipse cx="92" cy="92" rx="9" ry="6" fill="#3A2313" />

        {/* Giant Joyful Roaring Mouth + Signature Twin Buck Teeth + Pink Tongue */}
        <ellipse cx="92" cy="122" rx="36" ry="26" fill="#3A2313" />
        <rect x="78" y="99" width="12" height="14" rx="3.5" fill="#FFFFFF" />
        <rect x="94" y="99" width="12" height="14" rx="3.5" fill="#FFFFFF" />
        <ellipse cx="92" cy="136" rx="20" ry="11" fill="#FF6B9D" />

        {/* Mini Golden Megaphone Held by Right Paw */}
        <g transform="translate(158, 92) rotate(-18)">
          <polygon points="0,16 32,0 32,38 0,24" fill="#FF6B35" />
          <ellipse cx="32" cy="19" rx="6" ry="19" fill="#F7C331" />
          <rect x="-8" y="14" width="11" height="12" rx="4" fill="#FFFFFF" />
        </g>
      </g>

      {/* Playful Flat Confetti & Sound Sparks */}
      <rect x="208" y="54" width="12" height="12" rx="3" transform="rotate(24 208 54)" fill="#F7C331" />
      <rect x="444" y="42" width="11" height="11" rx="3" transform="rotate(-18 444 42)" fill="#FF6B35" />
      <circle cx="256" cy="36" r="6" fill="#FF6B9D" />
      <circle cx="422" cy="72" r="5.5" fill="#FFFFFF" />
      <circle cx="174" cy="92" r="5" fill="#FFE67A" />
      <circle cx="516" cy="96" r="5.5" fill="#F7C331" />

      {/* Dark-Green Corner Tropical Palm Fronds */}
      <g fill="#3E6B08" opacity="0.9">
        <ellipse cx="14" cy="304" rx="52" ry="18" transform="rotate(-26 14 304)" />
        <ellipse cx="52" cy="320" rx="46" ry="15" transform="rotate(-12 52 320)" />
        <ellipse cx="666" cy="304" rx="52" ry="18" transform="rotate(26 666 304)" />
        <ellipse cx="628" cy="320" rx="46" ry="15" transform="rotate(12 628 320)" />
      </g>
    </svg>
  );
}

export function ZooCoverScreen({
  exiting = false,
  isFullscreen,
  fullscreenScaleStyle,
  discoveredEggsCount,
  totalEggsCount,
  phoneConnected,
  onStartGame,
  onBackToHub,
  onToggleFullscreen,
}: ZooCoverScreenProps) {
  return (
    <div
      className={`zoo-cover-overlay ${exiting ? 'is-exiting' : ''}`}
      role="region"
      aria-label="分贝疯狂动物园封面"
    >
      <div className="zoo-cover-backdrop" aria-hidden="true">
        <ZooCoverBackdropSvg />
      </div>

      <div className="zoo-cover-inner" style={fullscreenScaleStyle}>
        <header className="zoo-cover-topbar">
          <button
            type="button"
            className="zoo-pill zoo-back-btn"
            onClick={onBackToHub}
            aria-label="返回大厅"
          >
            <span className="zoo-label-full">← 大厅</span>
            <span className="zoo-label-compact">←</span>
          </button>

          <button
            type="button"
            className={`zoo-pill zoo-fullscreen-btn ${isFullscreen ? 'is-active' : ''}`}
            onClick={onToggleFullscreen}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? '退出全屏显示' : '全屏显示撑满窗口'}
            title={isFullscreen ? '退出全屏 (Esc)' : '全屏撑满窗口'}
          >
            <FullscreenToggleIcon active={isFullscreen} size={20} />
            <span className="zoo-label-full">
              {isFullscreen ? '退出全屏' : '全屏'}
            </span>
            <span className="zoo-label-compact">
              {isFullscreen ? '退出' : '全屏'}
            </span>
          </button>
        </header>

        <main className="zoo-cover-hero">
          <div className="zoo-cover-art-card">
            <ZooCoverArtworkSvg />
            <span className="zoo-cover-sound-badge">
              🔊 分贝飙升 · 爆笑变形!
            </span>
          </div>

          <div className="zoo-cover-copy">
            <div className="zoo-cover-kicker">
              <span>🎤 声控解压派对 · 1–4 人同乐</span>
              {phoneConnected && (
                <span className="zoo-cover-phone-dot">🟢 手机麦已连</span>
              )}
            </div>

            <h1 className="zoo-cover-title">分贝疯狂动物园</h1>

            <p className="zoo-cover-subtitle">
              吼声越大动物越疯癫，声音太小还会被它们挑衅哦！
            </p>

            <div className="zoo-cover-chips">
              <span className="zoo-cover-chip">🎙️ 本机开麦 / 扫码连麦</span>
              <span className="zoo-cover-chip">🤣 5 只萌宠逐级暴走</span>
              <span className="zoo-cover-chip">
                🎁 隐藏彩蛋 {discoveredEggsCount}/{totalEggsCount}
              </span>
            </div>

            <button
              type="button"
              className="toon-btn toon-btn-orange zoo-cover-start-btn"
              onClick={onStartGame}
            >
              ▶ 开始游戏
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
